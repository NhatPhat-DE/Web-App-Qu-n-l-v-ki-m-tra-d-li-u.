"""Bổ sung metadata trường, xóa mềm, viewer và nhật ký; giữ nguyên dữ liệu cũ."""
from alembic import op
import sqlalchemy as sa
revision = '0017'
down_revision = '0016'
branch_labels = None
depends_on = None


def upgrade():
    c = op.get_bind()
    # Khóa trước kiểm tra để không lọt tên trùng do giao dịch đồng thời.
    c.execute(sa.text('LOCK TABLE datasets IN SHARE ROW EXCLUSIVE MODE'))
    columns = {x['name'] for x in sa.inspect(c).get_columns('datasets')}
    predicate = 'WHERE is_deleted=false' if 'is_deleted' in columns else ''
    duplicates = c.execute(sa.text(f'SELECT lower(name), array_agg(id ORDER BY id), array_agg(name ORDER BY id) FROM datasets {predicate} GROUP BY lower(name) HAVING count(*)>1 ORDER BY lower(name)')).all()
    if duplicates:
        raise RuntimeError('Tên bộ dữ liệu trùng (không sửa dữ liệu): ' + repr(duplicates))
    if 'is_deleted' not in columns:
        op.add_column('datasets', sa.Column('is_deleted', sa.Boolean(), nullable=False, server_default=sa.false()))
    if 'data_type' not in {x['name'] for x in sa.inspect(c).get_columns('dataset_columns')}:
        op.add_column('dataset_columns', sa.Column('data_type', sa.Text(), nullable=True))
        op.create_check_constraint('ck_dataset_columns_data_type', 'dataset_columns', "data_type IN ('text','integer','decimal','date','boolean')")
    for table, name, cols in [('datasets','ix_datasets_owner_user_id',['owner_user_id']),('issue_events','ix_issue_events_issue_id',['issue_id'])]:
        if name not in {x['name'] for x in sa.inspect(c).get_indexes(table)}:
            op.create_index(name, table, cols)
    if 'uq_datasets_active_name' not in {x['name'] for x in sa.inspect(c).get_indexes('datasets')}:
        op.create_index('uq_datasets_active_name','datasets',[sa.text('lower(name)')],unique=True,postgresql_where=sa.text('is_deleted=false'))
    op.drop_constraint('ck_users_role','users',type_='check')
    op.create_check_constraint('ck_users_role','users',"role IN ('admin','data_steward','data_owner','data_manager','viewer')")
    if not sa.inspect(c).has_table('audit_logs'):
        op.create_table('audit_logs',sa.Column('id',sa.Integer(),primary_key=True),sa.Column('user_id',sa.Integer(),sa.ForeignKey('users.id'),nullable=True),sa.Column('action',sa.Text(),nullable=False),sa.Column('object_type',sa.Text(),nullable=False),sa.Column('object_id',sa.Integer(),nullable=False),sa.Column('created_at',sa.DateTime(timezone=True),nullable=False,server_default=sa.func.now()))
        op.create_index('ix_audit_logs_object','audit_logs',['object_type','object_id','created_at'])
        op.create_index('ix_audit_logs_user_id','audit_logs',['user_id'])
    # Trigger dùng cùng giao dịch, không ghi nếu thao tác bị rollback.
    op.execute("""CREATE OR REPLACE FUNCTION mvp_audit_change() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE who integer; verb text; target integer;
    BEGIN
      who := nullif(current_setting('app.audit_user_id',true),'')::integer;
      IF TG_OP='INSERT' THEN verb:='CREATE'; target:=NEW.id;
      ELSIF TG_OP='DELETE' THEN verb:='DELETE'; target:=OLD.id;
      ELSE
        IF NEW IS NOT DISTINCT FROM OLD THEN RETURN NEW; END IF;
        verb:='UPDATE'; target:=NEW.id;
        IF TG_TABLE_NAME='datasets' THEN
          IF NEW.is_deleted AND NOT OLD.is_deleted THEN verb:='DELETE';
          ELSIF (to_jsonb(NEW)-'updated_at')=(to_jsonb(OLD)-'updated_at') THEN RETURN NEW; END IF;
        END IF;
      END IF;
      IF TG_TABLE_NAME='issue_events' THEN
        IF NEW.from_status IS NOT DISTINCT FROM NEW.to_status THEN RETURN NEW; END IF;
        target:=NEW.issue_id; verb:='STATUS_CHANGE'; who:=coalesce(NEW.actor_id,who);
      END IF;
      INSERT INTO audit_logs(user_id,action,object_type,object_id) VALUES(who,verb,CASE WHEN TG_TABLE_NAME='issue_events' THEN 'data_issues' ELSE TG_TABLE_NAME END,target);
      IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
    END $$""")
    for table in ['datasets','dataset_columns','quality_rules','issue_events']:
        op.execute(f'DROP TRIGGER IF EXISTS mvp_audit ON {table}')
        events='INSERT' if table=='issue_events' else 'INSERT OR UPDATE OR DELETE'
        op.execute(f'CREATE TRIGGER mvp_audit AFTER {events} ON {table} FOR EACH ROW EXECUTE FUNCTION mvp_audit_change()')


def downgrade():
    c=op.get_bind()
    # DB có dữ liệu: chỉ hạ mốc phiên bản; giữ phần bổ sung để không mất bằng chứng.
    if c.execute(sa.text("SELECT EXISTS(SELECT 1 FROM datasets) OR EXISTS(SELECT 1 FROM audit_logs) OR EXISTS(SELECT 1 FROM users WHERE role='viewer')")).scalar_one():
        return
    for table in ['datasets','dataset_columns','quality_rules','issue_events']:
        op.execute(f'DROP TRIGGER mvp_audit ON {table}')
    op.execute('DROP FUNCTION mvp_audit_change()')
    op.drop_table('audit_logs')
    op.drop_index('uq_datasets_active_name',table_name='datasets')
    op.drop_index('ix_datasets_owner_user_id',table_name='datasets')
    op.drop_index('ix_issue_events_issue_id',table_name='issue_events')
    op.drop_column('datasets','is_deleted')
    op.drop_constraint('ck_dataset_columns_data_type','dataset_columns',type_='check')
    op.drop_column('dataset_columns','data_type')
    op.drop_constraint('ck_users_role','users',type_='check')
    op.create_check_constraint('ck_users_role','users',"role IN ('admin','data_steward','data_owner','data_manager')")
