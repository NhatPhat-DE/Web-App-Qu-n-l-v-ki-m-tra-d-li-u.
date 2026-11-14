const uploadResponseIds=[];socket.addEventListener('message',e=>{const m=JSON.parse(String(e.data));if(m.method==='Network.responseReceived'&&m.params.response.url.includes('/versions/import'))uploadResponseIds.push(m.params.requestId)})
const dialog='document.querySelector("dialog[open], [role=dialog]")'
const get=async url=>evaluate(`fetch(${JSON.stringify(url)}).then(async r=>({status:r.status,body:await r.json()}))`)
await send('Page.navigate',{url:origin+'/#/dashboard'})
await waitFor(`document.querySelector('main')?.innerText.includes('Bắt đầu với CSV từ chi nhánh')&&!document.querySelector('.loading-state')`)
assert.deepEqual(await evaluate(`[...document.querySelectorAll('nav[aria-label="Menu chính"] a')].map(e=>e.textContent.trim())`),['Tổng quan','Bộ dữ liệu'])
assert.equal(await evaluate(`!!document.querySelector('.demo-map,.demo-chart-row')`),false)
await screenshot('empty-start')
await evaluate(`document.querySelector('.mvp-settings summary').click()`);await click('Chi nhánh');await click('Thêm chi nhánh')
await field('Tên chi nhánh','Chi nhánh QA riêng',dialog);await field('Mã chi nhánh','MVP_QA',dialog);await click('Lưu chi nhánh',dialog);await waitFor(`!${dialog}&&!document.querySelector('.loading-state')`)
await click('Bộ dữ liệu','document.querySelector(".sidebar nav")');await click('Tạo bộ dữ liệu');await field('Tên bộ dữ liệu','MVP CSV — database thử riêng',dialog);await field('Mô tả ngắn','Fixture có đáp án cố định',dialog);await click('Lưu bộ dữ liệu',dialog)
await waitFor(`!${dialog}&&location.hash.includes('/datasets/')&&!document.querySelector('.loading-state')`)
const ds=Number(await evaluate(`location.hash.split('/datasets/')[1].split('/')[0]`))
await click('Tạo đợt dữ liệu');await field('Tên đợt dữ liệu','Đợt CSV QA',dialog);await waitFor(`${dialog}?.querySelector('select option[value]:not([value=""])')`)
const branch=(await get('/api/suppliers')).body.stores[0];await field('Chi nhánh',String(branch.store_id),dialog)
assert.equal(await evaluate(`[...${dialog}.querySelectorAll('input')].length`),1)
await click('Lưu đợt dữ liệu',dialog);await waitFor(`!${dialog}&&location.hash.includes('/batches/')&&!document.querySelector('.loading-state')`)
const batch=Number(await evaluate(`location.hash.split('/batches/')[1].split('?')[0]`))
checks.push('Real UI creates branch→dataset(name/description only)→batch(name/branch, no required period); only2 main menus and no empty graphs')

async function upload(n){
 await go(`/datasets/${ds}/batches/${batch}?tab=intake`,'Các phiên bản CSV');await click(n===1?'Tải CSV đầu tiên':'Tải bản đã sửa')
 await waitFor(`${dialog}?.querySelector('input[type=file]')`)
 await evaluate(`(()=>{const dt=new DataTransfer();dt.items.add(new File([${JSON.stringify(qa.fixtures[n])}],'v${n}.csv',{type:'text/csv'}));const e=${dialog}.querySelector('input[type=file]');e.files=dt.files;e.dispatchEvent(new Event('change',{bubbles:true}))})()`)
 await waitFor(`${dialog}?.innerText.includes('Cấu trúc CSV hợp lệ')`)
 if(n===1){assert.ok(await evaluate(`${dialog}.innerText.includes('Chỉ có khoảng trắng')`));await screenshot('v1-preview-whitespace')}
 await click('Xác nhận lưu phiên bản',dialog);await waitFor(`${dialog}?.innerText.includes('Đã lưu phiên bản')||${dialog}?.innerText.includes('Chưa xác nhận được kết quả lưu')`);if(await evaluate(`${dialog}?.innerText.includes('Chưa xác nhận được kết quả lưu')`)){fs.writeFileSync(path.join(out,'upload-debug.json'),JSON.stringify(await Promise.all(uploadResponseIds.map(async id=>({id,...await send('Network.getResponseBody',{requestId:id})}))),null,2));throw Error('Upload acknowledgement rejected; see upload-debug.json')}
}
await upload(1);await click('Thiết lập quy tắc',dialog)
await waitFor(`!${dialog}&&[...document.querySelectorAll('button')].some(b=>b.textContent==='Thêm quy tắc'&&!b.disabled)&&!document.querySelector('.loading-state')`)
const rules=[['NOT_NULL','required','name'],['UNIQUE','unique','id'],['FORMAT','email','email'],['RANGE','numeric_range','score']]
for(const [index,[name,kind,column]] of rules.entries()){
 await click('Thêm quy tắc');await field('Tên quy tắc',name,dialog);await field('Loại kiểm tra',kind,dialog)
 if(kind==='unique'){
  await evaluate(`(()=>{for(const l of ${dialog}.querySelectorAll('fieldset.checkbox-list label')){const e=l.querySelector('input');if(e&&e.checked!==(l.textContent.trim()==='id'))e.click()}})()`)
 }else await field('Trường áp dụng',column,dialog)
 if(kind==='numeric_range'){await field('Nhỏ nhất','0',dialog);await field('Lớn nhất','10',dialog)}
 await click('Lưu quy tắc',dialog);await waitFor(`!${dialog}&&!document.querySelector('.loading-state')`)
 assert.equal((await get(`/api/datasets/${ds}/batches/${batch}/rules?page_size=100`)).body.total,index+1)
}
assert.equal(await evaluate(`document.querySelector('main').innerText.includes('AI gợi ý')`),false)
async function start(){
 await click('Kiểm tra bản hiện hành');await waitFor(`[...${dialog}?.querySelectorAll('button')??[]].some(b=>b.textContent.includes('Bắt đầu kiểm tra')&&!b.disabled)`)
 await evaluate(`[...${dialog}.querySelectorAll('button')].find(b=>b.textContent.includes('Bắt đầu kiểm tra')).click()`)
 await waitFor(`!${dialog}&&document.querySelector('.batch-result-summary')&&!document.querySelector('.loading-state')`)
 const run=Number(await evaluate(`new URLSearchParams(location.hash.split('?')[1]).get('run_id')`));return (await get(`/api/datasets/${ds}/runs/${run}`)).body
}
const r1=await start();assert.deepEqual([r1.total_rows,r1.error_row_count,r1.violation_count],[4,3,6]);await screenshot('v1-results')
// A row can violate four rules even when its parent table is filtered to one.
await field('Loại kiểm tra','pattern');await waitFor(`document.querySelectorAll('.view-record').length===1&&!document.querySelector('.loading-state')`)
await evaluate(`document.querySelector('button[aria-label="Xem bản ghi 1"]').click()`);await waitFor(`${dialog}?.querySelectorAll('[data-record-violation]').length===4&&!document.querySelector('dialog .loading-state')`)
const rowErrors=(await get(`/api/datasets/${ds}/runs/${r1.run_id}/violations?row_number=1&page_size=100`)).body.items
assert.deepEqual(await evaluate(`[...${dialog}.querySelectorAll('[data-record-violation]')].map(e=>Number(e.dataset.recordViolation)).sort((a,b)=>a-b)`),rowErrors.map(e=>e.id).sort((a,b)=>a-b))
assert.deepEqual(await evaluate(`[...${dialog}.querySelectorAll('.record-field-invalid')].map(e=>e.dataset.recordField).sort()`),['email','id','name','score'])
for(const width of [1366,768]){await send('Emulation.setDeviceMetricsOverride',{width,height:768,deviceScaleFactor:1,mobile:false});await screenshot('record-multiple-errors-'+width)}
await send('Emulation.setDeviceMetricsOverride',{width:1366,height:900,deviceScaleFactor:1,mobile:false});await evaluate(`${dialog}.querySelector('button[aria-label="Đóng"]').click()`);await waitFor(`!${dialog}`);await field('Loại kiểm tra','');await waitFor(`document.querySelectorAll('.view-record').length===6&&!document.querySelector('.loading-state')`)
checks.push('Separate DB: record1 shows all4 violations/4 highlighted fields even when parent table is filtered to FORMAT only; checked1366/768 with existing fixed fixture')
await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:out},null);await click('Xuất CSV lỗi');await waitFor(`document.querySelector('main').innerText.includes('Đã xuất 6 lượt vi phạm')`)
for(let n=0;n<100&&!fs.readdirSync(out).some(f=>f.endsWith('.csv'));n++)await pause(100)
const {default:Papa}=await import('papaparse'),csvFile=fs.readdirSync(out).find(f=>f.endsWith('.csv'))
assert.ok(csvFile);const csv=Papa.parse(fs.readFileSync(path.join(out,csvFile),'utf8'),{header:true,skipEmptyLines:true}).data
assert.equal(csv.length,6);assert.ok(csv.some(r=>r['Giá trị gốc (JSON)']==='["=1+1"]'));assert.ok(csv.some(r=>r['Giá trị'].startsWith("'=1+1")))
assert.ok(csv.every(r=>r['Chi nhánh']==='Chi nhánh QA riêng'&&r['Phiên bản']==='v1'))
checks.push('Uploaded v1 preview preserves whitespace;4 rule groups configured via UI; engine4 records/3 error rows/6 violations; real CSV6 rows, branch/run context and formula protection with original JSON')

await upload(2)
// Close after confirmed save; next version exists but has no run yet.
await click('Thiết lập quy tắc',dialog);await waitFor(`!${dialog}&&!document.querySelector('.loading-state')`)
const pendingKpi=(await get('/api/batch-dashboard')).body;assert.equal(pendingKpi.total_rows,0);assert.equal(pendingKpi.items[0].run,null)
await go('/dashboard','Tổng quan');await waitFor(`!document.querySelector('.loading-state')`);await screenshot('v2-unchecked-dashboard')
await go(`/datasets/${ds}/batches/${batch}?tab=results`,'Chưa có lần kiểm tra');const r2=await start();assert.deepEqual([r2.total_rows,r2.error_row_count,r2.violation_count],[4,1,1])
await upload(3);await click('Thiết lập quy tắc',dialog);await waitFor(`!${dialog}&&!document.querySelector('.loading-state')`)
const r3=await start();assert.deepEqual([r3.total_rows,r3.error_row_count,r3.violation_count],[4,0,0]);await screenshot('v3-clean')
const compareUrl=`/datasets/${ds}/batches/${batch}?tab=compare&a=${r1.run_id}&b=${r3.run_id}`
await go(compareUrl,'So sánh chất lượng');await waitFor(`document.querySelector('main').innerText.includes('Cùng điều kiện kiểm tra')`);await screenshot('compare-v1-v3')
assert.ok(await evaluate(`document.querySelector('main').innerText.includes('Chênh lệch tổng không chứng minh lỗi cụ thể')`))
const comparable=(await get(`/api/datasets/${ds}/run-comparison?a_run_id=${r1.run_id}&b_run_id=${r3.run_id}`)).body
assert.equal(comparable.delta.error_row_count,-3);assert.equal(comparable.delta.violation_count,-6)
checks.push('New v2 before check excludes previous run from KPI; reordered v2=4/1/1 then v3=4/0/0; same-condition comparison deltas−3 rows/−6 violations, no issue-resolution inference or workflow activation')

const oldSnapshot=JSON.stringify(r1.rule_snapshot)
await go(`/datasets/${ds}/batches/${batch}?tab=rules`,'Quy tắc riêng của đợt');await evaluate(`document.querySelector('button[aria-label="Sửa quy tắc RANGE"]').click()`);await waitFor(`${dialog}?.querySelector('[data-rule-field=max]')`);await field('Lớn nhất','20',dialog);await click('Lưu quy tắc',dialog);await waitFor(`!${dialog}&&!document.querySelector('.loading-state')`)
assert.equal(JSON.stringify((await get(`/api/datasets/${ds}/runs/${r1.run_id}`)).body.rule_snapshot),oldSnapshot)
const stale=(await get('/api/batch-dashboard')).body;assert.equal(stale.total_rows,0);assert.equal(stale.recheck_batches,1)
const r4=await start();assert.equal(r4.error_row_count,0)
await go(`/datasets/${ds}/batches/${batch}?tab=compare&a=${r1.run_id}&b=${r4.run_id}`,'So sánh chất lượng');await waitFor(`document.querySelector('main').innerText.includes('Khác quy tắc')`);assert.ok(await evaluate(`document.querySelector('main').innerText.includes('Không áp dụng')`));await screenshot('different-rules-no-improvement-claim')
checks.push('Changing RANGE keeps old snapshot unchanged and removes stale KPI; rerun same v3 clean; cross-rule comparison displays Not applicable and does not claim improvement')

let loads=0;socket.addEventListener('message',e=>{if(JSON.parse(String(e.data)).method==='Page.loadEventFired')loads++})
await go(compareUrl,'So sánh chất lượng');const oldLoads=loads;await send('Page.reload');for(let n=0;n<200&&loads===oldLoads;n++)await pause(50);assert.ok(loads>oldLoads);await waitFor(`document.querySelector('main')?.innerText.includes('Cùng điều kiện kiểm tra')&&!document.querySelector('.loading-state')`);assert.equal(await evaluate('location.hash'),'#'+compareUrl)
await go('/dashboard','Tổng quan');await evaluate('history.back()');await waitFor(`location.hash===${JSON.stringify('#'+compareUrl)}&&document.querySelector('main')?.innerText.includes('Cùng điều kiện kiểm tra')`)
for(const width of [1366,768]){
 await send('Emulation.setDeviceMetricsOverride',{width,height:768,deviceScaleFactor:1,mobile:false})
 await go('/dashboard','Tổng quan');await screenshot('overview-'+width)
 await go(`/datasets/${ds}/batches/${batch}?tab=results`,'Không có vi phạm quy tắc');await screenshot('batch-clean-'+width)
 await go(`/datasets/${ds}/batches/${batch}?tab=results&run_id=${r1.run_id}`,'Các lỗi cần kiểm tra lại');await screenshot('historical-errors-'+width)
}
assert.deepEqual(errors,[])
fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify({checks,layouts,consoleErrors:errors,dataset:ds,batch,runs:[r1,r2,r3,r4].map(r=>({id:r.run_id,rows:r.total_rows,errorRows:r.error_row_count,violations:r.violation_count})),disposableDatabaseOnly:true},null,2))
console.log(JSON.stringify({passed:checks.length,screenshots:layouts.length,dataset:ds,batch}))
