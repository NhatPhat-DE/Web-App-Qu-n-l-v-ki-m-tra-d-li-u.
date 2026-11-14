// Read-only existing QA checks, called by verify-exp01-local.py.
import assert from 'node:assert/strict'
import Papa from 'papaparse'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {once} from 'node:events'

let input='';for await(const chunk of process.stdin)input+=chunk
const {origin,backendOrigin,token,qa,phase}=JSON.parse(input);input=''
assert.equal(origin,'http://127.0.0.1:5173','Read-only local QA verification')
const out=path.resolve('test-artifacts/demo-ui-'+phase);fs.mkdirSync(out,{recursive:true})

const browserPath=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',path.join(process.env.LOCALAPPDATA??'','ms-playwright/chromium-1248/chrome-win64/chrome.exe')].find(fs.existsSync)
assert.ok(browserPath,'Installed Chromium required')
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'demo-ui-browser-'))
const browser=spawn(browserPath,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{windowsHide:true,stdio:'ignore'})
const pause=ms=>new Promise(r=>setTimeout(r,ms)),pending=new Map(),errors=[],checks=[],layouts=[],writes=[]
let socket,sessionId,seq=0
function send(method,params={},session=sessionId){return new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error(`CDP timeout ${method}`))},20000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params,...(session?{sessionId:session}:{})}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value}
async function waitFor(expression){for(let i=0;i<250;i++){if(await evaluate(`Boolean(${expression})`))return;await pause(100)}throw Error(`UI timeout ${expression}; ${(await evaluate('document.body.innerText')).slice(-2500)}`)}
async function go(hash,text){await evaluate(`location.hash=${JSON.stringify(hash)}`);await waitFor(`document.querySelector('main')?.innerText.includes(${JSON.stringify(text)}) && !document.querySelector('.loading-state')`);await pause(180)}
async function click(text,scope='document'){await waitFor(`(()=>{const root=${scope};const e=root&&[...root.querySelectorAll('button,a')].find(e=>e.textContent.trim()===${JSON.stringify(text)}&&!e.disabled);if(!e)return false;e.click();return true})()`);await pause(120)}
async function setValue(selector,value){await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});const proto=e.tagName==='SELECT'?HTMLSelectElement.prototype:e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`);await pause(100)}
async function field(label,value,scope='document'){const selector=await evaluate(`(()=>{const e=[...${scope}.querySelectorAll('label')].find(e=>e.querySelector('span')?.textContent.replace(' *','').trim()===${JSON.stringify(label)})?.querySelector('input,select,textarea');if(!e)throw Error('Missing field ${label}');e.dataset.qa='active';return '[data-qa="active"]';})()`);await setValue(selector,value);await evaluate(`document.querySelector(${JSON.stringify(selector)})?.removeAttribute('data-qa')`)}
async function screenshot(label){await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');const size=await evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth})');assert.ok(size.scroll<=size.width+1,`${label}: horizontal page overflow`);layouts.push({label,...size});const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,label+'.png'),Buffer.from(r.data,'base64'))}
async function selectBatchCheckbox(name){await evaluate(`(()=>{const e=[...document.querySelectorAll('.batch-options label')].find(e=>e.textContent.includes(${JSON.stringify(name)}))?.querySelector('input');if(!e)throw Error('Missing batch checkbox');e.click()})()`);await pause(120)}
try{
 let ready=false;for(let i=0;i<150;i++){if(fs.existsSync(path.join(profile,'DevToolsActivePort'))){ready=true;break}assert.equal(browser.exitCode,null);await pause(100)}assert.ok(ready)
 const [port,endpoint]=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').trim().split(/\r?\n/)
 socket=new WebSocket(`ws://127.0.0.1:${port}${endpoint}`);await once(socket,'open')
 socket.addEventListener('message',event=>{const m=JSON.parse(String(event.data));if(m.id){const p=pending.get(m.id);if(!p)return;clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);else if(m.method==='Network.requestWillBeSent'&&m.params.request.url.startsWith(origin+'/api/')&&!['GET','HEAD'].includes(m.params.request.method))writes.push({method:m.params.request.method,path:new URL(m.params.request.url).pathname})})
 const t=await send('Target.createTarget',{url:'about:blank'},null);sessionId=(await send('Target.attachToTarget',{targetId:t.targetId,flatten:true},null)).sessionId
 await send('Page.enable');await send('Runtime.enable');await send('Network.enable');await send('DOM.enable')
 await send('Network.setCookie',{name:'datalens_session',value:token,url:origin+'/api',path:'/api',httpOnly:true,sameSite:'Lax'})
 await send('Emulation.setDeviceMetricsOverride',{width:1366,height:900,deviceScaleFactor:1,mobile:false})





 await send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{const original=window.fetch;window.fetch=function(input,init){if(!['GET','HEAD'].includes((init?.method??input?.method??'GET').toUpperCase()))throw Error('Read-only QA');return original.call(this,input,init)}})()`})




 if(phase.startsWith('result-record-')){
  const after=phase.endsWith('after'),getQA=async url=>evaluate(`fetch(${JSON.stringify(url)}).then(r=>{if(!r.ok)throw Error('GET '+r.status);return r.json()})`),modal='document.querySelector("dialog[open]")'
  await send('Page.navigate',{url:origin+'/#/datasets/61/batches/46?tab=results&run_id=97'})
  await waitFor(`document.querySelector('.violation-list tbody tr')&&!document.querySelector('.loading-state')`)
  await send('Page.bringToFront');await send('Emulation.setFocusEmulationEnabled',{enabled:true})
  const r1=await getQA('/api/datasets/61/runs/97'),r2=await getQA('/api/datasets/61/runs/98');assert.deepEqual([r1.error_row_count,r2.error_row_count],[4,0])
  for(const width of [1366,768]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:768,deviceScaleFactor:1,mobile:false})
   await go('/datasets/61/batches/46?tab=results&run_id=97','Các lỗi cần kiểm tra lại')
   await evaluate('scrollTo(0,0)');await screenshot('v1-results-'+width)
   await evaluate(`document.querySelector('button[aria-label="Xem bản ghi 2"]').click()`);await waitFor(`${modal}&&!document.querySelector('dialog .loading-state')`);await screenshot('record-2-'+width);await evaluate(`${modal}.querySelector('button[aria-label="Đóng"]').click()`);await waitFor(`!${modal}`)
   if(after){
    assert.ok(await evaluate(`document.querySelector('.violation-list th:last-child').textContent==='Thao tác'`));assert.ok(await evaluate(`[...document.querySelectorAll('.view-record')].every(b=>b.textContent.includes('Xem bản ghi'))`))
    const all=(await getQA('/api/datasets/61/runs/97/violations?page_size=100')).items,rows=[...new Set(all.map(v=>v.row_number))]
    for(const row of rows){
     const button=`document.querySelector('button[aria-label="Xem bản ghi ${row}"]')`
     if(row===rows[0]){await pause(150);await evaluate(`${button}.focus()`);assert.ok(await evaluate(`document.activeElement===${button}`));for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',windowsVirtualKeyCode:13,...(type==='keyDown'?{text:'\r',unmodifiedText:'\r'}:{})})}else {await evaluate(`${button}.focus()`);await evaluate(`${button}.click()`)}
     await waitFor(`${modal}?.querySelector('.record-problems li')&&!document.querySelector('dialog .loading-state')`)
     assert.ok(await evaluate(`${modal}.querySelector('h2').textContent==='Bản ghi ${row}'`))
     const source=await getQA(`/api/datasets/61/versions/${r1.version_id}/rows?page=${row}&page_size=1`),violations=all.filter(v=>v.row_number===row),highlighted=[...new Set(violations.flatMap(v=>v.columns))].sort()
     assert.deepEqual(await evaluate(`[...${modal}.querySelectorAll('[data-record-field]')].map(e=>e.dataset.recordField)`),source.header)
     assert.deepEqual(await evaluate(`[...${modal}.querySelectorAll('[data-record-field] dd')].map(e=>e.innerText)`),source.items[0].values.map(v=>v==null||v===''?'Trống':/^\s+$/.test(v)?'Chỉ có khoảng trắng':String(v)))
     assert.deepEqual(await evaluate(`[...${modal}.querySelectorAll('.record-field-invalid')].map(e=>e.dataset.recordField).sort()`),highlighted)
     assert.equal(await evaluate(`${modal}.querySelectorAll('[data-record-violation]').length`),violations.length)
     assert.ok(await evaluate(`[...${modal}.querySelectorAll('.record-error-reason')].every(e=>e.textContent.length>10)`))
     if(row===rows[0]){
      // Native Tab must reach the new disclosure within the modal focus trap.
      await evaluate(`${modal}.querySelector('button[aria-label="Đóng"]').focus()`);for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:'Tab',code:'Tab',windowsVirtualKeyCode:9});assert.ok(await evaluate(`document.activeElement.matches('dialog summary')`))
      for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:' ',code:'Space',windowsVirtualKeyCode:32,...(type==='keyDown'?{text:' ',unmodifiedText:' '}:{})});assert.ok(await evaluate(`document.activeElement.parentElement.open`));await screenshot('record-keyboard-'+width)
     }
     for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await waitFor(`!${modal}`);assert.ok(await evaluate(`document.activeElement===${button}`))
    }
    const summary='document.querySelector(".run-history>summary")'
    if(await evaluate(`document.querySelector('.run-history').open`))await evaluate(`${summary}.click()`);await waitFor(`!document.querySelector('.run-history').open`)
    await pause(180);const closedArrow=await evaluate(`getComputedStyle(${summary},'::before').transform`)
    await evaluate(`${summary}.scrollIntoView({block:'center',behavior:'instant'})`);await pause(180)
    let box=await evaluate(`(()=>{const r=${summary}.getBoundingClientRect();return {x:r.right-8,y:r.top+r.height/2}})()`)
    for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,...box,button:'left',clickCount:1})
    await waitFor(`document.querySelector('.run-history').open`);await pause(180);assert.notEqual(await evaluate(`getComputedStyle(${summary},'::before').transform`),closedArrow);assert.ok(await evaluate(`[...document.querySelectorAll('.run-history a')].some(a=>a.textContent==='Xem lần kiểm tra #97')`));await screenshot('history-open-'+width)
    // Re-measure after expansion/scroll anchoring before clicking the same row edge.
    await evaluate(`${summary}.scrollIntoView({block:'center',behavior:'instant'})`);await pause(180);box=await evaluate(`(()=>{const r=${summary}.getBoundingClientRect();return {x:r.right-8,y:r.top+r.height/2}})()`)
    for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,...box,button:'left',clickCount:1});await waitFor(`!document.querySelector('.run-history').open`)
    await evaluate(`${summary}.focus()`);for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',windowsVirtualKeyCode:13,...(type==='keyDown'?{text:'\r',unmodifiedText:'\r'}:{})});await waitFor(`document.querySelector('.run-history').open`)
    assert.ok(await evaluate(`document.activeElement.matches(':focus-visible')&&getComputedStyle(document.activeElement).outlineStyle!=='none'`));await screenshot('history-keyboard-focus-'+width)
    await click('Xem lần kiểm tra #98','document.querySelector(".run-history")');await waitFor(`document.querySelector('.batch-result-summary')?.innerText.includes('#98')&&document.querySelector('.violation-list')?.dataset.clean==='true'&&!document.querySelector('.loading-state')`);assert.ok(await evaluate(`document.querySelector('.batch-result-summary').innerText.includes('6 bản ghi · 0 dòng lỗi · 0 lượt vi phạm')`));await screenshot('v2-clean-'+width)
    await click('Xem lần kiểm tra #97','document.querySelector(".run-history")');await waitFor(`document.querySelector('.batch-result-summary')?.innerText.includes('#97')&&document.querySelectorAll('.view-record').length===4&&!document.querySelector('.loading-state')`)
    checks.push(`${width}px QA61/batch46:4 rows open correct full v1 records with all saved reasons/highlighted fields; Enter/Tab/Space/Escape and restored focus; whole history header right-edge toggles; links97/98 open correct historical/current result, v1 errors4/v2 errors0 unchanged`)

   }
  }
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[])
  fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify({checks,layouts,consoleErrors:errors,writes,phase,qa:{dataset:61,batch:46,v1:97,v2:98}},null,2));console.log(JSON.stringify({passed:checks.length,screenshots:layouts.length}))
 }
 if(phase==='mvp-live'){
  const getLive=async url=>evaluate(`fetch(${JSON.stringify(url)}).then(r=>r.json())`)
  await send('Page.navigate',{url:origin+'/#/dashboard'});await waitFor(`document.querySelector('main')?.innerText.includes('Bắt đầu với CSV từ chi nhánh')&&!document.querySelector('.loading-state')`)
  assert.equal((await getLive('/api/datasets')).total,0);assert.equal((await getLive('/api/suppliers')).stores.length,0);assert.equal((await getLive('/api/suppliers')).brands.length,0);assert.equal((await getLive('/api/batch-dashboard')).items.length,0)
  for(const width of [1366,768]){await send('Emulation.setDeviceMetricsOverride',{width,height:768,deviceScaleFactor:1,mobile:false});await evaluate('scrollTo(0,0)');await screenshot('clean-live-'+width)}
  await go('/datasets','Chưa có bộ dữ liệu');await screenshot('datasets-empty-live-768');await go('/settings/branches','Chưa có chi nhánh');await screenshot('branches-empty-live-768')
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);checks.push('Live application clean: zero datasets/batches/branches/brands, guided overview at1366/768; read-only, no fixtures or graphs')
  fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify({checks,layouts,consoleErrors:errors,writes,phase},null,2));console.log(JSON.stringify({passed:checks.length,screenshots:layouts.length}))
 }
 if(phase.startsWith('period-filter-')){
  const after=phase.endsWith('after'),getData=async url=>evaluate(`fetch(${JSON.stringify(url)}).then(r=>{if(!r.ok)throw Error('GET '+r.status);return r.json()})`)
  let periodPageLoads=0;socket.addEventListener('message',e=>{if(JSON.parse(String(e.data)).method==='Page.loadEventFired')periodPageLoads++})
  await send('Page.navigate',{url:origin+'/#/dashboard?data_scope=TEST&dataset_id=58'})
  await waitFor(`document.querySelector('.demo-scope')&&!document.querySelector('.loading-state')`)
  const batch=await getData('/api/datasets/58/batches/39'),period=batch.period_label
  assert.ok(period,'Existing QA period required')
  for(const width of [1366,768]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:768,deviceScaleFactor:1,mobile:false})
   await go('/dashboard?data_scope=TEST&dataset_id=58','Dashboard chất lượng dữ liệu vận hành')
   if(!after){await screenshot('period-main-before-'+width);continue}
   const viewportLoads=periodPageLoads;await send('Page.reload');for(let n=0;n<200&&periodPageLoads===viewportLoads;n++)await pause(50);assert.ok(periodPageLoads>viewportLoads);await waitFor(`document.querySelector('.scope-advanced')&&!document.querySelector('.loading-state')`)
   const advanced='document.querySelector(".scope-advanced")',chip='document.querySelector("[data-period-filter]")',query='new URLSearchParams(location.hash.split("?")[1])'
   await waitFor(`${advanced}&&!${advanced}.open`)
   assert.equal(await evaluate(`document.querySelector('.demo-scope').innerText.includes('Kỳ tiếp nhận')`),false)
   await evaluate(`${advanced}.querySelector('summary').click()`);await waitFor(`${advanced}.open`);await field('Kỳ tiếp nhận',period);await waitFor(`${query}.get('period')===${JSON.stringify(period)}&&${chip}&&!document.querySelector('.loading-state')`)
   await screenshot('advanced-open-'+width)
   await evaluate(`${advanced}.querySelector('summary').click()`);await waitFor(`!${advanced}.open&&${chip}.offsetHeight>0`);assert.ok(await evaluate(`${chip}.innerText.includes(${JSON.stringify('Kỳ tiếp nhận: '+period)})`));await screenshot('active-period-collapsed-'+width)
   await evaluate(`document.querySelector('[aria-label="Bỏ lọc kỳ tiếp nhận"]').click()`);await waitFor(`!${query}.has('period')&&!${chip}`);assert.equal(await evaluate(`${query}.get('dataset_id')`),'58');assert.equal(await evaluate(`${query}.get('data_scope')`),'TEST')
   await evaluate('history.back()');await waitFor(`${chip}&&${query}.get('period')===${JSON.stringify(period)}`);const oldLoads=periodPageLoads;await send('Page.reload');for(let n=0;n<200&&periodPageLoads===oldLoads;n++)await pause(50);assert.ok(periodPageLoads>oldLoads);await waitFor(`${advanced}&&!${advanced}.open&&${chip}&&!document.querySelector('.loading-state')`);assert.equal(await evaluate(`${query}.get('period')`),period)
   await evaluate(`document.querySelector('.demo-reset').click()`);await waitFor(`!${query}.has('period')&&!${chip}&&!document.querySelector('.loading-state')`);await evaluate('history.back()');await waitFor(`${chip}&&${query}.get('period')===${JSON.stringify(period)}&&!document.querySelector('.loading-state')`)
   // Follow the existing action which carries the chosen work scope.
   await evaluate(`document.querySelector('.demo-scope a.button-primary').click()`);await waitFor(`document.querySelector('.screen-submit')&&${chip}&&!document.querySelector('.loading-state')`);assert.equal(await evaluate(`${query}.get('period')`),period);assert.equal(await evaluate(`${advanced}.open`),false);await screenshot('submit-period-'+width)
   await evaluate('history.back()');await waitFor(`document.querySelector('.demo-dashboard')&&${chip}&&!document.querySelector('.loading-state')`)
   for(const route of ['submit','rules','issues','reporting','work/intake']){
    await go('/'+route+'?'+new URLSearchParams({data_scope:'TEST',dataset_id:'58',business:'ALL',period}),route==='reporting'?'Báo cáo chất lượng dữ liệu':route==='rules'?'Quy tắc kiểm tra':route==='issues'?'Quản lý lỗi':'Nộp & Kiểm tra')
    assert.equal(await evaluate(`${advanced}.open`),false);assert.ok(await evaluate(`${chip}.innerText.includes(${JSON.stringify(period)})`));await evaluate(`${advanced}.querySelector('summary').click()`);await waitFor(`${advanced}.open`);assert.equal(await evaluate(`${advanced}.querySelector('select').value`),period);await screenshot(route.replace('/','-')+'-period-'+width)
   }
   await go('/dashboard?data_scope=TEST&period=__period_no_match__','Không có đợt khớp bộ lọc');assert.ok(await evaluate(`${chip}.innerText.includes('__period_no_match__')`));await evaluate(`${advanced}.querySelector('summary').click()`);assert.equal(await evaluate(`${advanced}.querySelector('select').value`),'__period_no_match__');await click('Xóa bộ lọc','document.querySelector(".dashboard-empty")');await waitFor(`location.hash==='#/dashboard?data_scope=TEST'&&!${chip}&&!document.querySelector('.loading-state')`)
   await go('/dashboard?data_scope=TEST&period=__none__','Dashboard chất lượng dữ liệu vận hành');assert.ok(await evaluate(`${chip}.innerText.includes('Kỳ tiếp nhận: Chưa có kỳ tiếp nhận')`));await evaluate(`document.querySelector('[aria-label="Bỏ lọc kỳ tiếp nhận"]').click()`);await waitFor(`!${chip}&&!${query}.has('period')`)
   checks.push(`${width}px: advanced closed by default, toggle/select/collapsed chip/remove-only-period; shared reset and empty-state reset clear period; action navigation/native Back/reload and legacy URL period preserved; shared Dashboard/submit/rules/issues/reporting/work-intake match; absent/unknown period URLs remain explicit`)

  }
  if(after){
   await go('/submit?data_scope=TEST&dataset_id=58&business=ALL','Nộp & Kiểm tra');await click('Tiếp nhận đợt mới');await waitFor(`document.querySelector('dialog[open], [role=dialog]')`);assert.ok(await evaluate(`[...document.querySelectorAll('dialog[open] label,[role=dialog] label')].some(l=>l.innerText.includes('Kỳ tiếp nhận')&&l.querySelector('input'))`));await click('Hủy','document.querySelector("dialog[open], [role=dialog]")')
   await go('/datasets/60/batches/45?tab=intake','Tiếp nhận & phiên bản');await waitFor(`!document.querySelector('.loading-state')`);await evaluate(`[...document.querySelectorAll('summary')].find(s=>s.textContent.includes('Thông tin tiếp nhận và lịch sử')).click()`);await click('Sửa thông tin đợt');await waitFor(`document.querySelector('dialog[open], [role=dialog]')`);assert.ok(await evaluate(`[...document.querySelectorAll('dialog[open] label,[role=dialog] label')].some(l=>l.innerText.includes('Kỳ tiếp nhận')&&l.querySelector('input')?.value)`));await click('Hủy','document.querySelector("dialog[open], [role=dialog]")')
   checks.push('Create/edit batch forms still have Kỳ tiếp nhận field and existing period; opened/cancelled without saving or modifying QA')
  }
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[])
  fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify({checks,layouts,consoleErrors:errors,writes,phase,period},null,2));console.log(JSON.stringify({passed:checks.length,screenshots:layouts.length}))
 }
 if(phase.startsWith('reform-polish-')){
  const after=phase.endsWith('after'),getData=async url=>evaluate(`fetch(${JSON.stringify(url)}).then(r=>{if(!r.ok)throw Error('GET '+r.status);return r.json()})`)
  const capture=async label=>{await pause(200);const layout=await send('Page.getLayoutMetrics'),size=await evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth})');assert.ok(size.scroll<=size.width+1,label+': overflow');layouts.push({label,...size});const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:size.width,height:Math.min(layout.cssContentSize.height,2500),scale:1}});fs.writeFileSync(path.join(out,label+'.png'),Buffer.from(shot.data,'base64'))}
  await send('Page.navigate',{url:origin+'/#/dashboard'})
  await waitFor(`document.querySelector('.demo-scope')&&!document.querySelector('.loading-state')`)
  const data=await getData('/api/batch-dashboard?data_scope=ALL'),b45=data.items.find(i=>i.batch_id===45);assert.ok(b45,'Existing batch45 required')
  const routes=[['business','/dashboard'],['trial','/dashboard?data_scope=TEST'],['unmatched','/dashboard?data_scope=TEST&period=__reform_no_matching_period__'],['clean','/datasets/58/batches/39?tab=results'],['errors',`/datasets/${b45.dataset_id}/batches/45?tab=results`]]
  for(const width of [1366,768]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:768,deviceScaleFactor:1,mobile:false})
   for(const [name,hash] of routes){
    await go(hash,name==='clean'||name==='errors'?'Kết quả':'Dashboard chất lượng dữ liệu vận hành')
    await waitFor(`!document.querySelector('.loading-state')`);if(name==='trial')await waitFor(`[...document.querySelectorAll('.demo-source-card strong')].every(e=>e.textContent!=='Đang tải…')`)
    await capture(name+'-'+width)
    if(after&&name==='trial'){await evaluate(`document.querySelector('.demo-chart-row').scrollIntoView({block:'start'})`);await screenshot('trial-status-'+width)}
   }
  }
  const qaEvidence={}
  if(after){
   const stable=async()=>waitFor(`!document.querySelector('.loading-state')`)
   const noCharts=async()=>assert.equal(await evaluate(`!!document.querySelector('.demo-bottom-row,.demo-map,.demo-chart-row,.demo-kpis')`),false)
   await go('/dashboard','Chưa có dữ liệu nghiệp vụ');await noCharts();assert.equal(await evaluate(`document.querySelectorAll('.dashboard-empty').length`),1);assert.ok(await evaluate(`document.querySelector('.demo-scope')&&document.querySelector('.dashboard-empty a').textContent==='Xem dữ liệu thử'`))
   await click('Xem dữ liệu thử');await waitFor(`document.querySelector('.demo-chart-row')&&!document.querySelector('.loading-state')`)
   assert.ok(await evaluate(`document.querySelector('main').innerText.includes('Tình trạng kiểm tra của các đợt')`));assert.ok(await evaluate(`[...document.querySelectorAll('.demo-histogram b')].every(e=>e.textContent.endsWith(' đợt'))`));assert.equal(await evaluate(`!!document.querySelector('.demo-issue-bars')`),false)
   const trial=await getData('/api/batch-dashboard?data_scope=TEST'),tracked=trial.items.filter(i=>i.workflow?.enabled),open=tracked.reduce((n,i)=>n+i.workflow.unprocessed_count,0),uncertain=tracked.reduce((n,i)=>n+(i.workflow.uncertain_count??0),0),ignored=tracked.reduce((n,i)=>n+i.workflow.ignored_count,0)
   qaEvidence.issueSummary={open,uncertain,ignored}
   assert.equal(await evaluate(`document.querySelector('[data-open-problems]').innerText`),`${open.toLocaleString('vi-VN')} vấn đề còn mở, trong đó ${uncertain.toLocaleString('vi-VN')} chưa thể đối soát.`)
   assert.ok(await evaluate(`document.querySelector('[data-accepted-exceptions]').innerText.includes(${JSON.stringify(ignored.toLocaleString('vi-VN')+' ngoại lệ được chấp nhận')})`))
   assert.equal(await evaluate(`document.querySelector('main').innerText.includes('Tổng lấy nguyên từ API')`),false)
   checks.push('Business empty keeps filters and one empty state/action; TEST displays real API totals, counts in batches, open/uncertain subset and separate accepted exceptions')
   await go('/dashboard?data_scope=TEST&period=__reform_no_matching_period__','Không có đợt khớp bộ lọc');await noCharts();await click('Xóa bộ lọc');await waitFor(`location.hash==='#/dashboard?data_scope=TEST'&&document.querySelector('.demo-tiles')&&!document.querySelector('.loading-state')`)
   await evaluate('history.back()');await waitFor(`document.querySelector('.dashboard-empty')?.innerText.includes('Không có đợt khớp bộ lọc')`);await send('Page.reload');await waitFor(`document.querySelector('.dashboard-empty')?.innerText.includes('Không có đợt khớp bộ lọc')&&!document.querySelector('.loading-state')`);await noCharts()
   checks.push('Unmatched filter is distinct from no business data; reset keeps TEST scope; native Back/reload preserves filter and empty state')
   await go('/datasets/58/batches/39?tab=results','Không có vi phạm quy tắc');await stable()
   const r84=await getData('/api/datasets/58/runs/84');assert.deepEqual([r84.total_rows,r84.error_row_count,r84.violation_count],[3,0,0]);assert.ok(await evaluate(`document.querySelector('.batch-result-summary').innerText.includes('Lần kiểm tra #84')`));assert.ok(await evaluate(`document.querySelector('.batch-result-summary').innerText.includes(${JSON.stringify('Phiên bản v'+r84.version_number)})`))
   assert.ok(await evaluate(`!!(document.querySelector('.batch-result-summary').compareDocumentPosition(document.querySelector('.violation-list'))&Node.DOCUMENT_POSITION_FOLLOWING)`))
   assert.equal(await evaluate(`document.querySelector('.violation-filters').open`),false);assert.ok(await evaluate(`document.querySelector('.violation-list').dataset.clean==='true'`));assert.ok(await evaluate(`document.querySelector('#batch-tab-acceptance').innerText==='Chốt đợt'&&[...document.querySelectorAll('button')].some(b=>b.textContent==='Xem điều kiện chốt đợt')`))
   await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:out},null);await setValue('select[aria-label="Tải báo cáo đầy đủ"]','xlsx');await waitFor(`document.querySelector('main').innerText.includes('Đã tải báo cáo đầy đủ')`);for(let n=0;n<100&&!fs.readdirSync(out).some(f=>f.endsWith('.xlsx'));n++)await pause(100);assert.ok(fs.readdirSync(out).some(f=>f.endsWith('.xlsx')))
   checks.push('Batch39/run84 clean=3/0/0; run/version/count summary precedes list, clean label and collapsed filters; real Excel download and consistent Chốt đợt labels')
   await go(`/datasets/${b45.dataset_id}/batches/45?tab=results`,'Các lỗi cần kiểm tra lại');await stable()
   const r95=await getData(`/api/datasets/${b45.dataset_id}/runs/95`);qaEvidence.run84=[r84.total_rows,r84.error_row_count,r84.violation_count];qaEvidence.run95=[r95.total_rows,r95.error_row_count,r95.violation_count];qaEvidence.version84=r84.version_number;assert.ok(r95.violation_count>0);assert.ok(await evaluate(`document.querySelector('.batch-result-summary').innerText.includes('Lần kiểm tra #95')`));assert.equal(await evaluate(`document.querySelector('.violation-filters').open`),true)
   const beforeFilter=await evaluate(`document.querySelector('.batch-result-summary').innerText`);await field('Tìm nội dung lỗi','__nothing_matches_this_violation__');await waitFor(`document.querySelector('.violation-list')?.innerText.includes('Không tìm thấy lỗi phù hợp')&&!document.querySelector('.loading-state')`);assert.equal(await evaluate(`document.querySelector('.violation-list').innerText.includes('Không có vi phạm quy tắc')`),false);assert.equal(await evaluate(`document.querySelector('.batch-result-summary').innerText`),beforeFilter);await capture('errors-filter-no-matches-768');await click('Đặt lại');await stable();await waitFor(`document.querySelector('.violation-list tbody tr')`)
   checks.push(`Batch45/run95 errors=${r95.total_rows}/${r95.error_row_count}/${r95.violation_count}; filters open; zero filtered matches never labeled clean; reset restores errors and summary unchanged`)
   // Direct result URLs use the same component and preserve summaries.
   await go('/datasets/58/runs/84','Không có vi phạm quy tắc');await stable();assert.equal(await evaluate(`document.querySelector('.violation-filters').open`),false)
   await go(`/datasets/${b45.dataset_id}/runs/95`,'Các lỗi cần kiểm tra lại');await stable();assert.equal(await evaluate(`document.querySelector('.violation-list').dataset.clean`),'false')
   // Find an existing unchecked batch without creating or changing data.
   const unchecked=data.items.find(i=>i.current_version&&!i.run);if(unchecked){qaEvidence.uncheckedBatch=unchecked.batch_id;await go(`/datasets/${unchecked.dataset_id}/batches/${unchecked.batch_id}?tab=results`,'Chưa có lần kiểm tra cho bản hiện hành');await stable();assert.equal(await evaluate(`!!document.querySelector('.violation-list')`),false);await capture('unchecked-768');checks.push('Existing unchecked current version explicitly has no check; not labeled clean')}
   let loads=0;socket.addEventListener('message',e=>{if(JSON.parse(String(e.data)).method==='Page.loadEventFired')loads++})
   await go('/datasets/58/batches/39?tab=acceptance','Chốt đợt');await go('/datasets/58/batches/39?tab=results','Không có vi phạm quy tắc');await evaluate('history.back()');await waitFor(`location.hash.includes('tab=acceptance')&&document.querySelector('#batch-tab-acceptance')?.getAttribute('aria-selected')==='true'`)
   const oldLoads=loads;await send('Page.reload');for(let n=0;n<150&&loads===oldLoads;n++)await pause(50);assert.ok(loads>oldLoads);await waitFor(`document.querySelector('#batch-tab-acceptance')?.getAttribute('aria-selected')==='true'&&!document.querySelector('.loading-state')`)
   checks.push('Legacy acceptance URL ID is preserved; tab/results navigation, native Back/reload keep batch39 and selected tab; direct run84/run95 URLs use same clean/error distinction')

  }
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[])
  fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify({checks,layouts,consoleErrors:errors,writes,phase,batch45Dataset:b45.dataset_id,qaEvidence},null,2));console.log(JSON.stringify({passed:checks.length,screenshots:layouts.length}))
 }
 if(phase==='before'){
  const reference='file:///'+path.resolve('..','.runtime','demo-reference.html').replaceAll('\\','/')
  await send('Page.navigate',{url:reference});await pause(2000)
  await waitFor(`document.body.innerText.includes('Dashboard chất lượng dữ liệu vận hành')`)
  const layout=await send('Page.getLayoutMetrics');const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:1366,height:Math.min(layout.cssContentSize.height,2200),scale:1}})
  fs.writeFileSync(path.join(out,'demo-reference.png'),Buffer.from(shot.data,'base64'))
  fs.writeFileSync(path.join(out,'demo-dom.txt'),await evaluate('document.body.innerText'))
  await send('Page.navigate',{url:origin+'/#/dashboard'});await waitFor(`document.querySelector('.work-metrics')&&!document.querySelector('.loading-state')`);await screenshot('product-before-dashboard')
  await go('/datasets/58/batches/39','Nghiệm thu');await screenshot('product-before-batch')
  console.log('Demo reference and current UI captured.')
 }
 if(phase==='preview'){
  await send('Page.navigate',{url:origin+'/#/dashboard'});await waitFor(`document.querySelector('.demo-tiles')&&!document.querySelector('.loading-state')`);await pause(300)
  const metrics=await send('Page.getLayoutMetrics');const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:1366,height:Math.min(metrics.cssContentSize.height,2400),scale:1}});fs.writeFileSync(path.join(out,'dashboard-preview.png'),Buffer.from(shot.data,'base64'));console.log('Product preview captured.')
 }
 if(phase==='after'){
  let loads=0,acceptDialog=true;const dialogs=[]
  socket.addEventListener('message',async event=>{const m=JSON.parse(String(event.data));if(m.method==='Page.loadEventFired')loads++;if(m.method==='Page.javascriptDialogOpening'){dialogs.push(m.params.message);await send('Page.handleJavaScriptDialog',{accept:acceptDialog})}})
  async function reload(){const previous=loads;await send('Page.reload');for(let i=0;i<250&&loads===previous;i++)await pause(50);assert.ok(loads>previous)}
  const get=async url=>evaluate(`fetch(${JSON.stringify(url)}).then(r=>{if(!r.ok)throw Error('GET '+r.status);return r.json()})`)
  const ready=async selector=>waitFor(`${JSON.stringify(selector)}&&document.querySelector(${JSON.stringify(selector)})&&!document.querySelector('.loading-state')`)
  const viewport=async width=>{await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});await pause(120)}
  async function fullScreenshot(label){await pause(150);const layout=await send('Page.getLayoutMetrics'),size=await evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth})');assert.ok(size.scroll<=size.width+1,label+': page overflow');layouts.push({label,...size});const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:size.width,height:Math.min(layout.cssContentSize.height,2400),scale:1}});fs.writeFileSync(path.join(out,label+'.png'),Buffer.from(shot.data,'base64'))}
  async function key(value,virtual){for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:value,windowsVirtualKeyCode:virtual});await pause(100)}
  await send('Page.navigate',{url:origin+'/#/dashboard'});await ready('.demo-tiles');await waitFor(`[...document.querySelectorAll('.demo-source-card strong')].every(e=>e.textContent!=='—')`)
  const data=await get('/api/batch-dashboard'),dataset58=await get('/api/datasets/58')
  const kpis=await evaluate(`[...document.querySelectorAll('.demo-kpi>strong')].map(e=>e.textContent)`)
  assert.equal(kpis[0],Number(data.violation_rate).toLocaleString('vi-VN',{maximumFractionDigits:2})+'%');assert.equal(kpis[1],String(data.total_violations_count))
  assert.equal(kpis[2],String(data.items.filter(i=>i.workflow?.enabled).reduce((n,i)=>n+i.workflow.unprocessed_count,0)))
  assert.equal(await evaluate(`document.querySelectorAll('.demo-tile').length`),data.items.length)
  const tokens=await evaluate(`(()=>{const sidebar=getComputedStyle(document.querySelector('.sidebar')),main=getComputedStyle(document.querySelector('.main-content'));return {sidebar:sidebar.width,bg:sidebar.backgroundColor,padding:main.paddingLeft,font:getComputedStyle(document.body).fontFamily,title:getComputedStyle(document.querySelector('main h1')).fontSize,page:getComputedStyle(document.documentElement).getPropertyValue('--bg-app').trim(),primary:getComputedStyle(document.documentElement).getPropertyValue('--primary').trim()}})()`)
  assert.equal(tokens.sidebar,'232px');assert.equal(tokens.bg,'rgb(15, 39, 71)');assert.equal(tokens.padding,'28px');assert.equal(tokens.title,'22px');assert.ok(tokens.font.includes('Inter'));assert.equal(tokens.page.toUpperCase(),'#F4F6F9');assert.equal(tokens.primary.toUpperCase(),'#1D4ED8')
  const sum=await evaluate(`[...document.querySelectorAll('.demo-chart-answer tbody td')].reduce((n,e)=>n+Number(e.textContent),0)`);assert.equal(sum,data.items.length)
  await fullScreenshot('dashboard-1366')
  checks.push('Demo fidelity: 232px navy #0F2747 sidebar, #F4F6F9 background, blue #1D4ED8, bundled Inter, 22px title/28px gutter; KPI and heatmap counts match aggregate API with no demo numbers')
  await field('Loại dữ liệu','58');await ready('.demo-tiles');await field('Kỳ dữ liệu','11/2026');await ready('.demo-tiles');await field('Nguồn dữ liệu',dataset58.source||'__none__');await ready('.demo-tiles')
  assert.equal(await evaluate(`document.querySelectorAll('.demo-tile').length`),1);await waitFor(`document.querySelector('.demo-kpi>strong')?.textContent==='0%'`)
  const scopeHash=await evaluate('location.hash');await reload();await ready('.demo-tiles');assert.equal(await evaluate('location.hash'),scopeHash)
  await evaluate(`document.querySelector('.demo-tile').click()`);await ready('.batch-tabs');assert.ok(await evaluate(`document.querySelector('.batch-current').innerText.includes('Đã hoàn tất')`))
  assert.equal(await evaluate(`new URLSearchParams(location.hash.split('?')[1]).get('from')`),scopeHash)
  await evaluate('history.back()');await ready('.demo-tiles');assert.equal(await evaluate('location.hash'),scopeHash)
  checks.push('Dataset/source/period scope is real, survives reload/Back; tile opens exact batch39 and preserves return scope')
  const pages=[['/datasets','Danh mục & Từ điển dữ liệu','.catalog-content'],['/rules?dataset_id=58&batch_id=39','Quy tắc kiểm tra','.screen-rules'],['/submit','Nộp & Kiểm tra','.screen-submit table'],['/issues?dataset_id=57&batch_id=36','Quản lý lỗi','#batch-workflow'],['/compare?dataset_id=58&batch_id=39&a=83&b=84','Đối soát phiên bản','.comparison-picks'],['/reporting?dataset_id=58&batch_id=39&run_id=83','Báo cáo chất lượng dữ liệu','.screen-reports'],['/accounts','Quản trị','main table']]
  for(const [pathName,title,selector] of pages){await go(pathName,title);await ready(selector);for(const width of [1366,1024,768]){await viewport(width);await screenshot(pathName.split('?')[0].slice(1)+'-'+width)}await viewport(1366)}
  checks.push('Distinct Catalog, Rules, Submit, Issues, Compare, Reports and Admin screens render at 1366/1024/768 without page overflow, sharing reference typography/cards/tables')
  await go('/datasets?view=dictionary&dataset_id=58','Từ điển dữ liệu');await ready('.dictionary-content table');await field('Phiên bản xem suy luận','87');await ready('.dictionary-content table');await reload();await ready('.dictionary-content table')
  assert.equal(await evaluate(`[...document.querySelectorAll('label')].find(l=>l.textContent.includes('Phiên bản xem suy luận')).querySelector('select').value`),'87');await screenshot('dictionary-1366')
  await go('/datasets','Danh mục & Từ điển dữ liệu');await ready('.catalog-content');const search=await evaluate(`document.querySelector('.catalog-content input[type=search]').outerHTML`)
  await setValue('.catalog-content input[type=search]','QA UAT');await waitFor(`location.hash.includes('catalog_q=')&&!document.querySelector('.loading-state')`);await reload();await ready('.catalog-content');assert.equal(await evaluate(`document.querySelector('.catalog-content input[type=search]').value`),'QA UAT')
  await go('/rules?dataset_id=58&batch_id=39','Quy tắc kiểm tra');await ready('.screen-rules table');const rules=await get('/api/datasets/58/batches/39/rules?page=1&page_size=100');await field('Tìm quy tắc',rules.items[0].name);await waitFor(`location.hash.includes('rule_q=')&&!document.querySelector('.loading-state')`);await reload();await ready('.screen-rules table');assert.equal(await evaluate(`document.querySelector('input[type=search]').value`),rules.items[0].name)
  assert.ok(await evaluate(`[...document.querySelectorAll('.screen-rules button')].filter(b=>b.textContent.includes('Thêm quy tắc')).every(b=>b.disabled)`))
  checks.push('Catalog search, dictionary version and rule search persist in URL/reload; completed batch39 rule writes stay locked')
  await go('/submit?dataset_id=58','Nộp & Kiểm tra');await ready('.screen-submit table');assert.equal(await evaluate(`document.querySelectorAll('[data-batch-row="39"]').length`),1)
  await click('Tiếp nhận đợt mới');await ready('dialog[open]');await field('Nguồn trong danh mục',dataset58.source||'__none__','document.querySelector("dialog[open]")');await field('Loại dữ liệu có sẵn','58','document.querySelector("dialog[open]")');await field('Kỳ tiếp nhận','12/2026','document.querySelector("dialog[open]")');await screenshot('create-batch-one-step')
  acceptDialog=false;await evaluate(`document.querySelector('dialog[open] button[aria-label="Đóng"]').click()`);await pause(100);assert.equal(await evaluate(`document.querySelector('dialog[open] input[placeholder="Ví dụ: 11/2026"]').value`),'12/2026')
  acceptDialog=true;await evaluate(`document.querySelector('dialog[open] button[aria-label="Đóng"]').click()`);await waitFor(`!document.querySelector('dialog[open]')`)
  await evaluate(`document.querySelector('[data-batch-row="39"] td:last-child a').click()`);await ready('.batch-tabs');assert.ok(await evaluate(`[...document.querySelectorAll('#batch-tab-panel button')].filter(b=>b.textContent.includes('Tải bản')||b.textContent.startsWith('Kiểm tra v')).every(b=>b.disabled)`))
  checks.push('Submit opens batch list directly; one-step source/catalog/period creation form keeps draft on Cancel and sends no write; upload/recheck remains locked on completed batch39')
  await go('/issues?dataset_id=57&batch_id=36','Quản lý lỗi');await ready('#batch-workflow');assert.ok(await evaluate(`document.querySelector('#batch-workflow').innerText.includes('Có bản ghi thiếu khóa')`));await field('Trạng thái issue','OPEN');await ready('#batch-workflow');await reload();await ready('#batch-workflow');assert.equal(await evaluate(`document.querySelector('#batch-workflow select').value`),'OPEN')
  await go('/compare?dataset_id=57&a=73&b=74','Đối soát phiên bản');await ready('.comparison-picks');assert.ok(await evaluate(`document.querySelector('main').innerText.includes('Không áp dụng')`))
  await go('/compare?dataset_id=58&batch_id=39&a=83&b=84','Đối soát phiên bản');await ready('.comparison-picks');const comparison=await get('/api/datasets/58/run-comparison?a_run_id=83&b_run_id=84');assert.equal(comparison.comparable,true)
  await go('/reporting?dataset_id=58&batch_id=39&run_id=83','Báo cáo chất lượng dữ liệu');await ready('.screen-reports');await field('Lần kiểm tra cần xuất','83');await reload();await ready('.screen-reports');assert.ok(await evaluate(`document.querySelector('.screen-reports').innerText.includes('3 bản ghi · 2 dòng lỗi · 3 lượt vi phạm')`))
  checks.push('Issue backlog/unknown and filters preserved; different-condition compare keeps Not applicable; same-condition 83→84 uses API delta; report selects historical run83 snapshot via URL')
  for(const url of ['/work/intake?dataset_id=58','/work/quality?dataset_id=58','/work/setup?dataset_id=58&batch_id=39','/work/resolution?dataset_id=58&batch_id=39','/work/acceptance?dataset_id=58&batch_id=39','/work/reports?dataset_id=58&batch_id=39']){await go(url,url.includes('intake')||url.includes('quality')?'Nộp & Kiểm tra':url.includes('setup')?'Quy tắc kiểm tra':url.includes('reports')?'Báo cáo chất lượng dữ liệu':'Quản lý lỗi');await waitFor(`document.querySelector('main h1')&&!document.querySelector('.loading-state')`)}
  for(const suffix of ['?rules=1','?issues=1']){await go('/datasets/58/batches/39'+suffix,'Khách hàng');await ready('.batch-tabs');assert.equal(await evaluate(`document.querySelector('.batch-tabs [aria-selected=true]').id`),suffix.includes('rules')?'batch-tab-rules':'batch-tab-issues')}
  const r83=await get('/api/datasets/58/runs/83'),r84=await get('/api/datasets/58/runs/84');assert.deepEqual([r83.total_rows,r83.error_row_count,r83.violation_count],[3,2,3]);assert.deepEqual([r84.total_rows,r84.error_row_count,r84.violation_count],[3,0,0]);assert.equal((await get('/api/datasets/58/batches/39')).business_state,'COMPLETED')
  checks.push('All legacy work routes and old batch deep links remain usable; QA39 completed, run83=3/2/3 and run84=3/0/0 unchanged')
  await go('/dashboard','Dashboard chất lượng dữ liệu vận hành');await ready('.demo-tiles');await evaluate(`document.querySelector('.theme-trigger').click()`);await waitFor(`document.querySelector('.theme-popover')`);await key('End',35);await key('Enter',13);await waitFor(`!document.querySelector('.theme-popover')&&document.documentElement.getAttribute('data-theme-preference')==='soft'`)
  assert.equal(await evaluate(`document.activeElement===document.querySelector('.theme-trigger')`),true);await reload();await ready('.demo-tiles');assert.equal(await evaluate(`localStorage.getItem('dataguard-theme')`),'soft')
  await evaluate(`document.querySelector('.theme-trigger').click()`);await waitFor(`document.querySelector('.theme-popover')`);await key('Escape',27);assert.equal(await evaluate(`document.querySelector('.theme-trigger').getAttribute('aria-expanded')`),'false')
  await evaluate(`document.querySelector('.theme-trigger').click()`);await waitFor(`document.querySelector('.theme-popover')`);await evaluate(`[...document.querySelectorAll('.theme-popover button')].find(b=>b.textContent.includes('sáng rõ')).click()`);await waitFor(`!document.querySelector('.theme-popover')`)
  for(const width of [1366,1024,768]){await viewport(width);await fullScreenshot('dashboard-final-'+width);await evaluate(`document.querySelector('.theme-trigger').click()`);await waitFor(`document.querySelector('.theme-popover')`);await screenshot('theme-popover-'+width);await key('Escape',27)}
  await viewport(768);await evaluate(`document.querySelector('button[aria-label="Mở menu"]').click()`);await waitFor(`document.querySelector('.sidebar.is-open')`);await screenshot('navigation-768');await evaluate(`document.querySelector('button[aria-label="Đóng menu"]').click()`)
  checks.push('Theme popover retains preferences, keyboard End/Enter/Escape and focus; responsive menu and final Dashboard/graphs checked at 1366/1024/768')
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[])
  fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify({checks,layouts,consoleErrors:errors,writes,dialogs,tokens,qa:{run83:[3,2,3],run84:[3,0,0],batch39:'COMPLETED'},phase},null,2));console.log(JSON.stringify({passed:checks.length,screenshots:layouts.length,checks}))
 }

}catch(error){try{await screenshot('failure');fs.writeFileSync(path.join(out,'failure.txt'),String(error)+'\n'+await evaluate('document.body.innerText'))}catch{}throw error}
finally{for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('Browser closed'))}socket?.close();browser.kill();await Promise.race([once(browser,'exit').catch(()=>{}),pause(3000)]);try{const resolvedProfile=path.resolve(profile),tempRoot=path.resolve(os.tmpdir())+path.sep;assert.ok(resolvedProfile.startsWith(tempRoot)&&path.basename(resolvedProfile).startsWith('demo-ui-browser-'));fs.rmSync(resolvedProfile,{recursive:true,force:true})}catch{}}
