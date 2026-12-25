"""Predeclared T05 row/field/rule oracle; labels do not come from Rule Engine output."""
from pathlib import Path
import json,pytest
from app.services.quality_engine import check_quality
ORACLE=json.loads((Path(__file__).parent/'fixtures/t05_oracle.json').read_text(encoding='utf-8'))
@pytest.mark.parametrize('fixture',['valid','mixed','corrected','boundary'])
def test_predeclared_oracle(fixture):
 f=ORACLE['fixtures'][fixture];rules=[dict(rule_id=r['key'],rule_type=r['rule_type'],columns=r['columns'],config=r['config']) for r in ORACLE['rules']]
 result=check_quality(ORACLE['header'],f['rows'],rules)
 actual={(e['row_number'],e['rule_id'],tuple(e['columns']),e['code']) for e in result['errors']}
 expected={(e['row_number'],e['rule_key'],tuple(e['columns']),e['code']) for e in f['expected']}
 assert actual==expected
 assert result['violation_count']==len(expected)
 assert result['error_row_count']==len({e['row_number'] for e in f['expected']})
