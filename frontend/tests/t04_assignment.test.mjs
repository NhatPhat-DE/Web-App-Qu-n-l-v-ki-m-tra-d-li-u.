import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const url=s=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(s)).toString('base64')
const ack=url(fs.readFileSync('src/workspace/uploadAcknowledgement.ts','utf8'))
const source=fs.readFileSync('src/api/datasets.ts','utf8').replace("import { businessFetch } from './business'",'const businessFetch=(...args)=>globalThis.__t04Fetch(...args)').replace("'../workspace/uploadAcknowledgement'",JSON.stringify(ack))
const {createBatch,patchBatch,createDataset,importVersion,getBatch}=await import(url(source))
test('T04: explicit batch assignee reaches the HTTP request and reassignment payload',async()=>{
 let calls=[];globalThis.__t04Fetch=async(path,options)=>{calls.push({path,...options,body:JSON.parse(options.body)});return new Response(JSON.stringify({id:81,assigned_owner_user_id:17}),{status:201})}
 await createBatch(21,{name:' Kiểm kê tháng 01 ',store_id:12,period_label:'2027-01',assigned_owner_user_id:17})
 assert.equal(calls[0].path,'/api/datasets/21/batches');assert.equal(calls[0].body.assigned_owner_user_id,17);assert.equal(calls[0].body.store_id,12);assert.equal(calls[0].body.period_label,'2027-01');assert.equal(calls[0].body.name,'Kiểm kê tháng 01')
 await patchBatch(21,81,{assigned_owner_user_id:18});assert.deepEqual(calls[1].body,{assigned_owner_user_id:18});assert.equal(calls[1].method,'PATCH')
})
test('T04: catalog responsibility is separate from report ownership',async()=>{
 let payload;globalThis.__t04Fetch=async(_,options)=>{payload=JSON.parse(options.body);return new Response('{"id":21}',{status:201})}
 await createDataset({name:'Tồn kho chuẩn',catalog_manager_user_id:15,data_classification:'TEST'});assert.equal(payload.catalog_manager_user_id,15);assert.equal('owner_user_id' in payload,false)
})
test('T04: detailed schema mismatch remains actionable and is a definite rejection',async()=>{
 const message='Thiếu trường ngay_kiem_ke. Thừa trường ngay_nhap. Vui lòng tải CSV mẫu.'
 globalThis.__t04Fetch=async()=>new Response(JSON.stringify({error:{code:'CSV_SCHEMA_MISMATCH',message}}),{status:422})
 await assert.rejects(importVersion(21,new File(['a\n1'],'a.csv'),81),error=>error.message===message&&error.name!=='UploadAcknowledgementError')
})


test('T04: cross-owner batch denial is explicit without showing data',async()=>{
 globalThis.__t04Fetch=async()=>new Response(JSON.stringify({error:{code:'BATCH_OWNER_REQUIRED',message:'scope denied'}}),{status:403})
 await assert.rejects(getBatch(21,82),error=>error.message==='Bạn chỉ được truy cập và thao tác trên đợt được phân công.')
})


test('T04: batch list uses the refreshed current version after another context uploads and checks',async()=>{
 const model=url(fs.readFileSync('src/workspace/workModel.ts','utf8'))
 const app=fs.readFileSync('src/workspace/MvpApp.tsx','utf8')
 const fn='function batchItemState'+app.split('function batchItemState')[1].split('\nfunction Dataset(')[0]
 const {batchItemState}=await import(url('import {qualityOf} from '+JSON.stringify(model)+';\nexport '+fn))
 const old={batch_id:125,rules_revision:2,current_version:{id:198},run:{id:155,error_row_count:1},rules_changed:false}
 const catalog={batch_summaries:[old],versions:[],runs:[{batch_id:125,version_id:198,run_id:155,error_row_count:1,status:'completed'}]}
 const current={id:125,rules_revision:2,latest_version:{id:200,version_number:2,latest_run:{run_id:157,status:'completed',error_row_count:0}}}
 assert.equal(batchItemState(catalog,current).state,'PASSED')
 assert.equal(batchItemState(catalog,current).action.label,'Xem kết quả')
 const waiting={...current,latest_version:{id:200,version_number:2}}
 assert.equal(batchItemState(catalog,waiting).state,'UNCHECKED')
 assert.equal(batchItemState(catalog,{...current,latest_version:{...current.latest_version,latest_run:{...current.latest_version.latest_run,error_row_count:1}}}).state,'HAS_ERRORS')
})
