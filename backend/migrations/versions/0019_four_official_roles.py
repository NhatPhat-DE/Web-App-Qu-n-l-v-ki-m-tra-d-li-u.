"""Restrict accounts to the four official academic roles; never rewrite users."""
from alembic import op
import sqlalchemy as sa

revision = '0019'
down_revision = '0018'
branch_labels = None
depends_on = None


def upgrade():
    # Keep the precondition and constraint replacement atomic with concurrent writers.
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute("LOCK TABLE users IN ACCESS EXCLUSIVE MODE")
    count = op.get_bind().execute(sa.text(
        "SELECT count(*) FROM users WHERE role = 'data_manager'"
    )).scalar_one()
    if count:
        raise RuntimeError(
            f"0019 blocked: {count} data_manager account(s) remain; "
            "review them explicitly, without deleting or converting their roles."
        )
    op.drop_constraint('ck_users_role', 'users', type_='check')
    op.create_check_constraint(
        'ck_users_role', 'users',
        "role IN ('admin', 'data_steward', 'data_owner', 'viewer')",
    )


def downgrade():
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.drop_constraint('ck_users_role', 'users', type_='check')
    op.create_check_constraint(
        'ck_users_role', 'users',
        "role IN ('admin', 'data_steward', 'data_owner', 'data_manager', 'viewer')",
    )
