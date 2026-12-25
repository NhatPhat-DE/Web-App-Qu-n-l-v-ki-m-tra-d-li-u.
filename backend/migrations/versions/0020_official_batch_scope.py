"""Preserve all prior batches as unreconciled history; constrain every new official scope."""
from alembic import op
import sqlalchemy as sa

revision = '0020'
down_revision = '0019'
branch_labels = None
depends_on = None


def upgrade():
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute('LOCK TABLE data_batches IN ACCESS EXCLUSIVE MODE')
    # No period/current/history rewrite and no arbitrary winner among duplicates.
    op.add_column('data_batches', sa.Column('scope_status', sa.Text(), nullable=False,
                                          server_default='LEGACY_UNRECONCILED'))
    op.alter_column('data_batches', 'scope_status', server_default='OFFICIAL')
    op.execute("""
        CREATE FUNCTION dg_period_is_valid(value text) RETURNS boolean
        LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
        SELECT CASE
          WHEN value ~ '^[1-9][0-9]{3}-(0[1-9]|1[0-2])$' THEN true
          WHEN value ~ '^[1-9][0-9]{3}-Q[1-4]$' THEN true
          WHEN value ~ '^[1-9][0-9]{3}-W(0[1-9]|[1-4][0-9]|5[0-3])$'
            THEN substring(value FROM 7 FOR 2)::integer <=
                 EXTRACT(week FROM make_date(substring(value FROM 1 FOR 4)::integer,12,28))
          ELSE false END
        $$
    """)
    op.create_check_constraint('ck_batch_scope_status','data_batches',
                               "scope_status IN ('OFFICIAL','LEGACY_UNRECONCILED')")
    op.create_check_constraint('ck_batch_official_period','data_batches',
        "scope_status <> 'OFFICIAL' OR (store_id IS NOT NULL AND dg_period_is_valid(period_label))")
    op.create_index('uq_data_batches_official_scope','data_batches',
                    ['dataset_id','store_id','period_label'],unique=True,
                    postgresql_where=sa.text("scope_status = 'OFFICIAL'"))
    op.execute("""
        CREATE FUNCTION dg_guard_batch_scope() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF TG_OP='INSERT' THEN
            IF NEW.scope_status <> 'OFFICIAL' THEN
              RAISE EXCEPTION 'New batches must be official' USING ERRCODE='23514';
            END IF;
          ELSE
            IF NEW.scope_status IS DISTINCT FROM OLD.scope_status THEN
              RAISE EXCEPTION 'Scope reconciliation requires a separately reviewed migration' USING ERRCODE='23514';
            END IF;
            IF ROW(NEW.dataset_id,NEW.store_id,NEW.period_label) IS DISTINCT FROM
               ROW(OLD.dataset_id,OLD.store_id,OLD.period_label) THEN
              IF OLD.scope_status='LEGACY_UNRECONCILED' OR EXISTS
                 (SELECT 1 FROM dataset_versions WHERE batch_id=OLD.id) THEN
                RAISE EXCEPTION 'Historical batch scope is immutable' USING ERRCODE='23514';
              END IF;
            END IF;
          END IF;
          RETURN NEW;
        END $$
    """)
    op.execute('CREATE TRIGGER dg_batch_scope_guard BEFORE INSERT OR UPDATE ON data_batches FOR EACH ROW EXECUTE FUNCTION dg_guard_batch_scope()')
    op.execute("""
        CREATE FUNCTION dg_guard_version_scope() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          PERFORM id FROM data_batches WHERE id=NEW.batch_id AND scope_status='OFFICIAL' FOR UPDATE;
          IF NOT FOUND THEN
            RAISE EXCEPTION 'Select an official reconciled batch before importing' USING ERRCODE='23514';
          END IF;
          RETURN NEW;
        END $$
    """)
    op.execute('CREATE TRIGGER dg_version_scope_guard BEFORE INSERT ON dataset_versions FOR EACH ROW EXECUTE FUNCTION dg_guard_version_scope()')


def downgrade():
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute('DROP TRIGGER dg_version_scope_guard ON dataset_versions')
    op.execute('DROP FUNCTION dg_guard_version_scope()')
    op.execute('DROP TRIGGER dg_batch_scope_guard ON data_batches')
    op.execute('DROP FUNCTION dg_guard_batch_scope()')
    op.drop_index('uq_data_batches_official_scope',table_name='data_batches')
    op.drop_constraint('ck_batch_official_period','data_batches',type_='check')
    op.drop_constraint('ck_batch_scope_status','data_batches',type_='check')
    op.execute('DROP FUNCTION dg_period_is_valid(text)')
    op.drop_column('data_batches','scope_status')
