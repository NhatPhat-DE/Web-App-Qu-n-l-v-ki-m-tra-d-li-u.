import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'

async function load(file){
  const js=stripTypeScriptTypes(fs.readFileSync(new URL('../src/workspace/'+file,import.meta.url),'utf8'))
  return import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))
}

const {selectOverviewWork}=await load('workModel.ts')

function item(patch){
  return {
    batch_id:1,dataset_id:1,dataset_name:'D',batch_name:'B',period_label:null,
    rules_revision:1,active_rule_count:1,status:'PASSED',rules_changed:false,
    current_version:{id:1,version_number:1,row_count:6},
    run:{id:1,total_rows:6,error_row_count:0,violation_count:0,batch_rules_revision:1},
    ...patch,
  }
}

test('UI8c: bảng Tổng quan lọc đúng đợt cần xử lý và xếp giảm dần theo số dòng vi phạm',()=>{
  const items=[
    item({batch_id:10,status:'UNCHECKED',run:null}),
    item({batch_id:2,status:'PASSED',run:{id:2,total_rows:6,error_row_count:0,violation_count:0,batch_rules_revision:1}}),
    item({batch_id:5,status:'STALE',rules_changed:true,run:{id:5,total_rows:6,error_row_count:0,violation_count:0,batch_rules_revision:1}}),
    item({batch_id:8,status:'HAS_ERRORS',run:{id:8,total_rows:6,error_row_count:2,violation_count:3,batch_rules_revision:1}}),
    item({batch_id:12,status:'HAS_ERRORS',run:{id:12,total_rows:6,error_row_count:4,violation_count:4,batch_rules_revision:1}}),
    item({batch_id:3,status:'NEEDS_FILE',current_version:null,run:null}),
  ]
  const sorted=selectOverviewWork(items)
  assert.deepEqual(sorted.map(i=>i.batch_id),[12,8,5,3,10])
})
