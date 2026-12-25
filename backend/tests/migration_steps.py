"""Exercise one historical migration's own operations without discarding later metadata.
Full Alembic 0020/0021 round trips are separately tested by test_t04_migration.
"""
from pathlib import Path
import importlib.util
from alembic.operations import Operations
from alembic.runtime.migration import MigrationContext

def run_step(engine,revision,direction):
    path=next((Path(__file__).resolve().parents[1]/'migrations/versions').glob(revision+'_*.py'))
    spec=importlib.util.spec_from_file_location('historical_'+revision,path);module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    with engine.begin() as c:
        module.op=Operations(MigrationContext.configure(c))
        getattr(module,direction)()
