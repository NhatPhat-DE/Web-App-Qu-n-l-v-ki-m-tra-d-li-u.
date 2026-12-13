import {canOperateDataset,ownerScopeMessage} from './ownership'
import {useEffect,useRef,useState} from 'react'
import {Database,LayoutDashboard,Building2,Users,LogOut,Menu,X,Search,RefreshCw,ChevronRight,ChevronDown,Shield,Trash2,History} from 'lucide-react'
import {confirmAction} from './confirmationState'
import type {AuthUser} from '../api/auth'
import {createDataset,createBatch,getBatch} from '../api/datasets'
import {businessFetch} from '../api/business'
import {loadCatalog,request,getRun,getRules,allPages} from './api'
import type {CatalogEntry} from './api'
import {qualityOf,qualityLabels} from './workModel'
import {resultText,runLabel} from './presentation'
import {Button,Dialog,Field,Empty,LoadState,Notice,PageTitle,QualityBadge,date,number,useLoad,useFormGuard,confirmLeave} from './ui'
import {ThemeSwitcher} from './ThemeSwitcher'
import Overview from './OverviewDashboard'
import BatchComparePanel from './BatchComparePanel'
import Branches from './BranchesPage'
import QualityTrendChart from './QualityTrendChart'
import AuditLogPage from './AuditLogPage'
import UploadDialog from './UploadDialog'
import RunDialog from './RunDialog'
import RuleList from './RuleList'
import ViolationList from './Violations'
import Accounts from './Accounts'
import DatasetFields from './DatasetFields'

type Props={user:AuthUser;logoutBusy:boolean;logoutMessage:string;onLogout:()=>void;onCheckSession:()=>void}
type Sources={stores:{store_id:number;store_code:string;store_name:string;store_active:boolean;brand_active:boolean}[]}
const batchHref=(ds:number,b:number,tab='results')=>`#/datasets/${ds}/batches/${b}?tab=${tab}`
const roleDisplay:Record<string,string>={admin:'Admin',data_steward:'Data Steward',data_owner:'Data Owner',viewer:'Viewer',data_manager:'Data Manager'}
function statusTone(state:string){return state==='PASSED'?'success':state==='HAS_ERRORS'||state==='FAILED'?'danger':state==='STALE'?'warning':state==='RUNNING'?'primary':'neutral'}
function StatusPill({state,label}:{state:string;label:string}){const tone=statusTone(state);return <span className={`mvp-status-pill mvp-status-pill-${tone}`}><span className="mvp-status-dot" aria-hidden="true"/>{label}</span>}
async function write(url:string,body:unknown,method='POST'){return businessFetch(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)},async r=>{const data=await r.json();if(!r.ok)throw Error(data.error?.message??data.detail?.message??'Không lưu được dữ liệu.');return data})}

export default function MvpApp(props:Props){
 if(props.user.role==='data_manager'){
  const avatar=(props.user.username?.[0]??'U').toUpperCase()
  return <div className="workspace-app demo-shell mvp-shell mvp-topnav-layout"><div className="workspace-main"><header className="topbar mvp-top-header"><div className="mvp-header-left"><a className="mvp-brand" href="#/dashboard"><span className="mvp-brand-icon"><Database size={20}/></span><strong>Chất lượng dữ liệu</strong></a></div><div className="mvp-header-right"><ThemeSwitcher/><div className="mvp-header-user" aria-label="Thông tin người dùng"><span className="mvp-user-avatar" aria-hidden="true">{avatar}</span><div className="mvp-user-meta"><strong>{props.user.username}</strong><span className="mvp-role-tag">{roleDisplay[props.user.role]??props.user.role}</span></div></div><Button aria-label="Đăng xuất" disabled={props.logoutBusy} onClick={props.onLogout}><LogOut size={17}/><span className="mvp-logout-label">Đăng xuất</span></Button></div></header><main id="main" className="mvp-content form-stack"><Overview manage={false} create={()=>{}}/></main></div></div>
 }
 return <Workspace {...props}/>
}

function Workspace({user,onLogout,logoutBusy,logoutMessage}:Props){
 const [hash,setHash]=useState(location.hash),[menu,setMenu]=useState(false),[adminMenu,setAdminMenu]=useState(false),[creating,setCreating]=useState(false),[dsQuery,setDsQuery]=useState(''),[dsOwner,setDsOwner]=useState('')
 const adminRef=useRef<HTMLDivElement>(null)
 const catalog=useLoad(loadCatalog,[],true)
 useEffect(()=>{let current=location.hash;const change=async()=>{const target=location.hash;if(!await confirmLeave()){history.replaceState(null,'',current);return}current=target;setHash(current);setCreating(false);setMenu(false);setAdminMenu(false);window.scrollTo(0,0)};window.addEventListener('hashchange',change);return()=>window.removeEventListener('hashchange',change)},[])
 useEffect(()=>{
  const resize=()=>{setMenu(false);setAdminMenu(false)}
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){setMenu(false);setAdminMenu(false)}}
  const outside=(e:PointerEvent)=>{if(adminRef.current&&!adminRef.current.contains(e.target as Node))setAdminMenu(false)}
  window.addEventListener('resize',resize);window.addEventListener('keydown',key);document.addEventListener('pointerdown',outside,true)
  return()=>{window.removeEventListener('resize',resize);window.removeEventListener('keydown',key);document.removeEventListener('pointerdown',outside,true)}
 },[])
 const parts=hash.replace(/^#\/?/,'').split('?')[0].split('/'),datasets=catalog.data??[],ds=datasets.find(d=>d.id===Number(parts[1])),manage=user.role==='admin'||user.role==='data_steward'
 const explicitRun=parts[2]==='runs'?ds?.runs.find(r=>r.run_id===Number(parts[3])):undefined
 const batchId=parts[2]==='batches'?Number(parts[3]):explicitRun?.batch_id
 const settings=parts[0]==='settings'||parts[0]==='accounts',home=!parts[0]||parts[0]==='dashboard'||parts[0]==='home'
 const avatar=(user.username?.[0]??'U').toUpperCase()
 const ownerOptions=[...new Set(datasets.map(d=>d.owner_username).filter((v):v is string=>!!v))].sort((a,b)=>a.localeCompare(b,'vi'))
 const qNorm=dsQuery.trim().toLocaleLowerCase('vi')
 const filteredDatasets=datasets.filter(d=>(!qNorm||`${d.name} ${d.description??''}`.toLocaleLowerCase('vi').includes(qNorm))&&(!dsOwner||(dsOwner==='__none__'? !d.owner_username : d.owner_username===dsOwner)))
 const hasDsFilter=!!qNorm||!!dsOwner
 return <div className="workspace-app demo-shell mvp-shell mvp-topnav-layout">
  <div className="workspace-main">
   <header className="topbar mvp-top-header" aria-label="Thanh điều hướng trên cùng">
    <div className="mvp-header-left">
     <Button className="mobile-menu" tone="ghost" aria-label={menu?'Đóng menu':'Mở menu'} aria-expanded={menu} onClick={()=>setMenu(v=>!v)}>{menu?<X size={20}/>:<Menu size={20}/>}</Button>
     <a className="mvp-brand" href="#/dashboard"><span className="mvp-brand-icon"><Database size={20}/></span><strong>Chất lượng dữ liệu</strong></a>
     <div className={'mvp-header-nav-wrap '+(menu?'is-open':'')}>
      <nav className="mvp-top-nav" aria-label="Menu chính">
       <a className={'nav-item '+(home?'active':'')} href="#/dashboard" aria-current={home?'page':undefined}><LayoutDashboard size={18}/>Tổng quan</a>
       <a className={'nav-item '+(parts[0]==='datasets'?'active':'')} href="#/datasets" aria-current={parts[0]==='datasets'?'page':undefined}><Database size={18}/>Bộ dữ liệu</a>
      </nav>
      {manage&&<div ref={adminRef} className={'mvp-admin-group '+(adminMenu?'is-open':'')+(settings?' is-active':'')}>
       <button type="button" className={'nav-item mvp-admin-trigger '+(settings?'active':'')} aria-haspopup="true" aria-expanded={adminMenu} onClick={()=>setAdminMenu(v=>!v)}><Shield size={17}/><span>Quản trị</span><ChevronDown size={15}/></button>
       <nav className="mvp-admin-nav mvp-admin-dropdown" aria-label="Quản trị">
        <a className={'nav-item '+(settings&&parts[1]==='branches'?'active':'')} href="#/settings/branches" onClick={()=>setAdminMenu(false)}><Building2 size={17}/>Thương hiệu & Chi nhánh</a>
        {user.role==='admin'&&<a className={'nav-item '+(settings&&(parts[1]==='accounts'||parts[0]==='accounts')?'active':'')} href="#/settings/accounts" onClick={()=>setAdminMenu(false)}><Users size={17}/>Tài khoản</a>}
        <a className={'nav-item '+(settings&&parts[1]==='audit'?'active':'')} href="#/settings/audit" onClick={()=>setAdminMenu(false)}><History size={17}/>Nhật ký hoạt động</a>
       </nav>
      </div>}
     </div>
    </div>
    <div className="mvp-header-right">
     <ThemeSwitcher/>
     <div className="mvp-header-user" aria-label="Thông tin người dùng">
      <span className="mvp-user-avatar" aria-hidden="true">{avatar}</span>
      <div className="mvp-user-meta">
       <strong>{user.username}</strong>
       <span className="mvp-role-tag">{roleDisplay[user.role]??user.role}</span>
      </div>
     </div>
     <Button className="mvp-logout-btn" aria-label="Đăng xuất" title="Đăng xuất" disabled={logoutBusy} onClick={async()=>{if(await confirmLeave())onLogout()}}><LogOut size={17}/><span className="mvp-logout-label">Đăng xuất</span></Button>
    </div>
   </header>
   {menu&&<button className="sidebar-backdrop" aria-label="Đóng menu" onClick={()=>setMenu(false)}/>}
   <main id="main" className="mvp-content form-stack">
    {logoutMessage&&<Notice>{logoutMessage}</Notice>}
    <LoadState loading={catalog.loading&&!catalog.data} error={catalog.error} retry={catalog.reload}/>
    {ds&&user.role==='data_owner'&&!canOperateDataset(user.role,user.id,ds.owner_user_id)&&<Notice kind="warning">{ownerScopeMessage}</Notice>}
    <div key={parts[0]+':'+(parts[1]??'')+':'+(parts[2]??'')+':'+(parts[3]??'')} className="mvp-page-transition form-stack">
     {home?<Overview create={()=>setCreating(true)} manage={manage}/>:settings?parts[1]==='accounts'||parts[0]==='accounts'?user.role==='admin'?<Accounts user={user}/>:<Notice>Không có quyền quản lý tài khoản.</Notice>:parts[1]==='audit'?manage?<AuditLogPage/>:<Notice>Không có quyền xem nhật ký hoạt động.</Notice>:manage?<Branches/>:<Notice>Không có quyền quản lý chi nhánh.</Notice>:parts[0]==='datasets'?ds?batchId?<Batch key={ds.id+':'+batchId} dataset={ds} batchId={batchId} explicitRun={explicitRun?.run_id} role={user.role} userId={user.id} routeKey={hash} changed={catalog.reload}/>:<Dataset key={ds.id+':'+hash} dataset={ds} manage={manage} changed={catalog.reload}/>:parts[1]?(catalog.loading||!catalog.data)?null:<Empty title="Không tìm thấy bộ dữ liệu" text="Chọn lại trong danh sách bộ dữ liệu."/>:<><PageTitle title="Bộ dữ liệu" description="Chọn bộ dữ liệu, tạo đợt và nhận tệp CSV từ chi nhánh." action={manage&&<Button tone="primary" onClick={()=>setCreating(true)}>Tạo bộ dữ liệu</Button>}/>{!datasets.length?<Empty title="Chưa có bộ dữ liệu" text="Tạo bộ dữ liệu với tên và mô tả, sau đó tạo đợt cho chi nhánh."/>:<section className="panel"><div className="panel-heading"><h2>Danh mục bộ dữ liệu</h2><span className="mvp-filter-count">Hiển thị {number(filteredDatasets.length)} / {number(datasets.length)} bộ dữ liệu</span></div><div className="filter-bar mvp-catalog-filters"><Field label="Tìm bộ dữ liệu"><div className="search-input"><Search size={17}/><input type="search" value={dsQuery} onChange={e=>setDsQuery(e.target.value)} placeholder="Tìm theo tên hoặc mô tả…"/></div></Field><Field label="Người phụ trách"><select value={dsOwner} onChange={e=>setDsOwner(e.target.value)}><option value="">Tất cả người phụ trách</option><option value="__none__">Chưa phân công</option>{ownerOptions.map(o=><option key={o} value={o}>{o}</option>)}</select></Field>{hasDsFilter&&<Button tone="ghost" onClick={()=>{setDsQuery('');setDsOwner('')}}><RefreshCw size={15}/>Xóa bộ lọc</Button>}</div>{!filteredDatasets.length?<Empty title="Không tìm thấy bộ dữ liệu phù hợp" text="Hãy thử từ khóa khác hoặc xóa bộ lọc đang chọn." action={<Button onClick={()=>{setDsQuery('');setDsOwner('')}}>Xóa bộ lọc</Button>}/>:<div className="table-scroll"><table className="mvp-datasets"><thead><tr><th>Bộ dữ liệu</th><th>Mô tả</th><th>Người phụ trách</th><th>Số trường</th><th>Tình trạng các đợt</th><th>Phiên bản hiện hành</th></tr></thead><tbody>{filteredDatasets.map(d=>{const current=d.versions.filter(v=>v.is_current),summaries=d.batch_summaries??[],errBatches=summaries.filter(b=>qualityOf(b)==='HAS_ERRORS'||b.status==='FAILED').length,passedBatches=summaries.filter(b=>qualityOf(b)==='PASSED').length,totalB=summaries.length||d.batch_count||0;return <tr key={d.id}><td><a href={`#/datasets/${d.id}/batches`}>{d.name}</a></td><td><span className="mvp-line-clamp-2" title={d.description||undefined}>{d.description||'—'}</span></td><td>{d.owner_username??'Chưa phân công'}</td><td>{number(d.columns.length)}</td><td>{!totalB?<span className="helper-text">Chưa có đợt</span>:<div className="mvp-ds-health"><strong>{number(totalB)} đợt</strong>{errBatches>0?<StatusPill state="HAS_ERRORS" label={`${number(errBatches)} có lỗi`}/>:passedBatches===totalB?<StatusPill state="PASSED" label="Đạt chuẩn"/>:<StatusPill state="UNCHECKED" label="Chờ kiểm tra"/>}</div>}</td><td>{!current.length?<StatusPill state="UNCHECKED" label="Chưa có"/>:current.length===1?<span className="mvp-version-pill">v{current[0].version_number}</span>:<details className="mvp-version-list"><summary>{current.length} đợt có bản hiện hành</summary><ul>{current.map(v=><li key={v.id}>{d.batch_summaries?.find(b=>b.batch_id===v.batch_id)?.batch_name??`Đợt ${v.batch_id}`} · v{v.version_number}</li>)}</ul></details>}</td></tr>})}</tbody></table></div>}</section>}{datasets.some(d=>d.data_classification==='TEST')&&<p className="helper-text mvp-page-note">Dữ liệu thử (TEST) dùng để kiểm thử, không tính vào số liệu nghiệp vụ.</p>}</>:<Empty title="Chức năng này không thuộc bản CSV tối giản" text="Vào Bộ dữ liệu để tiếp tục nhận tệp và kiểm tra." action={<a className="button button-primary" href="#/datasets">Bộ dữ liệu</a>}/>}
    </div>
   </main>
  </div>
  {creating&&<Create kind="dataset" close={()=>setCreating(false)} saved={id=>{catalog.reload();location.hash=`#/datasets/${id}/batches`}}/>}
 </div>
}

function batchItemState(dataset:CatalogEntry,b:import('../api/datasets').DataBatchItem){
 const summary=dataset.batch_summaries?.find(s=>s.batch_id===b.id)
 const curVer=b.latest_version??dataset.versions.find(v=>v.batch_id===b.id&&v.is_current)
 const latestRun=b.latest_version?.latest_run??dataset.runs.filter(r=>r.batch_id===b.id).sort((x,y)=>y.run_id-x.run_id)[0]
 const state=summary?qualityOf(summary):!curVer?'NO_FILE':!latestRun?'UNCHECKED':latestRun.status==='running'?'RUNNING':latestRun.status==='failed'?'FAILED':latestRun.rules_changed?'STALE':(latestRun.error_row_count??0)>0?'HAS_ERRORS':'PASSED'
 const updated=latestRun?.started_at??curVer?.imported_at??b.updated_at
 const action=!curVer||state==='NO_FILE'?{label:'Nộp CSV',tab:'intake'}:state==='HAS_ERRORS'?{label:'Xem lỗi',tab:'results'}:!latestRun||state==='UNCHECKED'||state==='STALE'||state==='FAILED'?{label:'Kiểm tra',tab:'intake'}:{label:'Xem kết quả',tab:'results'}
 return {curVer,latestRun,state,updated,action}
}

function Dataset({dataset,manage,changed}:{dataset:CatalogEntry;manage:boolean;changed:()=>void}){
 const [creating,setCreating]=useState(false),[editing,setEditing]=useState(false),[deleting,setDeleting]=useState(false),[deleteError,setDeleteError]=useState(''),batches=useLoad(async signal=>{const items=await allPages<import('../api/datasets').DataBatchItem>(`/api/datasets/${dataset.id}/batches`,signal);return {items,total:items.length}},[dataset])
 const templateRules=useLoad(signal=>getRules(dataset.id,signal),[dataset])
 const dsTab=new URLSearchParams(location.hash.split('?')[1]).get('tab')??'batches'
 const fields=dsTab==='fields',rulesTab=dsTab==='rules'
 const batchTotal=batches.data?.total??dataset.batch_summaries?.length??dataset.batch_count??0
 const templateCount=templateRules.data?.filter(r=>r.is_active).length??0
 async function removeDataset(){
  if(deleting)return
  const ok=await confirmAction({title:`Xóa bộ dữ liệu “${dataset.name}”?`,message:'Bộ dữ liệu sẽ được ẩn khỏi danh mục và tổng quan (xóa mềm); dữ liệu kiểm toán vẫn được lưu trữ trên hệ thống.',confirmLabel:'Xóa bộ dữ liệu',cancelLabel:'Hủy'})
  if(!ok)return
  setDeleting(true);setDeleteError('')
  try{
   await businessFetch(`/api/datasets/${dataset.id}`,{method:'DELETE'},async r=>{if(!r.ok){const d=await r.json().catch(()=>null);throw Error(d?.error?.message??'Không xóa được bộ dữ liệu.')}})
   changed();location.hash='#/datasets'
  }catch(e){setDeleteError(e instanceof Error?e.message:'Không xóa được bộ dữ liệu.')}finally{setDeleting(false)}
 }
 return <>
  <nav className="mvp-breadcrumb" aria-label="Điều hướng phân cấp">
   <a href="#/datasets">Bộ dữ liệu</a>
   <ChevronRight size={14} aria-hidden="true"/>
   <strong aria-current="page">{dataset.name}</strong>
  </nav>
  <PageTitle title={dataset.name} description={dataset.description??'Các đợt dữ liệu của chi nhánh.'} action={manage&&!fields&&!rulesTab&&<Button tone="primary" onClick={()=>setCreating(true)}>Tạo đợt dữ liệu</Button>}/>
  {deleteError&&<Notice kind="error">{deleteError}</Notice>}
  <section className="panel mvp-context-summary" aria-label="Tóm tắt bộ dữ liệu"><div className="mvp-context-item"><small>Người phụ trách</small><p><strong>{dataset.owner_username??'Chưa phân công'}</strong></p></div><div className="mvp-context-item"><small>Số trường từ điển</small><p><strong>{number(dataset.columns.length)}</strong> trường</p></div><div className="mvp-context-item"><small>Quy tắc mẫu đang bật</small><p><strong>{number(templateCount)}</strong> quy tắc</p></div><div className="mvp-context-item"><small>Tổng số đợt tiếp nhận</small><p><strong>{number(batchTotal)}</strong> đợt</p></div>{manage&&<div className="mvp-context-action button-row"><Button onClick={()=>setEditing(true)}>Sửa bộ dữ liệu</Button><Button tone="ghost" disabled={deleting} onClick={()=>void removeDataset()}><Trash2 size={15}/>Xóa</Button></div>}</section>
  <nav className="batch-tabs" aria-label="Nội dung bộ dữ liệu"><a href={`#/datasets/${dataset.id}/batches`} aria-current={!fields&&!rulesTab?'page':undefined}>Các đợt dữ liệu</a><a href={`#/datasets/${dataset.id}/batches?tab=rules`} aria-current={rulesTab?'page':undefined}>Quy tắc mẫu{templateCount>0?` (${number(templateCount)})`:''}</a><a href={`#/datasets/${dataset.id}/batches?tab=fields`} aria-current={fields?'page':undefined}>Trường</a></nav>
  <LoadState loading={batches.loading} error={batches.error} retry={batches.reload}/>
  {!fields&&!rulesTab&&<QualityTrendChart datasetId={dataset.id}/>}
  {fields?<DatasetFields dataset={dataset} batches={batches.data?.items??[]} manage={manage} changed={changed}/>:rulesTab?<RuleList datasets={[dataset]} embedded minimal readOnly={!manage} hideActions={!manage} changed={()=>{templateRules.reload();changed()}}/>:batches.data&&<section className="panel">{!batches.data.items.length?<Empty title="Chưa có đợt dữ liệu" text="Tạo đợt bằng tên và chi nhánh; không cần khai báo lại bộ dữ liệu mỗi lần nhận file."/>:<div className="table-scroll"><table className="mvp-batches-table"><thead><tr><th>Đợt dữ liệu</th><th>Chi nhánh</th><th>Phiên bản hiện hành</th><th>Số bản ghi</th><th>Dòng vi phạm</th><th>Tình trạng</th><th>Cập nhật</th><th>Thao tác</th></tr></thead><tbody>{batches.data.items.map(b=>{const info=batchItemState(dataset,b);return <tr key={b.id}><td data-label="Đợt dữ liệu"><a href={batchHref(dataset.id,b.id,info.action.tab)}><strong>{b.name}</strong></a></td><td data-label="Chi nhánh">{b.supplier?.store_name??'Chưa xác định'}</td><td data-label="Phiên bản hiện hành">{info.curVer?`v${info.curVer.version_number}`:'Chưa có'}</td><td data-label="Số bản ghi">{info.curVer?number(info.curVer.row_count):'—'}</td><td data-label="Dòng vi phạm" className="mvp-error-count">{info.latestRun&&info.latestRun.status==='completed'&&info.latestRun.error_row_count!=null?number(info.latestRun.error_row_count):'—'}</td><td data-label="Tình trạng"><StatusPill state={info.state} label={qualityLabels[info.state]??'Chưa kiểm tra'}/></td><td data-label="Cập nhật"><time dateTime={info.updated}>{date(info.updated)}</time></td><td data-label="Thao tác" className="mvp-batch-action-cell"><a className="button button-secondary" href={batchHref(dataset.id,b.id,info.action.tab)}>{info.action.label}</a></td></tr>})}</tbody></table></div>}</section>}
  {creating&&<Create kind="batch" datasetId={dataset.id} close={()=>setCreating(false)} saved={id=>{changed();location.hash=batchHref(dataset.id,id,'intake')}}/>}{editing&&<Create kind="dataset" initial={dataset} close={()=>setEditing(false)} saved={changed}/>}
 </>
}

function Create({kind,datasetId,close,saved,initial}:{initial?:CatalogEntry;kind:'dataset'|'batch'|'branch';datasetId?:number;close:()=>void;saved:(id:number)=>void}){
 const [name,setName]=useState(initial?.name??''),[description,setDescription]=useState(initial?.description??''),[owner,setOwner]=useState(String(initial?.owner_user_id??'')),[code,setCode]=useState(''),[store,setStore]=useState(''),[copyTemplates,setCopyTemplates]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),lock=useRef(false)
 const sources=useLoad(signal=>kind==='batch'?request<Sources>('/api/suppliers',signal):Promise.resolve(null),[kind])
 const templateRules=useLoad(signal=>kind==='batch'&&datasetId?getRules(datasetId,signal):Promise.resolve([]),[kind,datasetId])
 const templateCount=templateRules.data?.length??0
 const guard=useFormGuard(name!==(initial?.name??'')||description!==(initial?.description??'')||owner!==String(initial?.owner_user_id??'')||!!code||!!store,busy,close)
 async function save(e:React.FormEvent){e.preventDefault();if(lock.current)return;lock.current=true;setBusy(true);setError('');try{const r=kind==='dataset'?(initial?await write(`/api/datasets/${initial.id}`,{name:name.trim(),description:description.trim()||null,owner_user_id:owner?Number(owner):null},'PATCH'):await createDataset({name:name.trim(),description:description.trim()||undefined,owner_user_id:owner?Number(owner):null})):kind==='batch'?await createBatch(datasetId!,{name:name.trim(),store_id:Number(store),copy_template_rules:templateCount>0&&copyTemplates}):await write('/api/branches',{code,name});guard.markSaved();close();saved(r.id)}catch(e){setError(e instanceof Error?e.message:'Chưa lưu được.')}finally{lock.current=false;setBusy(false)}}
 return <Dialog title={kind==='dataset'?(initial?'Sửa bộ dữ liệu':'Tạo bộ dữ liệu'):kind==='batch'?'Tạo đợt dữ liệu':'Thêm chi nhánh'} onClose={guard.close} busy={busy}><form className="form-stack" onSubmit={save}>{error&&<Notice kind="error">{error}</Notice>}<fieldset className="form-stack" disabled={busy}><Field label={kind==='dataset'?'Tên bộ dữ liệu':kind==='batch'?'Tên đợt dữ liệu':'Tên chi nhánh'} required><input required maxLength={200} value={name} onChange={e=>setName(e.target.value)}/></Field>{kind==='dataset'&&<><Field label="Mô tả ngắn"><textarea maxLength={2000} value={description} onChange={e=>setDescription(e.target.value)}/></Field><OwnerSelect value={owner} change={setOwner}/></>}{kind==='branch'&&<Field label="Mã chi nhánh" required><input required maxLength={50} value={code} onChange={e=>setCode(e.target.value)}/></Field>}{kind==='batch'&&<><LoadState loading={sources.loading} error={sources.error} retry={sources.reload}/><Field label="Chi nhánh" required><select required value={store} onChange={e=>setStore(e.target.value)}><option value="">Chọn chi nhánh</option>{sources.data?.stores.filter(s=>s.store_active&&s.brand_active).map(s=><option key={s.store_id} value={s.store_id}>{s.store_code} · {s.store_name}</option>)}</select></Field><label className="mvp-copy-template-box"><input type="checkbox" disabled={!templateCount} checked={templateCount>0&&copyTemplates} onChange={e=>setCopyTemplates(e.target.checked)}/><div><strong>Sao chép quy tắc mẫu sang đợt mới{templateCount>0?` (${number(templateCount)} quy tắc)`:''}</strong><small>{templateCount>0?'Giúp đợt mới có sẵn bộ quy tắc chuẩn; bạn vẫn có thể chỉnh riêng trong đợt mà không ảnh hưởng quy tắc mẫu.':'Bộ dữ liệu chưa có quy tắc mẫu. Bạn có thể tạo quy tắc mẫu ở tab “Quy tắc mẫu” để tái sử dụng cho các đợt sau.'}</small></div></label><p className="helper-text">Tên đợt đủ diễn đạt lần tiếp nhận; không bắt buộc nhập kỳ.</p></>}<div className="dialog-footer"><Button onClick={guard.close}>Hủy</Button><Button tone="primary" type="submit" disabled={busy||!name.trim()||(kind==='batch'&&!store)}>Lưu {kind==='dataset'?'bộ dữ liệu':kind==='batch'?'đợt dữ liệu':'chi nhánh'}</Button></div></fieldset></form></Dialog>
}

function Batch({dataset,batchId,explicitRun,role,userId,routeKey,changed}:{dataset:CatalogEntry;batchId:number;explicitRun?:number;role:string;userId:number;routeKey:string;changed:()=>void}){
 const batch=useLoad(signal=>getBatch(dataset.id,batchId,signal),[dataset.id,batchId,dataset],true),rules=useLoad(signal=>getRules(dataset.id,signal,batchId),[dataset,batchId]),[upload,setUpload]=useState(false),[runVersion,setRunVersion]=useState(0),uploaded=useRef(false),compareSelection=useRef('')
 useEffect(()=>{setUpload(false);setRunVersion(0)},[routeKey])
 const b=batch.data,current=b?.versions.find(v=>v.is_current),latest=current?.latest_run,query=new URLSearchParams(location.hash.split('?')[1]),tab=explicitRun?'results':query.get('tab')??(!current?'intake':!rules.data?.some(r=>r.is_active)?'rules':'results')
 if(tab==='compare'&&(query.has('a')||query.has('b')))compareSelection.current=['a','b'].filter(k=>query.has(k)).map(k=>k+'='+encodeURIComponent(query.get(k)!)).join('&')
 const runId=explicitRun||Number(query.get('run_id'))||latest?.run_id,detail=useLoad(signal=>runId?getRun(dataset.id,runId,signal):Promise.resolve(null),[dataset.id,runId])
 const active=rules.data?.filter(r=>r.is_active).length??0,manage=role==='admin'||role==='data_steward',canOperate=canOperateDataset(role,userId,dataset.owner_user_id),showOperate=manage||role==='data_owner'
 function refresh(){batch.reload();rules.reload();changed()}
 const setTab=(t:string,run?:number,handlingStatus?:string)=>{location.hash=batchHref(dataset.id,batchId,t)+(t==='compare'&&compareSelection.current?'&'+compareSelection.current:'')+(run?'&run_id='+run:'')+(handlingStatus?'&handling_status='+encodeURIComponent(handlingStatus):'')}
 const batchState=!current?'NO_FILE':!latest?'UNCHECKED':latest.status==='running'?'RUNNING':latest.status==='failed'?'FAILED':latest.rules_changed?'STALE':(latest.error_row_count??0)>0?'HAS_ERRORS':'PASSED'
 const batchRuns=dataset.runs.filter(r=>r.batch_id===batchId)
 const completedRunCount=batchRuns.filter(r=>r.status==='completed').length
 const initialHandlingFilter=query.get('handling_status')??''
 const primaryAction=!current
  ?{label:'Nộp CSV',disabled:!canOperate,click:()=>setUpload(true)}
  :!active
  ?{label:manage?'Thiết lập quy tắc':'Xem quy tắc',disabled:false,click:()=>setTab('rules')}
  :!latest||latest.status==='failed'||latest.rules_changed
  ?{label:'Chạy kiểm tra',disabled:!canOperate,click:()=>setRunVersion(current.id)}
  :batchState==='HAS_ERRORS'
  ?(tab==='results'?{label:'Nộp bản sửa',disabled:!canOperate,click:()=>setUpload(true)}:{label:'Xem lỗi',disabled:false,click:()=>setTab('results',latest.run_id)})
  :batchState==='PASSED'&&completedRunCount>=2
  ?(tab==='compare'?{label:'Xem kết quả hiện hành',disabled:false,click:()=>setTab('results',latest.run_id)}:{label:'So sánh phiên bản',disabled:false,click:()=>setTab('compare')})
  :{label:'Nộp phiên bản mới',disabled:!canOperate,click:()=>setUpload(true)}
 const showSecondaryUpload=showOperate&&batchState==='PASSED'&&completedRunCount>=2&&tab==='compare'
 return <>
  <nav className="mvp-breadcrumb" aria-label="Điều hướng phân cấp">
   <a href="#/datasets">Bộ dữ liệu</a>
   <ChevronRight size={14} aria-hidden="true"/>
   <a href={`#/datasets/${dataset.id}/batches`}>{dataset.name}</a>
   <ChevronRight size={14} aria-hidden="true"/>
   <strong aria-current="page">{b?.name??`Đợt #${batchId}`}</strong>
  </nav>
  <LoadState loading={batch.loading} error={batch.error} retry={batch.reload}/>
  {b&&<>
   <section className="panel mvp-batch-strip" aria-label="Tóm tắt ngữ cảnh đợt dữ liệu">
    <div className="mvp-strip-top">
     <div className="mvp-strip-heading">
      <h1>{b.name}</h1>
      <span className="mvp-version-pill">{current?`v${current.version_number} · ${current.original_filename}`:'Chưa có tệp CSV'}</span>
      <StatusPill state={batchState} label={qualityLabels[batchState]??'Chưa kiểm tra'}/>
     </div>
     {showOperate&&<div className="mvp-strip-action button-row">{showSecondaryUpload&&<Button tone="secondary" disabled={!canOperate} title={!canOperate?ownerScopeMessage:undefined} onClick={()=>setUpload(true)}>Nộp phiên bản mới</Button>}<Button tone="primary" disabled={rules.loading||primaryAction.disabled} title={!canOperate&&primaryAction.disabled?ownerScopeMessage:undefined} onClick={primaryAction.click}>{primaryAction.label}</Button></div>}
    </div>
    <div className="mvp-strip-items">
     <div className="mvp-strip-item"><small>Chi nhánh</small><strong>{b.supplier?.store_name??'Chưa xác định'}</strong></div>
     <div className="mvp-strip-item"><small>Người phụ trách</small><strong>{dataset.owner_username??'Chưa phân công'}</strong></div>
     <div className="mvp-strip-item"><small>Số bản ghi</small><strong>{current?`${number(current.row_count)} bản ghi`:'—'}</strong></div>
     <div className="mvp-strip-item"><small>Quy tắc đang bật</small><strong>{number(active)} quy tắc</strong></div>
    </div>
    {current&&!latest&&<Notice>Bản hiện hành chưa được kiểm tra; không dùng kết quả phiên bản trước.</Notice>}
    {latest?.rules_changed&&<Notice kind="warning">Quy tắc đã thay đổi. Cần kiểm tra lại bản hiện hành; kết quả lịch sử giữ nguyên.</Notice>}
   </section>
   <div className="mvp-batch-toolbar">
    <nav className="batch-tabs" aria-label="Công việc trong đợt">{[
     ['intake',`Phiên bản (${number(b.versions.length)})`],
     ['rules',`Quy tắc (${number(active)})`],
     ['results',latest?.status==='completed'&&(latest.error_row_count??0)>0?`Kết quả (${number(latest.error_row_count!)} lỗi)`:'Kết quả'],
     ['compare','So sánh'],
    ].map(([id,label])=><a href={batchHref(dataset.id,batchId,id)+(id==='compare'&&compareSelection.current?'&'+compareSelection.current:'')} key={id} aria-current={tab===id?'page':undefined}>{label}</a>)}</nav>
   </div>
   <div key={tab+':'+(runId??0)} className="mvp-tab-transition form-stack">
    {tab==='intake'&&<section className="panel"><div className="panel-heading"><h2>Các phiên bản CSV</h2>{current&&showOperate&&<Button tone="secondary" disabled={!canOperate} title={!canOperate?ownerScopeMessage:undefined} onClick={()=>setUpload(true)}>Nộp bản sửa</Button>}</div><div className="table-scroll"><table><thead><tr><th>Phiên bản</th><th>Tệp</th><th>Bản ghi</th><th></th></tr></thead><tbody>{b.versions.map(v=><tr key={v.id}><td><span className="mvp-version-pill">v{v.version_number} · {v.is_current?'Hiện hành':'Lịch sử'}</span></td><td>{v.original_filename}</td><td>{number(v.row_count)}</td><td><div className="button-row">{showOperate&&<Button disabled={!canOperate||!active||rules.loading} title={!canOperate?ownerScopeMessage:undefined} onClick={()=>setRunVersion(v.id)}>Kiểm tra v{v.version_number}</Button>}{v.latest_run&&<Button onClick={()=>setTab('results',v.latest_run!.run_id)}>Kết quả</Button>}</div></td></tr>)}</tbody></table></div></section>}
    {tab==='rules'&&<RuleList datasets={[dataset]} batchId={batchId} embedded minimal readOnly={!manage} hideActions={role==='viewer'} changed={refresh}/>}
    {tab==='results'&&<><LoadState loading={detail.loading} error={detail.error} retry={detail.reload}/>{detail.data?detail.data.status==='completed'?<ViolationList key={`${detail.data.run_id}:${initialHandlingFilter}`} dataset={dataset} run={detail.data} minimal userRole={role} userId={userId} currentVersionNumber={current?.version_number} batchRuns={batchRuns} initialHandlingFilter={initialHandlingFilter} onSelectRun={(id,st)=>setTab('results',id,st)} onViewLatest={!detail.data.is_current&&current&&latest?()=>setTab('results',latest.run_id):undefined}/>:<section className="panel panel-pad"><p><strong>{runLabel(detail.data)} · Phiên bản v{detail.data.version_number}</strong></p>{detail.data.status==='failed'&&<Notice kind="error">Lần kiểm tra thất bại; chưa thể kết luận chất lượng. Kết quả cũ được giữ lại.</Notice>}</section>:!detail.loading&&<Empty title="Chưa có lần kiểm tra" text="Nộp tệp CSV, thiết lập quy tắc rồi kiểm tra bản hiện hành."/>}</>}
    {tab==='compare'&&<BatchComparePanel dataset={dataset} batchId={batchId} onOpenRun={id=>setTab('results',id)} onGoIntake={()=>setTab('intake')} hasFile={!!current} hasRules={active>0}/>}
   </div>
   {upload&&<UploadDialog minimal dataset={dataset} batch={b} onSaved={()=>{uploaded.current=true}} onClose={()=>{setUpload(false);if(uploaded.current){uploaded.current=false;refresh()}}} next={(_ds,next,_batch,version)=>{if(next==='run'&&version)setRunVersion(version);else setTab('rules')}}/>}
   {runVersion>0&&<RunDialog compact datasets={[dataset]} datasetId={dataset.id} versionId={runVersion} onClose={()=>setRunVersion(0)} started={(_ds,run)=>{refresh();setTab('results',run)}}/>}
  </>}
 </>
}

function OwnerSelect({value,change}:{value:string;change:(s:string)=>void}){
 const owners=useLoad(signal=>request<{id:number;username:string}[]>('/api/owners',signal),[])
 return <><LoadState loading={owners.loading} error={owners.error} retry={owners.reload}/><Field label="Người phụ trách"><select aria-label="Người phụ trách" value={value} onChange={e=>change(e.target.value)} disabled={owners.loading||!!owners.error}><option value="">Chưa phân công</option>{owners.data?.map(o=><option value={o.id} key={o.id}>{o.username}</option>)}</select></Field></>
}
