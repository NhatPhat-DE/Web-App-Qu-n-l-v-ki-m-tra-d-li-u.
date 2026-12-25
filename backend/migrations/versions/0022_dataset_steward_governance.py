"""T04 supplement: immutable creator and audited transfers between Data Stewards."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB
revision='0022'
down_revision='0021'
branch_labels=None
depends_on=None


def upgrade():
    op.add_column('datasets',sa.Column('created_by_user_id',sa.Integer(),sa.ForeignKey('users.id'),nullable=True))
    op.add_column('audit_logs',sa.Column('before_data',JSONB(),nullable=True))
    op.add_column('audit_logs',sa.Column('after_data',JSONB(),nullable=True))
    # Existing creator fields stay unknown. A unique historical CREATE audit may be
    # presented as read-only provenance; never derive creator from current owner.
    op.execute("""CREATE FUNCTION t04_guard_dataset_governance() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE valid boolean;
    BEGIN
      IF TG_OP='UPDATE' AND NEW.created_by_user_id IS DISTINCT FROM OLD.created_by_user_id THEN
        RAISE EXCEPTION 'Original creator is immutable' USING ERRCODE='23514',CONSTRAINT='ck_dataset_creator_immutable';
      END IF;
      IF TG_OP='INSERT' OR NEW.catalog_manager_user_id IS DISTINCT FROM OLD.catalog_manager_user_id THEN
        IF NEW.catalog_manager_user_id IS NOT NULL THEN
          SELECT role='data_steward' AND is_active INTO valid FROM users WHERE id=NEW.catalog_manager_user_id FOR SHARE;
          IF valid IS DISTINCT FROM true THEN
            RAISE EXCEPTION 'Catalog manager must be an active Data Steward' USING ERRCODE='23514',CONSTRAINT='ck_dataset_manager_steward';
          END IF;
        ELSIF TG_OP='UPDATE' AND OLD.catalog_manager_user_id IS NOT NULL THEN
          RAISE EXCEPTION 'Transfer to an active Data Steward rather than clearing responsibility' USING ERRCODE='23514',CONSTRAINT='ck_dataset_manager_steward';
        END IF;
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER t04_dataset_governance_guard BEFORE INSERT OR UPDATE OF catalog_manager_user_id,created_by_user_id
    ON datasets FOR EACH ROW EXECUTE FUNCTION t04_guard_dataset_governance();
    CREATE FUNCTION t04_audit_steward_transfer() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE who integer; old_person jsonb; new_person jsonb;
    BEGIN
      IF NEW.catalog_manager_user_id IS DISTINCT FROM OLD.catalog_manager_user_id THEN
        who:=nullif(current_setting('app.audit_user_id',true),'')::integer;
        SELECT jsonb_build_object('catalog_manager_user_id',id,'username',username,'display_name',display_name)
          INTO old_person FROM users WHERE id=OLD.catalog_manager_user_id;
        SELECT jsonb_build_object('catalog_manager_user_id',id,'username',username,'display_name',display_name)
          INTO new_person FROM users WHERE id=NEW.catalog_manager_user_id;
        INSERT INTO audit_logs(user_id,action,object_type,object_id,before_data,after_data)
          VALUES(who,'TRANSFER_STEWARD','datasets',NEW.id,coalesce(old_person,jsonb_build_object('catalog_manager_user_id',NULL)),new_person);
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER t04_steward_transfer_audit AFTER UPDATE OF catalog_manager_user_id ON datasets
    FOR EACH ROW EXECUTE FUNCTION t04_audit_steward_transfer();""")


def downgrade():
    c=op.get_bind();c.execute(sa.text('LOCK TABLE datasets,audit_logs IN ACCESS EXCLUSIVE MODE'))
    if c.execute(sa.text('SELECT EXISTS(SELECT 1 FROM datasets WHERE created_by_user_id IS NOT NULL) OR EXISTS(SELECT 1 FROM audit_logs WHERE before_data IS NOT NULL OR after_data IS NOT NULL)')).scalar_one():
        raise RuntimeError('T04_GOVERNANCE_DOWNGRADE_HAS_HISTORY: refusing to discard original creators or transfer history.')
    op.execute('DROP TRIGGER t04_steward_transfer_audit ON datasets; DROP FUNCTION t04_audit_steward_transfer(); DROP TRIGGER t04_dataset_governance_guard ON datasets; DROP FUNCTION t04_guard_dataset_governance();')
    op.drop_column('audit_logs','after_data');op.drop_column('audit_logs','before_data');op.drop_column('datasets','created_by_user_id')
