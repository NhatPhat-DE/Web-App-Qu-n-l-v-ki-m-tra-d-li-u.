"""T04: explicit batch assignments and governed dictionary; no historical backfill."""
from alembic import op
import sqlalchemy as sa
revision='0021'
down_revision='0020'
branch_labels=None
depends_on=None


def upgrade():
    op.add_column('data_batches',sa.Column('assigned_owner_user_id',sa.Integer(),sa.ForeignKey('users.id'),nullable=True))
    op.create_index('ix_data_batches_assigned_owner_user_id','data_batches',['assigned_owner_user_id'])
    op.add_column('datasets',sa.Column('catalog_manager_user_id',sa.Integer(),sa.ForeignKey('users.id'),nullable=True))
    op.create_index('ix_datasets_catalog_manager_user_id','datasets',['catalog_manager_user_id'])
    op.add_column('dataset_columns',sa.Column('unit',sa.Text(),nullable=True))
    op.create_check_constraint('ck_dataset_columns_unit','dataset_columns',"unit IS NULL OR length(btrim(unit)) BETWEEN 1 AND 100")
    op.add_column('users',sa.Column('display_name',sa.Text(),nullable=True))
    op.create_check_constraint('ck_users_display_name','users',"display_name IS NULL OR length(btrim(display_name)) BETWEEN 1 AND 120")
    op.execute("""CREATE FUNCTION t04_guard_assignment() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE valid boolean;
    BEGIN
      IF TG_OP='INSERT' AND NEW.scope_status='OFFICIAL' AND NEW.assigned_owner_user_id IS NULL THEN
        RAISE EXCEPTION 'A new official batch requires an owner' USING ERRCODE='23514',CONSTRAINT='ck_batch_owner_required';
      END IF;
      IF TG_OP='INSERT' OR NEW.assigned_owner_user_id IS DISTINCT FROM OLD.assigned_owner_user_id THEN
        IF NEW.assigned_owner_user_id IS NOT NULL THEN
          SELECT role='data_owner' AND is_active INTO valid FROM users WHERE id=NEW.assigned_owner_user_id FOR SHARE;
          IF valid IS DISTINCT FROM true THEN
            RAISE EXCEPTION 'Assigned owner must be an active data_owner' USING ERRCODE='23514',CONSTRAINT='ck_batch_owner_active';
          END IF;
        ELSIF TG_OP='UPDATE' AND OLD.assigned_owner_user_id IS NOT NULL THEN
          RAISE EXCEPTION 'Reassign to another active owner instead of clearing assignment' USING ERRCODE='23514',CONSTRAINT='ck_batch_owner_required';
        END IF;
        IF TG_OP='UPDATE' AND OLD.assigned_owner_user_id IS NOT NULL AND EXISTS(
          SELECT 1 FROM data_issues i JOIN issue_events e ON e.issue_id=i.id
          WHERE i.batch_id=OLD.id AND i.status IN('IN_PROGRESS','PENDING_RECHECK')
          AND e.action='MANUAL_CLAIM' AND e.actor_id=OLD.assigned_owner_user_id) THEN
          RAISE EXCEPTION 'Resolve or return outstanding owner work before reassignment' USING ERRCODE='23514',CONSTRAINT='ck_batch_owner_open_work';
        END IF;
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER t04_assignment_guard BEFORE INSERT OR UPDATE OF assigned_owner_user_id ON data_batches
    FOR EACH ROW EXECUTE FUNCTION t04_guard_assignment();
    CREATE FUNCTION t04_guard_owner_account() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF (NOT NEW.is_active OR NEW.role<>'data_owner') AND EXISTS(SELECT 1 FROM data_batches WHERE assigned_owner_user_id=OLD.id) THEN
        RAISE EXCEPTION 'Reassign batches before disabling or changing owner role' USING ERRCODE='23514',CONSTRAINT='ck_user_assigned_batches';
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER t04_owner_account_guard BEFORE UPDATE OF role,is_active ON users FOR EACH ROW EXECUTE FUNCTION t04_guard_owner_account();
    CREATE FUNCTION t04_audit_assignment() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE who integer;
    BEGIN
      IF NEW.assigned_owner_user_id IS DISTINCT FROM OLD.assigned_owner_user_id THEN
        who:=nullif(current_setting('app.audit_user_id',true),'')::integer;
        INSERT INTO source_events(batch_id,actor_id,before,after) VALUES(NEW.id,who,
          jsonb_build_object('assigned_owner_user_id',OLD.assigned_owner_user_id),
          jsonb_build_object('assigned_owner_user_id',NEW.assigned_owner_user_id));
        INSERT INTO audit_logs(user_id,action,object_type,object_id) VALUES(who,'ASSIGN_OWNER','data_batches',NEW.id);
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER t04_assignment_audit AFTER UPDATE OF assigned_owner_user_id ON data_batches
    FOR EACH ROW EXECUTE FUNCTION t04_audit_assignment();""")


def downgrade():
    c=op.get_bind()
    # Do not silently destroy assignment/unit/name information during rollback.
    c.execute(sa.text('LOCK TABLE data_batches,datasets,dataset_columns,users IN ACCESS EXCLUSIVE MODE'))
    if c.execute(sa.text("SELECT EXISTS(SELECT 1 FROM data_batches WHERE assigned_owner_user_id IS NOT NULL) OR EXISTS(SELECT 1 FROM datasets WHERE catalog_manager_user_id IS NOT NULL) OR EXISTS(SELECT 1 FROM dataset_columns WHERE unit IS NOT NULL) OR EXISTS(SELECT 1 FROM users WHERE display_name IS NOT NULL)")).scalar_one():
        raise RuntimeError('T04_DOWNGRADE_HAS_METADATA: preserve/export assignments and metadata before reverting; no data was removed.')
    op.execute('DROP TRIGGER t04_assignment_audit ON data_batches; DROP FUNCTION t04_audit_assignment(); DROP TRIGGER t04_owner_account_guard ON users; DROP FUNCTION t04_guard_owner_account(); DROP TRIGGER t04_assignment_guard ON data_batches; DROP FUNCTION t04_guard_assignment();')
    op.drop_constraint('ck_users_display_name','users',type_='check');op.drop_column('users','display_name')
    op.drop_constraint('ck_dataset_columns_unit','dataset_columns',type_='check');op.drop_column('dataset_columns','unit')
    op.drop_index('ix_datasets_catalog_manager_user_id',table_name='datasets');op.drop_column('datasets','catalog_manager_user_id')
    op.drop_index('ix_data_batches_assigned_owner_user_id',table_name='data_batches');op.drop_column('data_batches','assigned_owner_user_id')
