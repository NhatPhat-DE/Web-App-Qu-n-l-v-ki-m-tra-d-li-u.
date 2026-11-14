import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
let next=0
async function store(){const source=fs.readFileSync(new URL('../src/workspace/confirmationState.ts',import.meta.url),'utf8');const js=stripTypeScriptTypes(source);return import('data:text/javascript,'+encodeURIComponent(js)+'#'+next++)}
test('UI4: cancel confirmation returns false and clears only the pending question',async()=>{const s=await store();let calls=0;const unsub=s.subscribeConfirmation(()=>calls++);const p=s.confirmAction({message:'Giữ dữ liệu'});assert.equal(s.getConfirmation().message,'Giữ dữ liệu');s.getConfirmation().finish(false);assert.equal(await p,false);assert.equal(s.getConfirmation(),null);assert.equal(calls,2);unsub()})
test('UI4: explicit confirmation resolves true; repeated click does not replace question',async()=>{const s=await store();const p=s.confirmAction({message:'Bỏ thay đổi'});assert.equal(await s.confirmAction({message:'Nhấn lặp'}),false);assert.equal(s.getConfirmation().message,'Bỏ thay đổi');s.getConfirmation().finish(true);assert.equal(await p,true);assert.equal(s.getConfirmation(),null)})
