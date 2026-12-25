"""T05B opt-in date-in-reporting-period rule; no data backfill or historical edits."""
from alembic import op
import sqlalchemy as sa
revision='0023'
down_revision='0022'
branch_labels=None
depends_on=None
KINDS="'required','unique','numeric_range','data_type','date_format','allowed_values','pattern'"

def replace(include):
    kinds=KINDS+(",'date_in_period'" if include else '')
    for table,name in [('quality_rules','ck_quality_rules_type'),('quality_violations','ck_quality_violations_type')]:
        op.drop_constraint(name,table,type_='check')
        op.create_check_constraint(name,table,f'rule_type IN ({kinds})')

def upgrade():replace(True)

def downgrade():
    if op.get_context().as_sql:raise RuntimeError('0023 downgrade requires PostgreSQL preflight')
    op.execute('LOCK TABLE quality_rules,quality_violations,quality_runs IN ACCESS EXCLUSIVE MODE')
    if op.get_bind().execute(sa.text("""SELECT EXISTS(SELECT 1 FROM quality_rules WHERE rule_type='date_in_period')
      OR EXISTS(SELECT 1 FROM quality_violations WHERE rule_type='date_in_period')
      OR EXISTS(SELECT 1 FROM quality_runs WHERE jsonb_path_exists(rule_snapshot,'$[*] ? (@.rule_type == "date_in_period")'))""")).scalar_one():
        raise RuntimeError('0023 blocked: date_in_period rules, violations or snapshots remain; no data deleted')
    replace(False)
