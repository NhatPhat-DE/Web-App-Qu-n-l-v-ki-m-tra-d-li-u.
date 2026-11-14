const modal='document.querySelector("dialog[open]")'
const get=async url=>evaluate(`fetch(${JSON.stringify(url)}).then(r=>{if(!r.ok)throw Error('GET '+r.status);return r.json()})`)
const keyboard=async(key,code,n,text)=>{for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode:n,...(type==='keyDown'&&text?{text,unmodifiedText:text}:{})})}
const ds=phase==='existing'?61:qa.dataset,batch=phase==='existing'?46:qa.batch,runs=phase==='existing'?[97,98]:qa.runs
const route=(run)=>`/datasets/${ds}/batches/${batch}?tab=results&run_id=${run}`
await send('Page.bringToFront');await send('Emulation.setFocusEmulationEnabled',{enabled:true})
await send('Page.navigate',{url:origin+'/#'+route(runs[0])})
await waitFor(`document.querySelector('.batch-result-summary')?.innerText.includes('Lần kiểm tra 1')&&!document.querySelector('.loading-state')`)
const originals=await Promise.all(runs.map(id=>get(`/api/datasets/${ds}/runs/${id}`)))
assert.deepEqual(originals.map(r=>r.batch_run_number),phase==='existing'?[1,2]:[1,2,3])
assert.deepEqual(originals.map(r=>r.version_number),phase==='existing'?[1,2]:[1,2,2])
if(phase==='existing')assert.deepEqual(originals.map(r=>r.error_row_count),[4,0])
else assert.deepEqual(originals.map(r=>[r.total_rows,r.error_row_count,r.violation_count]),[[3,1,4],[3,0,0],[3,0,0]])
await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:out},null)
for(const width of [1366,768]){
 await send('Emulation.setDeviceMetricsOverride',{width,height:768,deviceScaleFactor:1,mobile:false})
 await go(route(runs[0]),'Lần kiểm tra 1 · Phiên bản 1')
 assert.equal(await evaluate(`document.querySelector('main').innerText.includes('#${runs[0]}')`),false)
 await evaluate('scrollTo(0,0)');await screenshot('run1-'+width)
 await evaluate(`document.querySelector('.batch-result-summary details summary').click()`);await waitFor(`document.querySelector('.batch-result-summary').innerText.includes('Mã hệ thống lần kiểm tra: #${runs[0]}')`);await screenshot('trace-id-'+width);await evaluate(`document.querySelector('.batch-result-summary details summary').click()`)
 if(phase==='acceptance'){
  // Only one required violation remains in the outer table; row1 has four.
  await field('Loại kiểm tra','required');await waitFor(`document.querySelectorAll('.view-record').length===1&&!document.querySelector('.loading-state')`)
 }
 const row=phase==='existing'?2:1,button=`document.querySelector('button[aria-label="Xem bản ghi ${row}"]')`
 await evaluate(`${button}.focus()`);await keyboard('Enter','Enter',13,'\r')
 await waitFor(`${modal}?.querySelector('.record-problems li')&&!document.querySelector('dialog .loading-state')`)
 assert.ok(await evaluate(`${modal}.innerText.includes('Lần kiểm tra 1 · Phiên bản 1')`))
 if(phase==='acceptance'){
  assert.equal(await evaluate(`${modal}.querySelectorAll('[data-record-violation]').length`),4)
  assert.deepEqual(await evaluate(`[...${modal}.querySelectorAll('.record-field-invalid')].map(e=>e.dataset.recordField).sort()`),['diem_hai_long','email','ho_ten'])
  assert.equal(await evaluate(`[...${modal}.querySelectorAll('[data-record-violation]')].filter(e=>e.innerText.includes('Trường: diem_hai_long')).length`),2)
  assert.equal(await evaluate(`${modal}.querySelectorAll('.record-error-reason').length`),4)
 }
 await screenshot('record-full-'+width)
 await evaluate(`${modal}.querySelector('button[aria-label="Đóng"]').focus()`);await keyboard('Tab','Tab',9);assert.ok(await evaluate(`document.activeElement.matches('dialog summary')`));await keyboard(' ','Space',32,' ');assert.ok(await evaluate(`document.activeElement.parentElement.open`))
 await evaluate(`${modal}.querySelector('.record-problems li:last-child').scrollIntoView({block:'end',behavior:'instant'})`);await screenshot('all-reasons-'+width)
 await keyboard('Escape','Escape',27);await waitFor(`!${modal}`);assert.ok(await evaluate(`document.activeElement===${button}`))
 if(phase==='acceptance'){await field('Loại kiểm tra','');await waitFor(`document.querySelectorAll('.view-record').length===4&&!document.querySelector('.loading-state')`)}
 const history='document.querySelector(".run-history")';await evaluate(`${history}.open=true;${history}.querySelector('summary').scrollIntoView({block:'center',behavior:'instant'})`)
 assert.ok(await evaluate(`[...${history}.querySelectorAll('a')].some(a=>a.textContent==='Xem lần kiểm tra 1')`));await screenshot('history-'+width)
 await click('Xem lần kiểm tra 2',history);await waitFor(`document.querySelector('.batch-result-summary')?.innerText.includes('Lần kiểm tra 2 · Phiên bản 2')&&!document.querySelector('.loading-state')`)
 assert.equal(await evaluate(`new URLSearchParams(location.hash.split('?')[1]).get('run_id')`),String(runs[1]))
 if(phase==='acceptance'){await click('Xem lần kiểm tra 3',history);await waitFor(`document.querySelector('.batch-result-summary')?.innerText.includes('Lần kiểm tra 3 · Phiên bản 2')&&!document.querySelector('.loading-state')`);await screenshot('rerun-version2-'+width)}
 const compare=`/datasets/${ds}/batches/${batch}?tab=compare&a=${runs[0]}&b=${runs.at(-1)}`
 await go(compare,'Cùng điều kiện kiểm tra')
 assert.ok(await evaluate(`[...document.querySelectorAll('.filter-bar option')].some(o=>o.textContent==='Lần kiểm tra 1 · Phiên bản 1')`));assert.equal(await evaluate(`document.querySelector('main').innerText.includes('#${runs[0]}')`),false);await screenshot('compare-'+width)
 let loads=0;const listener=e=>{if(JSON.parse(String(e.data)).method==='Page.loadEventFired')loads++};socket.addEventListener('message',listener);await send('Page.reload');for(let n=0;n<200&&!loads;n++)await pause(50);assert.ok(loads);await waitFor(`document.querySelector('main')?.innerText.includes('Cùng điều kiện kiểm tra')&&!document.querySelector('.loading-state')`);assert.equal(await evaluate('location.hash'),'#'+compare);socket.removeEventListener('message',listener)
 checks.push(`${width}px ${phase}: persistent ordinals in result/history/compare/record, system IDs in collapsed trace only; correct old URLs and reload; native Enter/Tab/Space/Escape and restored focus${phase==='acceptance'?';4 errors across3 fields and2 rules on score despite outer required-only filter':''}`)
}
await go(route(runs[0]),'Lần kiểm tra 1 · Phiên bản 1');await click('Xuất CSV lỗi');await waitFor(`document.querySelector('main').innerText.includes('Đã xuất')`)
const expectedFile=`loi-kiem-tra-1-id-${runs[0]}.csv`;for(let n=0;n<100&&!fs.existsSync(path.join(out,expectedFile));n++)await pause(100)
const parsed=Papa.parse(fs.readFileSync(path.join(out,expectedFile),'utf8'),{header:true,skipEmptyLines:true}).data
assert.ok(parsed.length===4&&parsed.every(r=>r['Lần kiểm tra']==='1'&&r['Mã hệ thống lần kiểm tra']===String(runs[0])))
if(phase==='acceptance'){
 await go(`/datasets/${ds}/batches/${qa.other_batch}?tab=results`,'Lần kiểm tra 1 · Phiên bản 1');await screenshot('second-batch-starts-at1')
 assert.equal((await get(`/api/datasets/${ds}/runs/${qa.other_run}`)).batch_run_number,1)
}
checks.push('CSV actual download separates per-batch number1 from immutable system ID; all original results preserved'+(phase==='acceptance'?'; separate batch starts at1':' (97=4 error rows,98=0)'))
assert.deepEqual(writes,[]);assert.deepEqual(errors,[])
fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify({checks,layouts,consoleErrors:errors,writes,phase,origin,dataset:ds,batch,runs:originals.map(r=>({id:r.run_id,number:r.batch_run_number,version:r.version_number,rows:r.total_rows,errorRows:r.error_row_count,violations:r.violation_count}))},null,2))
console.log(JSON.stringify({passed:checks.length,screenshots:layouts.length,phase}))
