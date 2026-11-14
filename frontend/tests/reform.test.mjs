import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const url=s=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(s)).toString('base64')
const model=url(fs.readFileSync('src/workspace/workModel.ts','utf8'))
const {primaryStep,filterWork,readWorkFilter}=await import(model)
const {operationalItems}=await import(url(fs.readFileSync('src/workspace/operationalModel.ts','utf8').replaceAll("'./workModel'",JSON.stringify(model))))
const base={batch_id:1,dataset_id:1,dataset_name:'Data',batch_name:'Batch',period_label:'11/2026',active_rule_count:1,status:'HAS_ERRORS',current_version:{id:1},run:{error_row_count:2},workflow:{enabled:false,completion_blockers:['WORKFLOW_NOT_ENABLED'],unprocessed_count:0}}
test('CT04 priority follows real work, not disabled tracking alone',()=>{
 assert.equal(primaryStep(base),'resolution')
 assert.equal(primaryStep({...base,status:'UNCHECKED',run:null}),'quality')
 assert.equal(primaryStep({...base,current_version:null,run:null}),'intake')
 assert.equal(primaryStep({...base,business_state:'COMPLETED'}),'completed')
})
test('CT02 explicit classification never infers identity from names',()=>{
 const items=[{...base,data_classification:'TEST'},{...base,batch_id:2,data_classification:'BUSINESS'},{...base,batch_id:3,data_classification:'UNCLASSIFIED'}]
 assert.deepEqual(operationalItems(items,[{id:1}],new URLSearchParams('data_scope=BUSINESS')).map(i=>i.batch_id),[2])
 assert.deepEqual(operationalItems(items,[{id:1}],new URLSearchParams('data_scope=UNCLASSIFIED')).map(i=>i.batch_id),[3])
 assert.equal(operationalItems(items,[{id:1}],new URLSearchParams('data_scope=ALL')).length,3)
})
test('CT03 explicit all-business-state filter does not hide completed history',()=>{
 assert.equal(filterWork([{...base,business_state:'COMPLETED'}],readWorkFilter(new URLSearchParams('business=ALL'))).length,1)
})
