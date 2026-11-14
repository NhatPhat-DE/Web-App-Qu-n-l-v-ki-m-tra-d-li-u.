"""Backup and preserve all original cells before explicit classification."""
from pathlib import Path
from datetime import datetime
import json,subprocess,sys
ROOT=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(ROOT/'backend'),str(ROOT/'scripts')]
from sqlalchemy import create_engine,text
from app.config import get_database_url
from nv01_migrate import snapshot
from alembic import command
from alembic.config import Config
responsibility='--responsibility' in sys.argv
engine=create_engine(get_database_url(),hide_parameters=True)
with engine.connect() as c:assert c.execute(text('SELECT version_num FROM alembic_version')).scalar_one()==('0014' if responsibility else '0013')
before=snapshot(engine)
folder=ROOT/'.backups'/('reform-'+datetime.now().strftime('%Y%m%d-%H%M%S'));folder.mkdir(parents=True)
with (folder/'database.dump').open('wb') as output:
    r=subprocess.run(['docker','exec','webb-postgres-1','sh','-c','pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc'],stdout=output,stderr=subprocess.PIPE)
assert r.returncode==0
with (folder/'database.dump').open('rb') as source:
    r=subprocess.run(['docker','exec','-i','webb-postgres-1','pg_restore','--file=/dev/null'],stdin=source,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
assert r.returncode==0
evidence={52:'NV01 fixture user QA run59–61',53:'BUG03 separate fixture documented in metadata',54:'BUG03 whitespace fixture documented in metadata',55:'BUG04 user QA run66–67',56:'BUG04 acceptance fixture explicitly documented',57:'NV02 user QA and workflow fixtures',58:'UAT user QA run83–84',59:'SRC01 fixture manifest .runtime/src01-qa.json',60:'Metadata explicitly states simulated technical acceptance, not real F&B data'}
with engine.connect() as c:
    datasets=[dict(r) for r in c.execute(text('SELECT id,name,source,description FROM datasets ORDER BY id')).mappings()]
assert set(evidence)<=set(r['id'] for r in datasets)
manifest=dict(before=before,datasets=datasets,test_ids=evidence,unclassified_ids=[r['id'] for r in datasets if r['id'] not in evidence])
(folder/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
(folder/'RESTORE.md').write_text('Restore database.dump with pg_restore into a separate database; verify manifest and later changes before switching. Never overwrite the running database. Full CSV rows are in dataset_rows. No uploaded files deleted.\n',encoding='utf-8')
command.upgrade(Config(str(ROOT/'backend/alembic.ini')),'0015' if responsibility else '0014')
with engine.begin() as c:
 if not responsibility:c.execute(text("UPDATE datasets SET data_classification='TEST' WHERE id=ANY(:ids)"),{'ids':list(evidence)})
assert snapshot(engine,before)==before,'Original cells changed'
(ROOT/'.runtime/reform-migration.json').write_text(json.dumps(dict(backup=str(folder),original_cells_unchanged=True,manifest=manifest),indent=2),encoding='utf-8')
print(json.dumps(dict(backup=str(folder),migration='0015' if responsibility else '0014',test_ids=list(evidence),original_cells_unchanged=True)))
