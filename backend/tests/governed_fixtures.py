"""Explicit T04 fixture construction; never patches application authorization or constraints.

Legacy lifecycle tests opt into these helpers at their setup call sites. Negative
T01/T02B/T04 contract tests keep using raw clients and their original payloads.
"""
import csv
import io
import re
from sqlalchemy import create_engine, inspect, insert, select, update
from app.config import get_database_url
from app.models import User, Dataset, Brand, Store, DataBatch


def fixture_engine():
    engine = create_engine(get_database_url(), hide_parameters=True)
    assert re.fullmatch(r'webb_(?:import_test_|migration_test_|demo_|t11b_)[a-zA-Z0-9_]+', engine.url.database or ''), 'Fixture requires an explicitly named disposable database'
    return engine


def principals(connection):
    """Create separate active Steward/Owner accounts, never convert legacy roles."""
    out = {}
    for key, role in [('steward', 'data_steward'), ('owner', 'data_owner')]:
        name = 'fixture_' + key
        uid = connection.execute(select(User.id).where(User.username == name)).scalar_one_or_none()
        if uid is None:
            uid = connection.execute(insert(User).values(username=name, password_hash='not-a-login-hash', role=role, is_active=True).returning(User.id)).scalar_one()
        out[key] = uid
    if 'source_stores' in inspect(connection).get_table_names():
        brand = connection.execute(select(Brand.id).where(Brand.code == 'FIXTURE')).scalar_one_or_none()
        if brand is None:brand = connection.execute(insert(Brand).values(code='FIXTURE', name='Isolated fixture brand').returning(Brand.id)).scalar_one()
        store = connection.execute(select(Store.id).where(Store.code == 'FIXTURE')).scalar_one_or_none()
        if store is None:store = connection.execute(insert(Store).values(brand_id=brand, code='FIXTURE', name='Isolated fixture store').returning(Store.id)).scalar_one()
        out['store'] = store
    return out


def fixture_principals():
    engine = fixture_engine()
    try:
        with engine.begin() as c:return principals(c)
    finally:engine.dispose()


def governed_metadata(client, body):
    """Supply the Steward for positive/metadata-validation fixtures (T04).

    Explicit fields, including None, are preserved. Invalid-assignment tests do
    not call this helper. The actual API response and all security checks remain.
    """
    body = dict(body)
    if 'catalog_manager_user_id' not in body:
        me = client.get('/api/auth/me').json().get('user') or {}
        body['catalog_manager_user_id'] = me['id'] if me.get('role') == 'data_steward' else fixture_principals()['steward']
    return body


def scoped_batch_metadata(client, path, body):
    body = dict(body);p = fixture_principals()
    body.setdefault('store_id', p['store']);body.setdefault('assigned_owner_user_id', p['owner'])
    if 'period_label' not in body:
        r = client.get(str(path).split('?')[0] + '?page_size=100')
        count = r.json().get('total', 0) if r.status_code == 200 else 0
        body['period_label'] = f'{2027 + count // 12:04d}-{count % 12 + 1:02d}'
    return body


def csv_header(file):
    value = file[1]
    if hasattr(value, 'read'):
        pos=value.tell();value=value.read();file[1].seek(pos)
    if isinstance(value, bytes):value=value.decode('utf-8-sig')
    return next(csv.reader(io.StringIO(value)))


def declared_scope(client, metadata, header):
    payload = governed_metadata(client, metadata)
    # Structure is declared separately before upload; sample rows never become v1.
    payload['columns'] = [{'name': name} for name in header]
    r = client.post('/api/datasets', json=payload)
    assert r.status_code == 201, r.text
    dataset = r.json()['id'];path = f'/api/datasets/{dataset}/batches'
    r = client.post(path, json=scoped_batch_metadata(client, path, {'name': 'Isolated declared CSV intake', 'copy_template_rules': False}))
    assert r.status_code == 201, r.text
    return dataset, r.json()['id']


def import_scoped_csv(client, *, data, files):
    """Return the real scoped-upload response; never synthesize the old contract."""
    dataset, batch = declared_scope(client, dict(data), csv_header(files['file']))
    return client.post(f'/api/datasets/{dataset}/batches/{batch}/versions/import', files=files)


def version_import_path(client, path, files=None):
    match = re.fullmatch(r'/api/datasets/(\d+)(?:/batches/(\d+))?/versions/import', str(path))
    if not match:return path
    dataset = int(match[1]);detail = client.get(f'/api/datasets/{dataset}')
    if detail.status_code != 200:return path
    if match[2]:
        if not detail.json()['columns']:
            assert files is not None
            r=client.put(f'/api/datasets/{dataset}/dictionary',json={'columns':[{'name':n} for n in csv_header(files['file'])]})
            assert r.status_code==200,r.text
        return path
    response = client.get(f'/api/datasets/{dataset}/batches?page_size=100')
    assert response.status_code == 200, response.text
    batches = response.json()['items']
    if not batches:
        base = f'/api/datasets/{dataset}/batches'
        r = client.post(base, json=scoped_batch_metadata(client, base, {'name': 'Declared lifecycle scope', 'copy_template_rules': False}))
        assert r.status_code == 201, r.text
        batches = [r.json()]
    assert len(batches) == 1, 'Multi-batch tests must select their batch explicitly'
    if not detail.json()['columns']:
        assert files is not None, 'Declare the dictionary before upload'
        r = client.put(f'/api/datasets/{dataset}/dictionary', json={'columns':[{'name': n} for n in csv_header(files['file'])]})
        assert r.status_code == 200, r.text
    return f"/api/datasets/{dataset}/batches/{batches[0]['id']}/versions/import"

def lifecycle_request(client, path, kwargs):
    """Explicit preparation in the legacy tests' own post() wrappers."""
    kwargs=dict(kwargs)
    if path == '/api/datasets' and 'json' in kwargs:
        kwargs['json']=governed_metadata(client, kwargs['json'])
    elif re.fullmatch(r'/api/datasets/\d+/batches',str(path)) and 'json' in kwargs:
        kwargs['json']=scoped_batch_metadata(client,path,kwargs['json'])
    if re.fullmatch(r'/api/datasets/\d+(?:/batches/\d+)?/versions/import',str(path)) and 'files' in kwargs:
        # Scoped requests also require a declared dictionary before the first CSV.
        ds=int(str(path).split('/')[3]);d=client.get(f'/api/datasets/{ds}')
        if d.status_code==200 and not d.json()['columns']:
            r=client.put(f'/api/datasets/{ds}/dictionary',json={'columns':[{'name': n} for n in csv_header(kwargs['files']['file'])]})
            assert r.status_code==200,r.text
        path=version_import_path(client,path,kwargs['files'])
    return path,kwargs
