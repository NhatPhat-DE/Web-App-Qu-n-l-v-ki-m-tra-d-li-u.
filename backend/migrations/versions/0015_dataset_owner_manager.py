"""Explicit account owner; read-only aggregate manager. No inferred assignments."""
from alembic import op
import sqlalchemy as sa
revision='0015'
down_revision='0014'
branch_labels=None
depends_on=None
def upgrade():
    op.add_column('datasets',sa.Column('owner_user_id',sa.Integer(),sa.ForeignKey('users.id'),nullable=True))
    op.drop_constraint('ck_users_role','users',type_='check')
    op.create_check_constraint('ck_users_role','users',"role IN ('admin','data_steward','data_owner','data_manager')")
def downgrade():
    if op.get_bind().execute(sa.text("SELECT EXISTS(SELECT 1 FROM users WHERE role='data_manager') OR EXISTS(SELECT 1 FROM datasets WHERE owner_user_id IS NOT NULL)")).scalar_one():raise RuntimeError('Responsibility data must not be discarded')
    op.drop_column('datasets','owner_user_id');op.drop_constraint('ck_users_role','users',type_='check')
    op.create_check_constraint('ck_users_role','users',"role IN ('admin','data_steward','data_owner')")
