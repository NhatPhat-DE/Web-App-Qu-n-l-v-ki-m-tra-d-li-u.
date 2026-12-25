"""T11B regression: fixture tools cannot target live data or discard governance history."""
from pathlib import Path
import sys
import pytest
from alembic import command
from alembic.config import Config
from test_t04_governance import scope,dataset,fingerprint
from test_sessions_csrf import settings
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'scripts'))
from seed_inventory import seed_inventory


def test_current_governance_history_blocks_destructive_downgrade(scope):
    dataset(scope)
    before=fingerprint(scope['engine'])
    with pytest.raises(RuntimeError,match='T04_GOVERNANCE_DOWNGRADE_HAS_HISTORY'):
        command.downgrade(Config(str(ROOT/'backend/alembic.ini')),'0018')
    assert fingerprint(scope['engine'])==before


@pytest.mark.parametrize('name',['data_catalog','data_catalog_defense_qa','webb_import_test_wrong_target'])
def test_seed_refuses_live_names_and_mismatched_test_target(scope,name):
    before=fingerprint(scope['engine'])
    with pytest.raises(RuntimeError):seed_inventory(name,database_url=scope['engine'].url.render_as_string(hide_password=False))
    assert fingerprint(scope['engine'])==before

def test_seed_refuses_mixed_connection_configuration(scope):
    before=fingerprint(scope['engine'])
    other=scope['engine'].url.set(database='webb_import_test_other_configuration')
    with pytest.raises(RuntimeError,match='TEST_CONFIGURATION_MISMATCH'):
        seed_inventory(other.database,database_url=other.render_as_string(hide_password=False))
    assert fingerprint(scope['engine'])==before
