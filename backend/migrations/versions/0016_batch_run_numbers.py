"""Permanent per-batch run numbers; IDs, results and snapshots remain untouched."""
from alembic import op
import sqlalchemy as sa
revision='0016'
down_revision='0015'
branch_labels=None
depends_on=None

def upgrade():
    op.add_column('data_batches',sa.Column('next_run_number',sa.Integer(),nullable=False,server_default='1'))
    op.create_check_constraint('ck_batch_next_run_positive','data_batches','next_run_number > 0')
    op.add_column('quality_runs',sa.Column('batch_id',sa.Integer(),nullable=True))
    op.add_column('quality_runs',sa.Column('batch_run_number',sa.Integer(),nullable=True))
    op.execute('''WITH ordered AS (
        SELECT q.id,v.batch_id,row_number() OVER(PARTITION BY v.batch_id ORDER BY q.started_at,q.id)::integer AS number
        FROM quality_runs q JOIN dataset_versions v ON v.id=q.dataset_version_id
    ) UPDATE quality_runs q SET batch_id=o.batch_id,batch_run_number=o.number FROM ordered o WHERE q.id=o.id''')
    op.execute('''UPDATE data_batches b SET next_run_number=coalesce((SELECT max(q.batch_run_number)+1 FROM quality_runs q WHERE q.batch_id=b.id),1)''')
    op.alter_column('quality_runs','batch_id',nullable=False)
    op.alter_column('quality_runs','batch_run_number',nullable=False)
    op.create_foreign_key('fk_run_batch','quality_runs','data_batches',['batch_id'],['id'])
    op.create_unique_constraint('uq_run_batch_number','quality_runs',['batch_id','batch_run_number'])
    op.create_check_constraint('ck_run_number_positive','quality_runs','batch_run_number > 0')
    # Allocation is in the INSERT transaction. A counter survives deleting any run,
    # including the highest number. Direct SQL inserts use the same allocator.
    op.execute('''CREATE FUNCTION assign_batch_run_number() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE scope_id integer; allocated integer;
    BEGIN
      IF TG_OP='UPDATE' THEN
        IF NEW.batch_id IS DISTINCT FROM OLD.batch_id OR NEW.batch_run_number IS DISTINCT FROM OLD.batch_run_number
           OR NEW.dataset_version_id IS DISTINCT FROM OLD.dataset_version_id THEN
          RAISE EXCEPTION 'Run scope and number are immutable' USING ERRCODE='23514';
        END IF;
        RETURN NEW;
      END IF;
      SELECT batch_id INTO STRICT scope_id FROM dataset_versions WHERE id=NEW.dataset_version_id;
      UPDATE data_batches SET next_run_number=next_run_number+1 WHERE id=scope_id RETURNING next_run_number-1 INTO allocated;
      IF (NEW.batch_id IS NOT NULL AND NEW.batch_id<>scope_id) OR
         (NEW.batch_run_number IS NOT NULL AND NEW.batch_run_number<>allocated) THEN
        RAISE EXCEPTION 'Run number must be allocated by its batch' USING ERRCODE='23514';
      END IF;
      NEW.batch_id=scope_id; NEW.batch_run_number=allocated; RETURN NEW;
    END $$''')
    op.execute('''CREATE TRIGGER assign_batch_run_number BEFORE INSERT OR UPDATE ON quality_runs
        FOR EACH ROW EXECUTE FUNCTION assign_batch_run_number()''')
    op.execute('''CREATE FUNCTION keep_run_counter_monotonic() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.next_run_number<OLD.next_run_number THEN RAISE EXCEPTION 'Run counter cannot decrease' USING ERRCODE='23514'; END IF;
      RETURN NEW;
    END $$''')
    op.execute('''CREATE TRIGGER keep_run_counter_monotonic BEFORE UPDATE OF next_run_number ON data_batches
        FOR EACH ROW EXECUTE FUNCTION keep_run_counter_monotonic()''')

def downgrade():
    if op.get_bind().execute(sa.text('SELECT EXISTS(SELECT 1 FROM data_batches WHERE next_run_number>1)')).scalar_one():
        raise RuntimeError('Persisted run numbering must not be discarded')
    op.execute('DROP TRIGGER keep_run_counter_monotonic ON data_batches')
    op.execute('DROP FUNCTION keep_run_counter_monotonic()')
    op.execute('DROP TRIGGER assign_batch_run_number ON quality_runs')
    op.execute('DROP FUNCTION assign_batch_run_number()')
    op.drop_constraint('ck_run_number_positive','quality_runs',type_='check')
    op.drop_constraint('uq_run_batch_number','quality_runs',type_='unique')
    op.drop_constraint('fk_run_batch','quality_runs',type_='foreignkey')
    op.drop_column('quality_runs','batch_run_number');op.drop_column('quality_runs','batch_id')
    op.drop_constraint('ck_batch_next_run_positive','data_batches',type_='check');op.drop_column('data_batches','next_run_number')
