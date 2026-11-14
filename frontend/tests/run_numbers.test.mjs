import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const source=stripTypeScriptTypes(fs.readFileSync('src/workspace/presentation.ts','utf8'))
const {runLabel}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))
test('Run display uses persisted batch ordinal independently of system ID and version',()=>{
 assert.equal(runLabel({run_id:97,batch_run_number:1,version_number:1}),'Lần kiểm tra 1')
 assert.equal(runLabel({run_id:98,batch_run_number:2,version_number:2}),'Lần kiểm tra 2')
 assert.equal(runLabel({run_id:115,batch_run_number:3,version_number:2}),'Lần kiểm tra 3')
 assert.equal(runLabel({run_id:97,version_number:1}),'Lần kiểm tra chưa xác định')
})
