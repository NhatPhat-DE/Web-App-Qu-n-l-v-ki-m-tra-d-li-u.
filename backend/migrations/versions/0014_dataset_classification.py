"""Explicit dataset classification; no name inference or history rewrite."""
from alembic import op
import sqlalchemy as sa
revision='0014'
down_revision='0013'
branch_labels=None
depends_on=None
def upgrade():
    op.add_column('datasets',sa.Column('data_classification',sa.Text(),nullable=False,server_default='UNCLASSIFIED'))
    op.create_check_constraint('ck_dataset_classification','datasets',"data_classification IN ('BUSINESS','TEST','UNCLASSIFIED')")
def downgrade():
    if op.get_bind().execute(sa.text("SELECT EXISTS(SELECT 1 FROM datasets WHERE data_classification<>'UNCLASSIFIED')")).scalar_one():
        raise RuntimeError('Classification must not be discarded')
    op.drop_constraint('ck_dataset_classification','datasets',type_='check');op.drop_column('datasets','data_classification')
