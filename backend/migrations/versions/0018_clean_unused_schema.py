"""Clean unused NV-02 tables and legacy dataset text columns; preserve active 16-table schema."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = '0018'
down_revision = '0017'
branch_labels = None
depends_on = None


def upgrade():
    # 1. Drop unused NV-02 tables in FK-safe order
    op.drop_table('reconciliation_items')
    op.drop_table('issue_observations')
    op.drop_table('workflow_reconciliations')
    op.drop_table('batch_events')

    # 2. Clean unused NV-02 columns on data_issues (must drop FK identity_config_id before dataset_identity_configs)
    op.execute("DELETE FROM data_issues WHERE status = 'IGNORED'")
    op.drop_constraint('ck_issue_ignore_note', 'data_issues', type_='check')
    op.drop_constraint('ck_issue_status', 'data_issues', type_='check')
    op.create_check_constraint(
        'ck_issue_status',
        'data_issues',
        "status IN ('OPEN','IN_PROGRESS','PENDING_RECHECK','RESOLVED')",
    )
    for col in ('identity_config_id', 'record_key', 'key_values', 'uncertain_reason', 'ignored_note'):
        op.drop_column('data_issues', col)

    # 3. Drop dataset_identity_configs after removing FK reference from data_issues
    op.drop_table('dataset_identity_configs')

    # 4. Drop unused workflow_enabled flag on data_batches
    op.drop_column('data_batches', 'workflow_enabled')

    # 5. Drop legacy text columns on datasets (replaced by owner_user_id and data_batches.store_id)
    op.drop_column('datasets', 'owner')
    op.drop_column('datasets', 'source')


def downgrade():
    op.add_column('datasets', sa.Column('source', sa.Text(), nullable=True))
    op.add_column('datasets', sa.Column('owner', sa.Text(), nullable=True))
    op.add_column('data_batches', sa.Column('workflow_enabled', sa.Boolean(), nullable=False, server_default=sa.text('false')))

    op.execute(
        "CREATE TABLE dataset_identity_configs ("
        "id SERIAL NOT NULL, dataset_id INTEGER NOT NULL, revision INTEGER NOT NULL, "
        "columns JSONB NOT NULL, is_current BOOLEAN DEFAULT 'true' NOT NULL, "
        "actor_id INTEGER, created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, "
        "PRIMARY KEY (id), "
        "CONSTRAINT uq_identity_revision UNIQUE (dataset_id, revision), "
        "CONSTRAINT ck_identity_columns CHECK (jsonb_typeof(columns)='array' AND jsonb_array_length(columns)>0), "
        "FOREIGN KEY(dataset_id) REFERENCES datasets (id), "
        "FOREIGN KEY(actor_id) REFERENCES users (id))"
    )
    op.execute('CREATE UNIQUE INDEX uq_identity_current ON dataset_identity_configs (dataset_id) WHERE is_current')

    op.add_column('data_issues', sa.Column('identity_config_id', sa.Integer(), sa.ForeignKey('dataset_identity_configs.id'), nullable=True))
    op.add_column('data_issues', sa.Column('record_key', sa.Text(), nullable=True))
    op.add_column('data_issues', sa.Column('key_values', postgresql.JSONB(), nullable=True))
    op.add_column('data_issues', sa.Column('uncertain_reason', sa.Text(), nullable=True))
    op.add_column('data_issues', sa.Column('ignored_note', sa.Text(), nullable=True))
    op.drop_constraint('ck_issue_status', 'data_issues', type_='check')
    op.create_check_constraint('ck_issue_status', 'data_issues', "status IN ('OPEN','IN_PROGRESS','PENDING_RECHECK','RESOLVED','IGNORED')")
    op.create_check_constraint('ck_issue_ignore_note', 'data_issues', "status<>'IGNORED' OR (ignored_note IS NOT NULL AND ignored_note ~ '[^[:space:]]')")

    op.execute(
        "CREATE TABLE batch_events ("
        "id SERIAL NOT NULL, batch_id INTEGER NOT NULL, action TEXT NOT NULL, "
        "from_state TEXT NOT NULL, to_state TEXT NOT NULL, note TEXT NOT NULL, "
        "actor_id INTEGER, actor_label TEXT NOT NULL, evidence JSONB NOT NULL, "
        "created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, "
        "PRIMARY KEY (id), FOREIGN KEY(batch_id) REFERENCES data_batches (id), FOREIGN KEY(actor_id) REFERENCES users (id))"
    )
    op.execute(
        "CREATE TABLE workflow_reconciliations ("
        "id SERIAL NOT NULL, batch_id INTEGER NOT NULL, run_id INTEGER NOT NULL, "
        "identity_config_id INTEGER, identity_revision INTEGER DEFAULT '0' NOT NULL, "
        "identity_columns JSONB NOT NULL, eligible BOOLEAN NOT NULL, result TEXT NOT NULL, "
        "reasons JSONB NOT NULL, actor_id INTEGER, created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, "
        "PRIMARY KEY (id), CONSTRAINT uq_reconciliation_run_identity UNIQUE (run_id, identity_revision), "
        "FOREIGN KEY(batch_id) REFERENCES data_batches (id), FOREIGN KEY(run_id) REFERENCES quality_runs (id), "
        "FOREIGN KEY(identity_config_id) REFERENCES dataset_identity_configs (id), FOREIGN KEY(actor_id) REFERENCES users (id))"
    )
    op.execute(
        "CREATE TABLE issue_observations ("
        "id SERIAL NOT NULL, issue_id INTEGER NOT NULL, violation_id INTEGER NOT NULL, reconciliation_id INTEGER NOT NULL, "
        "PRIMARY KEY (id), CONSTRAINT uq_issue_violation UNIQUE (issue_id, violation_id), "
        "FOREIGN KEY(issue_id) REFERENCES data_issues (id), FOREIGN KEY(violation_id) REFERENCES quality_violations (id), "
        "FOREIGN KEY(reconciliation_id) REFERENCES workflow_reconciliations (id))"
    )
    op.execute(
        "CREATE TABLE reconciliation_items ("
        "id SERIAL NOT NULL, reconciliation_id INTEGER NOT NULL, issue_id INTEGER NOT NULL, "
        "outcome TEXT NOT NULL, reason TEXT, source_version_id INTEGER NOT NULL, "
        "PRIMARY KEY (id), CONSTRAINT uq_reconciliation_issue UNIQUE (reconciliation_id, issue_id), "
        "CONSTRAINT ck_reconciliation_outcome CHECK (outcome IN ('NEW','PERSISTING','RESOLVED','UNKNOWN')), "
        "FOREIGN KEY(reconciliation_id) REFERENCES workflow_reconciliations (id), FOREIGN KEY(issue_id) REFERENCES data_issues (id), "
        "FOREIGN KEY(source_version_id) REFERENCES dataset_versions (id))"
    )
