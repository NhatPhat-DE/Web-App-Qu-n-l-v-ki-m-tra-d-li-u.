import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
const source=stripTypeScriptTypes(fs.readFileSync(new URL('../src/workspace/handlingDraft.ts',import.meta.url),'utf8'))
const {readReasonDraft,writeReasonDraft,clearReasonDraft,activeReasonDraft,draftKey}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))
function storage(){const values=new Map();return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)}}
const scope={userId:2,datasetId:4,runId:10,violationId:15}
test('Bản nháp giữ nguyên Unicode, xuống dòng, khoảng trắng và đúng thao tác',()=>{
 const s=storage(),draft={action:'RESOLVED',note:'  Bằng chứng\nĐối chiếu tệp chi nhánh.  '}
 assert.equal(writeReasonDraft(scope,draft,s),true);assert.deepEqual(readReasonDraft(scope,s),draft);assert.deepEqual(activeReasonDraft(scope,s),draft)
})
test('Không lẫn lỗi, run, dataset hoặc người dùng; chỉ tự mở bản nháp gần nhất',()=>{
 const s=storage(),draft={action:'IN_PROGRESS',note:'Cần bổ sung tên.'};writeReasonDraft(scope,draft,s)
 for(const key of Object.keys(scope))assert.equal(readReasonDraft({...scope,[key]:scope[key]+1},s),null)
 const other={...scope,violationId:16};writeReasonDraft(other,{action:'RESOLVED',note:'Lỗi khác'},s)
 assert.equal(activeReasonDraft(scope,s),null);assert.deepEqual(readReasonDraft(scope,s),draft);assert.equal(activeReasonDraft(other,s).note,'Lỗi khác')
 clearReasonDraft(scope,s);assert.equal(activeReasonDraft(other,s).note,'Lỗi khác')
})
test('Xóa sau thành công/hủy chỉ xóa đúng lỗi; nhập rỗng cũng bỏ bản nháp',()=>{
 const s=storage();writeReasonDraft(scope,{action:'RESOLVED',note:'Ghi chú'},s);assert.equal(clearReasonDraft(scope,s),true)
 assert.equal(readReasonDraft(scope,s),null);assert.equal(activeReasonDraft(scope,s),null)
 writeReasonDraft(scope,{action:'IN_PROGRESS',note:'Trả lại'},s);writeReasonDraft(scope,{action:'IN_PROGRESS',note:''},s);assert.equal(readReasonDraft(scope,s),null)
})
test('Dữ liệu hỏng, phạm vi sai hoặc sessionStorage bị chặn không làm trắng trang',()=>{
 const s=storage();s.setItem(draftKey(scope),'not json');assert.equal(readReasonDraft(scope,s),null)
 s.setItem(draftKey(scope),JSON.stringify({action:'IGNORED',note:'Không hỗ trợ'}));assert.equal(readReasonDraft(scope,s),null)
 const blocked={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')},removeItem(){throw Error('blocked')}}
 assert.equal(readReasonDraft(scope,blocked),null);assert.equal(writeReasonDraft(scope,{action:'RESOLVED',note:'Giữ'},blocked),false);assert.equal(clearReasonDraft(scope,blocked),false)
 assert.equal(writeReasonDraft({...scope,userId:0},{action:'RESOLVED',note:'Giữ'},s),false)
})
