import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'

async function load(file) {
  const source = fs.readFileSync(new URL('../src/workspace/'+file, import.meta.url),'utf8')
  return import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source)).toString('base64'))
}
const {handlingSnapshot, incompleteHistory, previousRuns, scanPending, pendingGroups, scanSize} = await load('handlingState.ts')
const {comparisonAction} = await load('ownership.ts')
const {percent} = await load('presentation.ts')
const run = id => ({run_id:id, batch_id:42, status:'completed', violation_count:1})
const pending = {id:22, violation_id:55, status:'PENDING_RECHECK', revision:2, events:[]}

test('UX-01: only a valid empty response confirms no handling records', () => {
  assert.equal(handlingSnapshot({items:[]},2).byViolation.size,0)
  for (const invalid of [null,{}, {items:null},{items:[null]},{items:[{...pending,status:'OTHER'}]}])
    assert.throws(()=>handlingSnapshot(invalid,2))
})
test('UX-01: duplicate records count once, conflicting statuses are not inferred', () => {
  assert.equal(handlingSnapshot({items:[pending,pending]},1).items.length,1)
  assert.throws(()=>handlingSnapshot({items:[pending,{...pending,status:'RESOLVED'}]},2))
  assert.throws(()=>handlingSnapshot({items:[pending]},0))
})
test('UX-02: older runs with violations in this batch only, including the fourth', () => {
  const history = [run(6),run(5),run(4),run(3),run(2),run(1),run(1),
    {...run(0),batch_id:12},{...run(0),status:'failed'},{...run(0),violation_count:0}]
  for (const violation_count of [0,1]) {
    const items = previousRuns(history, {...run(5),violation_count})
    assert.deepEqual(items.map(x=>x.run_id),[4,3,2,1])
  }
})
test('UX-02: incomplete scan retains successes and counts each pending ID once', async () => {
  const history = [4,3,2,1].map(run)
  const result = await scanPending(history,new AbortController().signal, async r => {
    if(r.run_id===3)throw Error('network')
    return {items:r.run_id===4?[]:[pending]}
  })
  assert.deepEqual(result.failed,[run(3)])
  assert.deepEqual(pendingGroups(history,result.pending),[{run:run(2),count:1}])
})
test('UX-02: bounded requests and cancellation', async () => {
  const signal = new AbortController()
  let active=0, high=0, calls=0
  const load = async () => {
    calls++; high=Math.max(high,++active)
    await new Promise(resolve=>setImmediate(resolve))
    active--; return {items:[]}
  }
  await scanPending(Array.from({length:50},(_,i)=>run(i)),signal.signal,load)
  assert.equal(calls,scanSize)
  assert.ok(high<=2)
  signal.abort()
  await assert.rejects(scanPending([run(1)],signal.signal,load), {name:'AbortError'})
  assert.equal(calls,scanSize)
})
test('UX-03/13: comparison actions respect write access and target the right tab', () => {
  for (const file of [true,false]) for (const rules of [true,false]) {
    assert.match(comparisonAction(file,rules,false,false).label,/^Xem /)
    assert.equal(comparisonAction(file,rules,false,false).tab,file&&!rules?'rules':'intake')
  }
  assert.deepEqual(comparisonAction(true,false,false,true),{label:'Xem quy tắc',tab:'rules'})
  assert.deepEqual(comparisonAction(true,false,true,true),{label:'Thiết lập quy tắc',tab:'rules'})
})
test('UX-09: percentage presentation rounds without changing underlying values', () => {
  assert.equal(percent(100-5/24*100),'79,17%')
  assert.equal(percent('79.1667'),'79,17%')
  assert.equal(percent(null),'Chưa có kết quả')
})

test('UX-02: batch numbering wins over global IDs, a gap is reported', () => {
  const current = {...run(10),batch_run_number:3}
  const first = {...run(12),batch_run_number:1}
  const second = {...run(8),batch_run_number:2}
  const later = {...run(9),batch_run_number:4}
  assert.deepEqual(previousRuns([later,first,second],current),[second,first])
  assert.equal(incompleteHistory([first,first,later],current),true)
  assert.equal(incompleteHistory([first,second,current,later],current),false)
})
