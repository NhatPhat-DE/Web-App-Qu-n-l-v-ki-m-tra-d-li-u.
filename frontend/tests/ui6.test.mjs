import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
async function load(file){const js=stripTypeScriptTypes(fs.readFileSync(new URL('../src/workspace/'+file,import.meta.url),'utf8'));return import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))}
const {canOperateDataset}=await load('ownership.ts')
const {clearReasonDrafts}=await load('handlingDraft.ts')
test('UI6: chỉ Owner được giao bộ dữ liệu có quyền thao tác; admin/Steward giữ quyền',()=>{
 for(const role of ['admin','data_steward'])assert.equal(canOperateDataset(role,2,3),true)
 assert.equal(canOperateDataset('data_owner',3,3),true)
 for(const owner of [2,null,undefined])assert.equal(canOperateDataset('data_owner',3,owner),false)
 assert.equal(canOperateDataset('data_owner',undefined,undefined),false)
 for(const role of ['viewer','data_manager'])assert.equal(canOperateDataset(role,3,3),false)
})
test('UI6: đăng xuất chủ động chỉ xóa bản nháp xử lý lỗi, giữ dữ liệu ứng dụng khác',()=>{
 const entries=new Map([['quality-handling-draft:v1:2:4:10:15','ghi chú'],['quality-handling-draft:v1:2:active','mã lỗi'],['quality-handling-draft:v1:3:4:10:16','ghi chú khác'],['theme','dark'],['pending-upload','giữ để kiểm tra']])
 const storage={get length(){return entries.size},key:i=>[...entries.keys()][i]??null,removeItem:key=>entries.delete(key)}
 assert.equal(clearReasonDrafts(storage),true)
 assert.deepEqual([...entries.keys()],['theme','pending-upload'])
})
