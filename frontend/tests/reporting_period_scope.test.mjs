import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const url=s=>`data:text/javascript;base64,${Buffer.from(s).toString('base64')}`
const read=p=>stripTypeScriptTypes(fs.readFileSync(p,'utf8'))
const period=await import(url(read('src/workspace/reportingPeriod.ts')))
const business=url(read('src/api/business.ts'))
const acknowledgement=url(read('src/workspace/uploadAcknowledgement.ts'))
const datasets=await import(url(read('src/api/datasets.ts').replace("'./business'",JSON.stringify(business)).replace("'../workspace/uploadAcknowledgement'",JSON.stringify(acknowledgement))))

test('T02B structured period values distinguish ISO weeks/months/quarters and reject impossible units',()=>{
 assert.equal(period.periodValue({kind:'month',year:2026,unit:12}),'2026-12')
 assert.equal(period.periodValue({kind:'quarter',year:2027,unit:1}),'2027-Q1')
 assert.equal(period.periodValue({kind:'week',year:2026,unit:53}),'2026-W53')
 for(const p of [{kind:'week',year:2025,unit:53},{kind:'month',year:2026,unit:13},{kind:'quarter',year:2026,unit:5},{kind:'month',year:NaN,unit:1}])assert.equal(period.periodValue(p),'')
 assert.deepEqual(period.periodSelection('2026-W49'),{kind:'week',year:2026,unit:49})
})

test('T02B create API preserves canonical scope and exposes an authorized duplicate target',async()=>{
 const original=globalThis.fetch;let payload
 globalThis.fetch=async(url,options)=>{payload=JSON.parse(options.body);return new Response(JSON.stringify({error:{code:'BATCH_SCOPE_EXISTS',message:'Use the existing intake',existing_batch:{dataset_id:9,batch_id:42}}}),{status:409})}
 try{
  await assert.rejects(datasets.createBatch(9,{name:'Different name',store_id:11,period_label:'2026-12'}),e=>e instanceof datasets.BatchScopeError&&e.existingBatch.dataset_id===9&&e.existingBatch.batch_id===42)
  assert.equal(payload.period_label,'2026-12');assert.equal(payload.store_id,11)
 }finally{globalThis.fetch=original}
})

test('T02B conflict without a readable target offers no existing-batch link',async()=>{
 const original=globalThis.fetch
 globalThis.fetch=async()=>new Response(JSON.stringify({error:{code:'BATCH_SCOPE_EXISTS',message:'Duplicate'}}),{status:409})
 try{await assert.rejects(datasets.createBatch(9,{name:'x',store_id:11,period_label:'2026-12'}),e=>e instanceof datasets.BatchScopeError&&e.existingBatch===undefined)}finally{globalThis.fetch=original}
})
