import DatasetGovernance from './DatasetGovernance'
import MyWork from './MyWork'
import {ResponsibleSelect,TemplateButton,BatchSettings} from './assignment'
import ReportingPeriodFields from './ReportingPeriodFields'
import {periodSelection,periodValue} from './reportingPeriod'
import BatchConflictNotice from './BatchConflictNotice'
import {BatchScopeError} from '../api/datasets'
import AppFrame from './AppFrame'
import {comparisonAction,canOperateBatch,ownerScopeMessage} from './ownership'
import {useEffect,useRef,useState} from 'react'
import {Database,TableProperties,Layers,LayoutDashboard,Building2,Users,LogOut,Menu,X,Search,RefreshCw,ChevronRight,ChevronDown,Shield,Trash2,History} from 'lucide-react'
import {confirmAction} from './confirmationState'
import type {AuthUser} from '../api/auth'
import {createDataset,createBatch,getBatch} from '../api/datasets'
import {businessFetch} from '../api/business'
import {loadCatalog,request,getRun,getRules,allPages} from './api'
import type {CatalogEntry} from './api'
import {qualityOf,qualityLabels} from './workModel'
import {resultText,runLabel} from './presentation'
import {Button,Dialog,Field,Empty,LoadState,Notice,PageTitle,QualityBadge,date,number,useLoad,useFormGuard,confirmLeave} from './ui'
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
function statusTone(state:string){return state==='PASSED'?'success':state==='HAS_ERRORS'||state==='FAILED'?'danger':state==='STALE'?'warning':state==='RUNNING'?'primary':'neutral'}
function StatusPill({state,label}:{state:string;label:string}){const tone=statusTone(state);return <span className={`mvp-status-pill mvp-status-pill-${tone}`}><span className="mvp-status-dot" aria-hidden="true"/>{label}</span>}
async function write(url:string,body:unknown,method='POST'){return businessFetch(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)},async r=>{const data=await r.json();if(!r.ok)throw Error(data.error?.message??data.detail?.message??'Không lưu được dữ liệu.');return data})}

export default function MvpApp(props:Props){
 return <Workspace {...props}/>
}

function Workspace({user,onLogout,logoutBusy,logoutMessage}:Props){
 const [hash,setHash]=useState(location.hash),[creating,setCreating]=useState(false),[dsQuery,setDsQuery]=useState(''),[dsOwner,setDsOwner]=useState('')
 const catalog=useLoad(loadCatalog,[],true)
 useEffect(()=>{let current=location.hash;const change=async()=>{const target=location.hash;if(!await confirmLeave()){history.replaceState(null,'',current);return}current=target;setHash(current);setCreating(false);catalog.reload();window.scrollTo(0,0)};window.addEventListener('hashchange',change);return()=>window.removeEventListener('hashchange',change)},[])
 const parts=hash.replace(/^#\/?/,'').split('?')[0].split('/'),datasets=catalog.data??[],ds=datasets.find(d=>d.id===Number(parts[1])),manage=user.role==='admin'||user.role==='data_steward'
 const explicitRun=parts[2]==='runs'?ds?.runs.find(r=>r.run_id===Number(parts[3])):undefined
 const batchId=parts[2]==='batches'?Number(parts[3]):explicitRun?.batch_id
 const settings=parts[0]==='settings'||parts[0]==='accounts',home=!parts[0]||parts[0]==='dashboard'||parts[0]==='home'
 const ownerOptions=[...new Set(datasets.map(d=>d.catalog_manager_username).filter((v):v is string=>!!v))].sort((a,b)=>a.localeCompare(b,'vi'))
 const qNorm=dsQuery.trim().toLocaleLowerCase('vi')
 const filteredDatasets=datasets.filter(d=>(!qNorm||`${d.name} ${d.description??''}`.toLocaleLowerCase('vi').includes(qNorm))&&(!dsOwner||(dsOwner==='__none__'? !d.catalog_manager_username : d.catalog_manager_username===dsOwner)))
 const hasDsFilter=!!qNorm||!!dsOwner
 return <AppFrame user={user} logoutBusy={logoutBusy} onLogout={onLogout} dataset={ds} section={home?'Tổng quan':settings?(parts[1]==='audit'?'Nhật ký hoạt động':parts[1]==='accounts'||parts[0]==='accounts'?'Tài khoản':'Thương hiệu & Chi nhánh'):ds?ds.name:'Bộ dữ liệu'}>
   <main id="main" tabIndex={-1} className="mvp-content form-stack">
    {logoutMessage&&<Notice>{logoutMessage}</Notice>}
    <LoadState loading={catalog.loading&&!catalog.data} error={catalog.error} retry={catalog.reload}/>
    <div key={parts[0]+':'+(parts[1]??'')+':'+(parts[2]??'')+':'+(parts[3]??'')} className="mvp-page-transition form-stack">
     {home?(user.role==='data_owner'?<MyWork/>:<Overview create={()=>setCreating(true)} manage={manage}/>):settings?parts[1]==='accounts'||parts[0]==='accounts'?user.role==='admin'?<Accounts user={user}/>:<Notice>Không có quyền quản lý tài khoản.</Notice>:parts[1]==='audit'?manage?<AuditLogPage/>:<Notice>Không có quyền xem nhật ký hoạt động.</Notice>:manage?<Branches/>:<Notice>Không có quyền quản lý chi nhánh.</Notice>:parts[0]==='datasets'?ds?batchId?<Batch key={ds.id+':'+batchId} dataset={ds} batchId={batchId} explicitRun={explicitRun?.run_id} role={user.role} userId={user.id} routeKey={hash} changed={catalog.reload}/>:<Dataset key={ds.id+':'+hash} dataset={ds} role={user.role} userId={user.id} manage={manage} changed={catalog.reload}/>:parts[1]?(catalog.loading||!catalog.data)?null:<Empty title="Không tìm thấy bộ dữ liệu" text="Chọn lại trong danh sách bộ dữ liệu."/>:<><PageTitle title="Bộ dữ liệu" eyebrow="DANH MỤC DỮ LIỆU" description="Tổ chức dữ liệu, quản lý cấu trúc và theo dõi các đợt tiếp nhận từ chi nhánh." action={manage&&<Button tone="primary" onClick={()=>setCreating(true)}><Database size={16}/>Tạo bộ dữ liệu</Button>}/>{!!datasets.length&&<div className="dg-catalog-summary" aria-label="Thống kê danh mục"><span><Database size={17}/><strong>{number(datasets.length)}</strong> bộ dữ liệu</span><span><TableProperties size={17}/><strong>{number(datasets.reduce((n,d)=>n+d.columns.length,0))}</strong> trường dữ liệu</span><span><Layers size={17}/><strong>{number(datasets.reduce((n,d)=>n+(d.batch_summaries?.length||d.batch_count||0),0))}</strong> đợt tiếp nhận</span></div>}{!datasets.length?<Empty title="Chưa có bộ dữ liệu" text={manage?'Tạo bộ dữ liệu với tên và mô tả, sau đó tạo đợt cho chi nhánh.':'Chưa có bộ dữ liệu trong phạm vi đang xem.'}/>:<section className="panel"><div className="panel-heading"><h2>Danh mục bộ dữ liệu</h2><span className="mvp-filter-count">Hiển thị {number(filteredDatasets.length)} / {number(datasets.length)} bộ dữ liệu</span></div><div className="filter-bar mvp-catalog-filters"><Field label="Tìm bộ dữ liệu"><div className="search-input"><Search size={17}/><input type="search" value={dsQuery} onChange={e=>setDsQuery(e.target.value)} placeholder="Tìm theo tên hoặc mô tả…"/></div></Field><Field label="Người quản trị bộ dữ liệu (Data Steward)"><select value={dsOwner} onChange={e=>setDsOwner(e.target.value)}><option value="">Tất cả người quản trị</option><option value="__none__">Chưa phân công</option>{ownerOptions.map(o=><option key={o} value={o}>{o}</option>)}</select></Field>{hasDsFilter&&<Button tone="ghost" onClick={()=>{setDsQuery('');setDsOwner('')}}><RefreshCw size={15}/>Xóa bộ lọc</Button>}</div>{!filteredDatasets.length?<Empty title="Không tìm thấy bộ dữ liệu phù hợp" text="Hãy thử từ khóa khác hoặc xóa bộ lọc đang chọn." action={<Button onClick={()=>{setDsQuery('');setDsOwner('')}}>Xóa bộ lọc</Button>}/>:<div className="table-scroll"><table className="mvp-datasets"><thead><tr><th>Bộ dữ liệu</th><th>Người quản trị bộ dữ liệu (Data Steward)</th><th className="dg-numeric">Số trường</th><th>Tình trạng các đợt</th><th>Phiên bản hiện hành</th></tr></thead><tbody>{filteredDatasets.map(d=>{const current=d.versions.filter(v=>v.is_current),summaries=d.batch_summaries??[],errBatches=summaries.filter(b=>qualityOf(b)==='HAS_ERRORS'||b.status==='FAILED').length,passedBatches=summaries.filter(b=>qualityOf(b)==='PASSED').length,totalB=summaries.length||d.batch_count||0;return <tr key={d.id}><td><div className="dg-dataset-cell"><span className="dg-dataset-icon"><Database size={19}/></span><div><a href={`#/datasets/${d.id}/batches`}>{d.name}</a><DatasetDescription text={d.description}/></div></div></td><td className="dg-owner-cell">{d.catalog_manager_username??'Chưa phân công'}</td><td className="dg-numeric">{number(d.columns.length)}</td><td>{!totalB?<span className="helper-text">Chưa có đợt</span>:<div className="mvp-ds-health"><strong>{number(totalB)} đợt</strong>{errBatches>0?<StatusPill state="HAS_ERRORS" label={`${number(errBatches)} có lỗi`}/>:passedBatches===totalB?<StatusPill state="PASSED" label="Đạt chuẩn"/>:<StatusPill state="UNCHECKED" label="Chờ kiểm tra"/>}</div>}</td><td>{!current.length?<StatusPill state="UNCHECKED" label="Chưa có"/>:current.length===1?<span className="mvp-version-pill">v{current[0].version_number}</span>:<details className="mvp-version-list"><summary>{current.length} đợt có bản hiện hành</summary><ul>{current.map(v=><li key={v.id}>{d.batch_summaries?.find(b=>b.batch_id===v.batch_id)?.batch_name??`Đợt ${v.batch_id}`} · v{v.version_number}</li>)}</ul></details>}</td></tr>})}</tbody></table></div>}</section>}{datasets.some(d=>d.data_classification==='TEST')&&<p className="helper-text mvp-page-note">Dữ liệu thử (TEST) dùng để kiểm thử, không tính vào số liệu nghiệp vụ.</p>}</>:<Empty title="Chức năng này không thuộc bản CSV tối giản" text="Vào Bộ dữ liệu để tiếp tục nhận tệp và kiểm tra." action={<a className="button button-primary" href="#/datasets">Bộ dữ liệu</a>}/>}
    </div>
   </main>
  {creating&&<Create role={user.role} kind="dataset" close={()=>setCreating(false)} saved={id=>{catalog.reload();location.hash=`#/datasets/${id}/batches`}}/>}
 </AppFrame>
}

function DatasetDescription({text}:{text?:string|null}) {
 const [expanded,setExpanded]=useState(false)
 const [clipped,setClipped]=useState(false)
 const ref=useRef<HTMLParagraphElement>(null)
 useEffect(()=>{
  const node=ref.current
  if(!node||expanded)return
  const measure=()=>setClipped(node.scrollHeight>node.clientHeight+1)
  const observer=new ResizeObserver(measure)
  observer.observe(node)
  return ()=>observer.disconnect()
 },[text,expanded])
 return <>
  <p ref={ref} className="dg-dataset-description" data-expanded={expanded}>{text||'Chưa có mô tả'}</p>
  {(clipped||expanded)&&<button type="button" className="dg-description-toggle" aria-expanded={expanded}
   onClick={()=>setExpanded(!expanded)}>{expanded?'Thu gọn':'Xem đầy đủ'}</button>}
 </>
}

function batchItemState(dataset:CatalogEntry,b:import('../api/datasets').DataBatchItem){
 const summary=dataset.batch_summaries?.find(s=>s.batch_id===b.id)
 const curVer=b.latest_version??dataset.versions.find(v=>v.batch_id===b.id&&v.is_current)
 const latestRun=b.latest_version?.latest_run??dataset.runs.filter(r=>r.batch_id===b.id&&r.version_id===curVer?.id).sort((x,y)=>y.run_id-x.run_id)[0]
 const freshSummary=summary&&summary.current_version?.id===curVer?.id&&summary.run?.id===latestRun?.run_id&&summary.rules_revision===b.rules_revision
 const state=freshSummary?qualityOf(summary):!curVer?'NO_FILE':!latestRun?'UNCHECKED':latestRun.status==='running'?'RUNNING':latestRun.status==='failed'?'FAILED':latestRun.rules_changed?'STALE':(latestRun.error_row_count??0)>0?'HAS_ERRORS':'PASSED'
 const updated=latestRun?.started_at??curVer?.imported_at??b.updated_at
 const action=!curVer||state==='NO_FILE'?{label:'Nộp CSV',tab:'intake'}:state==='HAS_ERRORS'?{label:'Xem lỗi',tab:'results'}:!latestRun||state==='UNCHECKED'||state==='STALE'||state==='FAILED'?{label:'Kiểm tra',tab:'intake'}:{label:'Xem kết quả',tab:'results'}
 return {curVer,latestRun,state,updated,action}
}

function Dataset({dataset,manage,changed,role,userId}:{dataset:CatalogEntry;manage:boolean;changed:()=>void;role:string;userId:number}){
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
  <section className="panel mvp-context-summary" aria-label="Tóm tắt bộ dữ liệu"><DatasetGovernance dataset={dataset} role={role} userId={userId} changed={changed}/><div className="mvp-context-item"><small>Số trường từ điển</small><p><strong>{number(dataset.columns.length)}</strong> trường</p></div><div className="mvp-context-item"><small>Quy tắc mẫu đang bật</small><p><strong>{number(templateCount)}</strong> quy tắc</p></div><div className="mvp-context-item"><small>Tổng số đợt tiếp nhận</small><p><strong>{number(batchTotal)}</strong> đợt</p></div>{manage&&<div className="mvp-context-action button-row"><Button onClick={()=>setEditing(true)}>Sửa bộ dữ liệu</Button><Button tone="ghost" disabled={deleting} onClick={()=>void removeDataset()}><Trash2 size={15}/>Xóa</Button></div>}</section>
  <nav className="batch-tabs" aria-label="Nội dung bộ dữ liệu"><a href={`#/datasets/${dataset.id}/batches`} aria-current={!fields&&!rulesTab?'page':undefined}>Các đợt dữ liệu</a><a href={`#/datasets/${dataset.id}/batches?tab=rules`} aria-current={rulesTab?'page':undefined}>Quy tắc mẫu{templateCount>0?` (${number(templateCount)})`:''}</a><a href={`#/datasets/${dataset.id}/batches?tab=fields`} aria-current={fields?'page':undefined}>Từ điển dữ liệu</a></nav>
  <LoadState loading={batches.loading} error={batches.error} retry={batches.reload}/>
  {!fields&&!rulesTab&&<QualityTrendChart datasetId={dataset.id}/>}
  {fields?<DatasetFields dataset={dataset} batches={batches.data?.items??[]} manage={manage} changed={changed}/>:rulesTab?<RuleList datasets={[dataset]} embedded minimal readOnly={!manage} hideActions={!manage} changed={()=>{templateRules.reload();changed()}}/>:batches.data&&<section className="panel">{!batches.data.items.length?<Empty title="Chưa có đợt dữ liệu" text={manage?'Tạo đợt theo chi nhánh và kỳ báo cáo; nộp bản sửa vào đợt hiện có.':'Chưa có đợt để hiển thị.'}/>:<div className="table-scroll"><table className="mvp-batches-table"><thead>
    <tr><th>Đợt dữ liệu</th><th>Chi nhánh / Kỳ</th><th>Phụ trách báo cáo</th><th>Bản hiện hành</th><th>Dòng vi phạm</th><th>Tình trạng</th><th>Thao tác</th></tr>
   </thead><tbody>{batches.data.items.map(b=>{const info=batchItemState(dataset,b);
    const writable=b.scope_status==='OFFICIAL'&&!!dataset.columns.length&&canOperateBatch(role,userId,b.assigned_owner_user_id)
    const actionLabel=info.action.tab==='intake'&&!writable?(info.curVer?'Xem phiên bản':'Xem đợt'):info.action.label
    const href=batchHref(dataset.id,b.id,info.action.tab)
    return <tr key={b.id}>
     <td data-label="Đợt dữ liệu"><a href={href}><strong>{b.name}</strong></a>
      <small>Cập nhật <time dateTime={info.updated}>{date(info.updated)}</time></small></td>
     <td data-label="Chi nhánh / Kỳ báo cáo">{b.supplier?.store_name??'Chưa xác định'}
      <small>{b.period_label??'Chưa có kỳ'}</small>
      {b.scope_status==='LEGACY_UNRECONCILED'&&<small>Lịch sử chưa đối soát · không chính thức</small>}</td>
     <td data-label="Người phụ trách báo cáo (Data Owner)">{b.assigned_owner_display_name??b.assigned_owner_username??'Chưa phân công'}
      {b.assigned_owner_display_name&&<small>{b.assigned_owner_username}</small>}</td>
     <td data-label="Phiên bản hiện hành">{info.curVer?<><strong>v{info.curVer.version_number}</strong><small>{number(info.curVer.row_count)} bản ghi</small></>:'Chưa có'}</td>
     <td data-label="Dòng vi phạm" className="mvp-error-count">{info.latestRun?.status==='completed'&&info.latestRun.error_row_count!=null?number(info.latestRun.error_row_count):'—'}</td>
     <td data-label="Tình trạng"><StatusPill state={info.state} label={qualityLabels[info.state]??'Chưa kiểm tra'}/></td>
     <td data-label="Thao tác" className="mvp-batch-action-cell"><a className="button button-secondary" href={href}>{actionLabel}</a></td>
    </tr>
   })}</tbody></table></div>}</section>}
  {creating&&<Create role={role} kind="batch" datasetId={dataset.id} close={()=>setCreating(false)} saved={id=>{changed();location.hash=batchHref(dataset.id,id,'intake')}}/>}{editing&&<Create role={role} kind="dataset" initial={dataset} close={()=>setEditing(false)} saved={changed}/>}
 </>
}

function Create({kind,datasetId,close,saved,initial,role}:{role:string;initial?:CatalogEntry;kind:'dataset'|'batch'|'branch';datasetId?:number;close:()=>void;saved:(id:number)=>void}){
 const [name,setName]=useState(initial?.name??''),[description,setDescription]=useState(initial?.description??''),[owner,setOwner]=useState(String(initial?.catalog_manager_user_id??'')),[code,setCode]=useState(''),[store,setStore]=useState(''),[copyTemplates,setCopyTemplates]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),lock=useRef(false)
 const [classification,setClassification]=useState(initial?.data_classification??'BUSINESS')
 const [period,setPeriod]=useState(periodSelection),[conflict,setConflict]=useState<BatchScopeError|null>(null)
 const sources=useLoad(signal=>kind==='batch'?request<Sources>('/api/suppliers',signal):Promise.resolve(null),[kind])
 const templateRules=useLoad(signal=>kind==='batch'&&datasetId?getRules(datasetId,signal):Promise.resolve([]),[kind,datasetId])
 const templateCount=templateRules.data?.length??0
 const guard=useFormGuard(name!==(initial?.name??'')||description!==(initial?.description??'')||owner!==String(initial?.catalog_manager_user_id??'')||!!code||!!store,busy,close)
 async function save(e:React.FormEvent){e.preventDefault();if(lock.current)return;lock.current=true;setBusy(true);setError('');setConflict(null);try{const r=kind==='dataset'?(initial?await write(`/api/datasets/${initial.id}`,{name:name.trim(),description:description.trim()||null,data_classification:classification},'PATCH'):await createDataset({name:name.trim(),description:description.trim()||undefined,catalog_manager_user_id:owner?Number(owner):null,data_classification:classification})):kind==='batch'?await createBatch(datasetId!,{name:name.trim(),store_id:Number(store),period_label:periodValue(period),copy_template_rules:templateCount>0&&copyTemplates,assigned_owner_user_id:Number(owner)}):await write('/api/branches',{code,name});guard.markSaved();close();saved(r.id)}catch(e){if(e instanceof BatchScopeError)setConflict(e);else setError(e instanceof Error?e.message:'Chưa lưu được.')}finally{lock.current=false;setBusy(false)}}
 return <Dialog title={kind==='dataset'?(initial?'Sửa bộ dữ liệu':'Tạo bộ dữ liệu'):kind==='batch'?'Tạo đợt dữ liệu':'Thêm chi nhánh'} onClose={guard.close} busy={busy}><form className="form-stack" onSubmit={save}>{conflict&&<BatchConflictNotice error={conflict} cancel={guard.close} open={()=>{guard.markSaved();close();if(conflict.existingBatch)location.hash=`#/datasets/${conflict.existingBatch.dataset_id}/batches/${conflict.existingBatch.batch_id}?tab=intake`}}/>}{error&&<Notice kind="error">{error}</Notice>}<fieldset className="form-stack" disabled={busy}><Field label={kind==='dataset'?'Tên bộ dữ liệu':kind==='batch'?'Tên đợt dữ liệu':'Tên chi nhánh'} required><input required maxLength={200} value={name} onChange={e=>setName(e.target.value)}/></Field>{kind==='dataset'&&<><Field label="Mô tả ngắn"><textarea maxLength={2000} value={description} onChange={e=>setDescription(e.target.value)}/></Field>{!initial&&(role==='admin'?<ResponsibleSelect manager required value={owner} change={setOwner}/>:<Notice>Bạn là người tạo ban đầu và Data Steward quản trị mặc định. Có thể chuyển giao trách nhiệm sau khi tạo.</Notice>)}<Field label="Phân loại dữ liệu"><select value={classification} onChange={e=>setClassification(e.target.value)}><option value="BUSINESS">Dữ liệu nghiệp vụ</option><option value="TEST">Dữ liệu thử</option><option value="UNCLASSIFIED">Chưa phân loại</option></select></Field></>}{kind==='branch'&&<Field label="Mã chi nhánh" required><input required maxLength={50} value={code} onChange={e=>setCode(e.target.value)}/></Field>}{kind==='batch'&&<><LoadState loading={sources.loading} error={sources.error} retry={sources.reload}/><Field label="Chi nhánh" required><select required value={store} onChange={e=>setStore(e.target.value)}><option value="">Chọn chi nhánh</option>{sources.data?.stores.filter(s=>s.store_active&&s.brand_active).map(s=><option key={s.store_id} value={s.store_id}>{s.store_code} · {s.store_name}</option>)}</select></Field><ReportingPeriodFields value={period} change={setPeriod} disabled={busy}/><ResponsibleSelect required value={owner} change={setOwner}/><label className="mvp-copy-template-box"><input type="checkbox" disabled={!templateCount} checked={templateCount>0&&copyTemplates} onChange={e=>setCopyTemplates(e.target.checked)}/><div><strong>Sao chép quy tắc mẫu sang đợt mới{templateCount>0?` (${number(templateCount)} quy tắc)`:''}</strong><small>{templateCount>0?'Giúp đợt mới có sẵn bộ quy tắc chuẩn; bạn vẫn có thể chỉnh riêng trong đợt mà không ảnh hưởng quy tắc mẫu.':'Bộ dữ liệu chưa có quy tắc mẫu. Bạn có thể tạo quy tắc mẫu ở tab “Quy tắc mẫu” để tái sử dụng cho các đợt sau.'}</small></div></label><p className="helper-text">Mỗi chi nhánh chỉ có một đợt chính thức trong mỗi kỳ. Nộp bản sửa vào đợt hiện có.</p></>}<div className="dialog-footer"><Button onClick={guard.close}>Hủy</Button><Button tone="primary" type="submit" disabled={busy||!name.trim()||(kind==='dataset'&&!initial&&role==='admin'&&!owner)||(kind==='batch'&&(!store||!periodValue(period)||!owner))}>Lưu {kind==='dataset'?'bộ dữ liệu':kind==='batch'?'đợt dữ liệu':'chi nhánh'}</Button></div></fieldset></form></Dialog>
}

function Batch({dataset,batchId,explicitRun,role,userId,routeKey,changed}:{dataset:CatalogEntry;batchId:number;explicitRun?:number;role:string;userId:number;routeKey:string;changed:()=>void}){
 const batch=useLoad(signal=>getBatch(dataset.id,batchId,signal),[dataset.id,batchId,dataset],true),rules=useLoad(signal=>getRules(dataset.id,signal,batchId),[dataset,batchId]),[assignmentOpen,setAssignmentOpen]=useState(false),[upload,setUpload]=useState(false),[runVersion,setRunVersion]=useState(0),uploaded=useRef(false),compareSelection=useRef('')
 useEffect(()=>{setUpload(false);setRunVersion(0)},[routeKey])
 const b=batch.data,current=b?.versions.find(v=>v.is_current),latest=current?.latest_run,query=new URLSearchParams(location.hash.split('?')[1]),tab=explicitRun?'results':query.get('tab')??(!current?'intake':!rules.data?.some(r=>r.is_active)?'rules':'results')
 if(tab==='compare'&&(query.has('a')||query.has('b')))compareSelection.current=['a','b'].filter(k=>query.has(k)).map(k=>k+'='+encodeURIComponent(query.get(k)!)).join('&')
 const runId=explicitRun||Number(query.get('run_id'))||latest?.run_id,detail=useLoad(signal=>runId?getRun(dataset.id,runId,signal):Promise.resolve(null),[dataset.id,runId])
 const active=rules.data?.filter(r=>r.is_active).length??0,manage=role==='admin'||role==='data_steward',canOperate=canOperateBatch(role,userId,b?.assigned_owner_user_id)&&b?.scope_status==='OFFICIAL',showOperate=manage||role==='data_owner'
 function refresh(){batch.reload();rules.reload();changed()}
 const setTab=(t:string,run?:number,handlingStatus?:string)=>{location.hash=batchHref(dataset.id,batchId,t)+(t==='compare'&&compareSelection.current?'&'+compareSelection.current:'')+(run?'&run_id='+run:'')+(handlingStatus?'&handling_status='+encodeURIComponent(handlingStatus):'')}
 const batchState=!current?'NO_FILE':!latest?'UNCHECKED':latest.status==='running'?'RUNNING':latest.status==='failed'?'FAILED':latest.rules_changed?'STALE':(latest.error_row_count??0)>0?'HAS_ERRORS':'PASSED'
 const batchRuns=dataset.runs.filter(r=>r.batch_id===batchId)
 const completedRunCount=batchRuns.filter(r=>r.status==='completed').length
 const tabRun=tab==='results'&&runId
  ? (detail.data?.run_id===runId ? detail.data : batchRuns.find(r=>r.run_id===runId))
  : latest
 const initialHandlingFilter=query.get('handling_status')??''
 const primaryAction=!current
  ?{label:'Nộp CSV đầu tiên',disabled:!canOperate||!dataset.columns.length,click:()=>setUpload(true)}
  :!active
  ?{label:manage?'Thiết lập quy tắc':'Xem quy tắc',disabled:false,click:()=>setTab('rules')}
  :!latest||latest.status==='failed'||latest.rules_changed
  ?{label:'Chạy kiểm tra',disabled:!canOperate,click:()=>setRunVersion(current.id)}
  :batchState==='HAS_ERRORS'
  ?(tab==='results'?{label:'Nộp bản sửa',disabled:!canOperate,click:()=>setUpload(true)}:{label:'Xem lỗi',disabled:false,click:()=>setTab('results',latest.run_id)})
  :batchState==='PASSED'&&completedRunCount>=2
  ?(tab==='compare'?{label:'Xem kết quả hiện hành',disabled:false,click:()=>setTab('results',latest.run_id)}:{label:'So sánh phiên bản',disabled:false,click:()=>setTab('compare')})
  :{label:'Nộp phiên bản mới',disabled:!canOperate,click:()=>setUpload(true)}
 const comparison = comparisonAction(!!current, active>0, manage, !!canOperate && !!dataset.columns.length)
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
     <div className="mvp-strip-item"><small>Kỳ báo cáo</small><strong>{b.period_label??'Chưa có kỳ'}</strong></div><div className="mvp-strip-item"><small>Người phụ trách báo cáo (Data Owner)</small><strong>{b.assigned_owner_display_name?`${b.assigned_owner_display_name} (${b.assigned_owner_username})`:b.assigned_owner_username??'Chưa phân công'}</strong></div>
     <div className="mvp-strip-item"><small>Số bản ghi</small><strong>{current?`${number(current.row_count)} bản ghi`:'—'}</strong></div>
     <div className="mvp-strip-item"><small>Quy tắc đang bật</small><strong>{number(active)} quy tắc</strong></div>
    </div>
    {(manage||dataset.columns.length>0)&&<div className="button-row dg-batch-tools">
     {manage&&<Button onClick={()=>setAssignmentOpen(true)}>Sửa đợt / Phân công Owner</Button>}
     {dataset.columns.length>0&&<TemplateButton datasetId={dataset.id}/>}
    </div>}
    {!dataset.columns.length&&<Notice kind="warning">{manage?'Bộ dữ liệu chưa có cấu trúc trường. Vui lòng thiết lập từ điển dữ liệu trước khi nộp CSV.':'Bộ dữ liệu chưa được thiết lập cấu trúc. Vui lòng liên hệ chuyên viên quản trị dữ liệu.'}{manage&&<a className="button button-secondary" href={`#/datasets/${dataset.id}/batches?tab=fields`}>Thiết lập từ điển dữ liệu</a>}</Notice>}
    {b.scope_status==='LEGACY_UNRECONCILED'&&<Notice kind="warning">Lịch sử chưa đối soát — không tính là báo cáo chính thức, chưa nhận CSV mới. Dữ liệu và kết quả cũ được giữ nguyên.</Notice>}
    {current&&!latest&&<Notice>Bản hiện hành chưa được kiểm tra; không dùng kết quả phiên bản trước.</Notice>}
    {latest?.rules_changed&&<Notice kind="warning">Quy tắc đã thay đổi. Cần kiểm tra lại bản hiện hành; kết quả lịch sử giữ nguyên.</Notice>}
   </section>
   <div className="mvp-batch-toolbar">
    <nav className="batch-tabs" aria-label="Công việc trong đợt">{[
     ['intake',`Phiên bản (${number(b.versions.length)})`],
     ['rules',`Quy tắc (${number(active)})`],
     ['results',tabRun?.status==='completed'&&(tabRun.error_row_count??0)>0?`Kết quả · ${number(tabRun.error_row_count!)} dòng vi phạm`:'Kết quả'],
     ['compare','So sánh'],
    ].map(([id,label])=><a href={batchHref(dataset.id,batchId,id)+(id==='compare'&&compareSelection.current?'&'+compareSelection.current:'')} key={id} aria-current={tab===id?'page':undefined}>{label}</a>)}</nav>
   </div>
   <div key={tab+':'+(runId??0)} className="mvp-tab-transition form-stack">
    {tab==='intake'&&<section className="panel"><div className="panel-heading"><h2>Các phiên bản CSV</h2>{current&&showOperate&&<Button tone="secondary" disabled={!canOperate} title={!canOperate?ownerScopeMessage:undefined} onClick={()=>setUpload(true)}>Nộp bản sửa</Button>}</div><div className="table-scroll"><table><thead><tr><th>Phiên bản</th><th>Tệp</th><th>Bản ghi</th><th></th></tr></thead><tbody>{b.versions.map(v=><tr key={v.id}><td><span className="mvp-version-pill">v{v.version_number} · {v.is_current?'Hiện hành':'Lịch sử'}</span></td><td>{v.original_filename}</td><td>{number(v.row_count)}</td><td><div className="button-row">{showOperate&&<Button disabled={!canOperate||!active||rules.loading} title={!canOperate?ownerScopeMessage:undefined} onClick={()=>setRunVersion(v.id)}>Kiểm tra v{v.version_number}</Button>}{v.latest_run&&<Button onClick={()=>setTab('results',v.latest_run!.run_id)}>Kết quả</Button>}</div></td></tr>)}</tbody></table></div></section>}
    {tab==='rules'&&<RuleList datasets={[dataset]} batchId={batchId} embedded minimal readOnly={!manage} hideActions={!manage} changed={refresh}/>}
    {tab==='results'&&<><LoadState loading={detail.loading} error={detail.error} retry={detail.reload}/>{detail.data?.run_id===runId&&detail.data?detail.data.status==='completed'?<ViolationList key={`${detail.data.run_id}:${initialHandlingFilter}`} dataset={dataset} run={detail.data} minimal userRole={role} userId={userId} assignedOwnerId={b.assigned_owner_user_id} currentVersionNumber={current?.version_number} batchRuns={batchRuns} onReloadRuns={changed} initialHandlingFilter={initialHandlingFilter} onSelectRun={(id,st)=>setTab('results',id,st)} onViewLatest={!detail.data.is_current&&current&&latest?()=>setTab('results',latest.run_id):undefined}/>:<section className="panel panel-pad"><p><strong>{runLabel(detail.data)} · Phiên bản v{detail.data.version_number}</strong></p>{detail.data.status==='failed'&&<Notice kind="error">Lần kiểm tra thất bại; chưa thể kết luận chất lượng. Kết quả cũ được giữ lại.</Notice>}</section>:!detail.loading&&!detail.error&&<Empty title="Chưa có lần kiểm tra" text={!canOperate?'Kết quả sẽ hiển thị khi có lần kiểm tra.':!current?'Nộp CSV tại tab Phiên bản.':active?'Chạy kiểm tra từ tab Phiên bản.':manage?'Thiết lập quy tắc tại tab Quy tắc.':'Chưa có quy tắc đang bật để kiểm tra.'}/>}</>}
    {tab==='compare'&&<BatchComparePanel dataset={dataset} batchId={batchId} onOpenRun={id=>setTab('results',id)} nextStep={rules.loading||rules.error?undefined:{label:comparison.label,open:()=>setTab(comparison.tab)}}/>}
   </div>
   {assignmentOpen&&b&&<BatchSettings batch={b} close={()=>setAssignmentOpen(false)} saved={refresh}/>}
   {upload&&<UploadDialog minimal canManageDictionary={manage} canRun={!!canOperate&&active>0&&!rules.loading&&!rules.error} dataset={dataset} batch={b} onSaved={()=>{uploaded.current=true}} onClose={()=>{setUpload(false);if(uploaded.current){uploaded.current=false;refresh()}}} next={(_ds,next,_batch,version)=>{if(next==='run'&&version&&canOperate&&active)setRunVersion(version);else setTab(next==='rules'&&manage?'rules':'intake')}}/>}
   {runVersion>0&&<RunDialog compact datasets={[dataset]} datasetId={dataset.id} versionId={runVersion} onClose={()=>setRunVersion(0)} started={(_ds,run)=>{refresh();setTab('results',run)}}/>}
  </>}
 </>
}
