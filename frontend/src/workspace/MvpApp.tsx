import {canOperateDataset,ownerScopeMessage} from './ownership'
import {useEffect,useRef,useState} from 'react'
import {Database,LayoutDashboard,Building2,Users,LogOut,Menu,X,FileSpreadsheet,AlertTriangle,Activity,Layers,Search,RefreshCw,ChevronRight,ChevronDown,Shield} from 'lucide-react'
import type {AuthUser} from '../api/auth'
import {createDataset,createBatch,getBatch} from '../api/datasets'
import {fetchRunComparison} from '../api/runs'
import {businessFetch} from '../api/business'
import {loadCatalog,request,getRun,getRules,allPages} from './api'
import type {CatalogEntry} from './api'
import type {BatchMetric,BatchDashboardData} from './workModel'
import {qualityOf,qualityLabels,selectOverviewWork} from './workModel'
import {resultText,percent,runLabel} from './presentation'
import {Button,Dialog,Field,Empty,LoadState,Notice,PageTitle,QualityBadge,date,number,useLoad,useFormGuard,confirmLeave} from './ui'
import {ThemeSwitcher} from './ThemeSwitcher'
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
        <a className={'nav-item '+(settings&&parts[1]==='branches'?'active':'')} href="#/settings/branches" onClick={()=>setAdminMenu(false)}><Building2 size={17}/>Chi nhánh</a>
        {user.role==='admin'&&<a className={'nav-item '+(settings&&(parts[1]==='accounts'||parts[0]==='accounts')?'active':'')} href="#/settings/accounts" onClick={()=>setAdminMenu(false)}><Users size={17}/>Tài khoản</a>}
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
     {home?<Overview create={()=>setCreating(true)} manage={manage}/>:settings?parts[1]==='accounts'||parts[0]==='accounts'?user.role==='admin'?<Accounts user={user}/>:<Notice>Không có quyền quản lý tài khoản.</Notice>:manage?<Branches/>:<Notice>Không có quyền quản lý chi nhánh.</Notice>:parts[0]==='datasets'?ds?batchId?<Batch key={ds.id+':'+batchId} dataset={ds} batchId={batchId} explicitRun={explicitRun?.run_id} role={user.role} userId={user.id} routeKey={hash} changed={catalog.reload}/>:<Dataset key={ds.id+':'+hash} dataset={ds} manage={manage} changed={catalog.reload}/>:parts[1]?<Empty title="Không tìm thấy bộ dữ liệu" text="Chọn lại trong danh sách bộ dữ liệu."/>:<><PageTitle title="Bộ dữ liệu" description="Chọn bộ dữ liệu, tạo đợt và nhận CSV từ chi nhánh." action={manage&&<Button tone="primary" onClick={()=>setCreating(true)}>Tạo bộ dữ liệu</Button>}/>{!datasets.length?<Empty title="Chưa có bộ dữ liệu" text="Tạo bộ dữ liệu với tên và mô tả, sau đó tạo đợt cho chi nhánh."/>:<section className="panel"><div className="panel-heading"><h2>Danh mục bộ dữ liệu</h2><span className="mvp-filter-count">Hiển thị {number(filteredDatasets.length)} / {number(datasets.length)} bộ dữ liệu</span></div><div className="filter-bar mvp-catalog-filters"><Field label="Tìm bộ dữ liệu"><div className="search-input"><Search size={17}/><input type="search" value={dsQuery} onChange={e=>setDsQuery(e.target.value)} placeholder="Tìm theo tên hoặc mô tả…"/></div></Field><Field label="Owner phụ trách"><select value={dsOwner} onChange={e=>setDsOwner(e.target.value)}><option value="">Tất cả Owner</option><option value="__none__">Chưa chọn Owner</option>{ownerOptions.map(o=><option key={o} value={o}>{o}</option>)}</select></Field>{hasDsFilter&&<Button tone="ghost" onClick={()=>{setDsQuery('');setDsOwner('')}}><RefreshCw size={15}/>Xóa bộ lọc</Button>}</div>{!filteredDatasets.length?<Empty title="Không tìm thấy bộ dữ liệu phù hợp" text="Hãy thử từ khóa khác hoặc xóa bộ lọc đang chọn." action={<Button onClick={()=>{setDsQuery('');setDsOwner('')}}>Xóa bộ lọc</Button>}/>:<div className="table-scroll"><table className="mvp-datasets"><thead><tr><th>Bộ dữ liệu</th><th>Mô tả</th><th>Owner</th><th>Số trường</th><th>Phiên bản hiện hành</th></tr></thead><tbody>{filteredDatasets.map(d=>{const current=d.versions.filter(v=>v.is_current);return <tr key={d.id}><td><a href={`#/datasets/${d.id}/batches`}>{d.name}</a></td><td><span className="mvp-line-clamp-2" title={d.description||undefined}>{d.description||'—'}</span></td><td>{d.owner_username??'Chưa chọn Owner'}</td><td>{number(d.columns.length)}</td><td>{!current.length?<StatusPill state="UNCHECKED" label="Chưa có"/>:current.length===1?<StatusPill state="PASSED" label={`v${current[0].version_number}`}/>:<details className="mvp-version-list"><summary>{current.length} đợt có bản hiện hành</summary><ul>{current.map(v=><li key={v.id}>{d.batch_summaries?.find(b=>b.batch_id===v.batch_id)?.batch_name??`Đợt ${v.batch_id}`} · v{v.version_number}</li>)}</ul></details>}</td></tr>})}</tbody></table></div>}</section>}{datasets.some(d=>d.data_classification==='TEST')&&<p className="helper-text mvp-page-note">Dữ liệu giả lập (TEST) dùng để kiểm thử, không tính vào số liệu nghiệp vụ.</p>}</>:<Empty title="Chức năng này không thuộc bản CSV tối giản" text="Vào Bộ dữ liệu để tiếp tục nhận file và kiểm tra." action={<a className="button button-primary" href="#/datasets">Bộ dữ liệu</a>}/>}
    </div>
   </main>
  </div>
  {creating&&<Create kind="dataset" close={()=>setCreating(false)} saved={id=>{catalog.reload();location.hash=`#/datasets/${id}/batches`}}/>}
 </div>
}

type OverviewMetric = Omit<BatchMetric,'run'|'current_version'> & {
 run:(NonNullable<BatchMetric['run']>&{started_at?:string})|null
 current_version:(NonNullable<BatchMetric['current_version']>&{imported_at?:string})|null
}
function updatedAt(item:OverviewMetric){return [item.current_version?.imported_at,item.run?.started_at].filter((v):v is string=>!!v).sort((a,b)=>Date.parse(b)-Date.parse(a))[0]}
function Overview({create,manage}:{create:()=>void;manage:boolean}){
 const summary=useLoad(signal=>request<Omit<BatchDashboardData,'items'>&{items:OverviewMetric[]}>('/api/batch-dashboard',signal),[]),d=summary.data
 const work=d?selectOverviewWork(d.items):[]
 const next=(i:OverviewMetric)=>!i.current_version?'Nộp CSV':!i.active_rule_count?'Cấu hình quy tắc':!i.run||i.rules_changed||i.status==='FAILED'?'Kiểm tra bản hiện hành':i.status==='RUNNING'?'Xem lần kiểm tra':'Xem lỗi'
 const totalBatches=d?.items.length??0
 const assessedBatches=d?.assessed_batches??d?.items.filter(i=>qualityOf(i)==='PASSED'||qualityOf(i)==='HAS_ERRORS').length??0
 const rawErrorRate=d&&d.total_rows>0?(d.violated_rows_count/d.total_rows)*100:0
 const cleanRateText=d&&d.total_rows>0?`${(100-rawErrorRate).toFixed(1).replace(/\.0$/,'')}%`:'100%'
 const errorRateText=d?.violation_rate===null?'0%':percent(d?.violation_rate??'0')
 const assessedBar=totalBatches>0?Math.max(6,Math.min(100,Math.round((assessedBatches/totalBatches)*100))):0
 const errorBar=d&&d.total_rows>0?(d.violated_rows_count>0?Math.max(4,Math.min(100,Math.round(rawErrorRate))):0):0
 const cleanBar=d&&d.total_rows>0?Math.max(0,Math.min(100,Math.round(100-rawErrorRate))):0
 const kpis=d?[
  {label:'Bản ghi đã kiểm tra',value:number(d.total_rows),tone:'blue',icon:<FileSpreadsheet size={18}/>,bar:assessedBar,caption:`Theo dõi ${number(totalBatches)} đợt (${number(assessedBatches)} đợt có kết quả hợp lệ)`},
  {label:'Dòng vi phạm',value:number(d.violated_rows_count),tone:'danger',icon:<AlertTriangle size={18}/>,bar:errorBar,caption:d.total_rows>0?`Tỷ lệ lỗi: ${errorRateText} (${number(d.violated_rows_count)} / ${number(d.total_rows)} bản ghi)`:'Chưa có bản ghi kiểm tra'},
  ...(d.total_violations_count!==d.violated_rows_count?[{label:'Lượt vi phạm',value:number(d.total_violations_count),tone:'amber',icon:<Layers size={18}/>,bar:errorBar,caption:`Trung bình ${(d.violated_rows_count>0?(d.total_violations_count/d.violated_rows_count).toFixed(1):'0')} lỗi / dòng vi phạm`}]:[]),
  {label:'Tỷ lệ dòng vi phạm',value:d.violation_rate===null?'Chưa có':percent(d.violation_rate),tone:'teal',icon:<Activity size={18}/>,bar:cleanBar,caption:d.total_rows>0?`Độ sạch dữ liệu tương ứng: ${cleanRateText}`:'Chưa có dữ liệu đối chiếu'},
 ]:[]
 const passedCount=d?.items.filter(i=>qualityOf(i)==='PASSED').length??0
 const errorCount=d?.items.filter(i=>qualityOf(i)==='HAS_ERRORS'||i.status==='FAILED').length??0
 const pendingCount=Math.max(0,totalBatches-passedCount-errorCount)
 const circ=2*Math.PI*38
 const passedLen=totalBatches?(passedCount/totalBatches)*circ:0
 const errorLen=totalBatches?(errorCount/totalBatches)*circ:0
 const pendingLen=totalBatches?(pendingCount/totalBatches)*circ:0
 const topErrorBatches=d?[...d.items].sort((a,b)=>(b.run?.error_row_count??-1)-(a.run?.error_row_count??-1)||a.batch_id-b.batch_id).slice(0,5):[]
 const maxErrors=Math.max(1,...topErrorBatches.map(i=>i.run?.error_row_count??0))
 return <><PageTitle title="Tổng quan" description="Nhận CSV → kiểm tra → xuất lỗi → nhận bản sửa → so sánh chất lượng." action={manage&&<Button tone="primary" onClick={create}>Tạo bộ dữ liệu</Button>}/><LoadState loading={summary.loading} error={summary.error} retry={summary.reload}/>{d&&(!d.items.length?<section className="panel panel-pad"><h2>Bắt đầu với CSV từ chi nhánh</h2><ol><li>Thêm chi nhánh cung cấp dữ liệu.</li><li>Tạo bộ dữ liệu, tạo đợt với tên và chi nhánh.</li><li>Nộp CSV, cấu hình quy tắc rồi chạy kiểm tra.</li><li>Xuất lỗi để sửa bên ngoài và nộp phiên bản mới vào cùng đợt.</li></ol>{manage&&<a className="button button-secondary" href="#/settings/branches">Thêm chi nhánh</a>}</section>:<><div className="demo-kpis">{kpis.map(k=><section className={`panel demo-kpi mvp-kpi-card mvp-kpi-${k.tone}`} key={k.label}><div className="mvp-kpi-top"><small>{k.label}</small><span className={`mvp-kpi-icon mvp-kpi-icon-${k.tone}`} aria-hidden="true">{k.icon}</span></div><strong>{k.value}</strong><div className="mvp-kpi-progress" aria-hidden="true"><div className="mvp-kpi-bar"><span className={`mvp-kpi-bar-fill mvp-kpi-bar-${k.tone}`} style={{width:`${k.bar}%`}}/></div><span className="mvp-kpi-caption">{k.caption}</span></div></section>)}</div><p className="helper-text mvp-kpi-note">KPI chỉ tính lần kiểm tra hợp lệ của bản hiện hành, loại các đợt cần kiểm tra lại khỏi cả số dòng và số lỗi.</p><section className="mvp-charts-grid" aria-label="Trực quan hóa chất lượng"><article className="panel panel-pad mvp-chart-card"><div className="mvp-chart-header"><h2>Phân bổ trạng thái các đợt</h2><span className="mvp-chart-sub">{number(totalBatches)} đợt đang theo dõi</span></div><div className="mvp-donut-layout"><div className="mvp-donut-wrap"><svg viewBox="0 0 96 96" className="mvp-donut-svg" role="img" aria-label="Biểu đồ tỷ lệ trạng thái đợt"><circle cx="48" cy="48" r="38" className="mvp-donut-track"/><circle cx="48" cy="48" r="38" className="mvp-donut-seg mvp-donut-passed" strokeDasharray={`${passedLen} ${circ}`} strokeDashoffset="0"/><circle cx="48" cy="48" r="38" className="mvp-donut-seg mvp-donut-error" strokeDasharray={`${errorLen} ${circ}`} strokeDashoffset={-passedLen}/><circle cx="48" cy="48" r="38" className="mvp-donut-seg mvp-donut-pending" strokeDasharray={`${pendingLen} ${circ}`} strokeDashoffset={-(passedLen+errorLen)}/></svg><div className="mvp-donut-center"><strong>{totalBatches?`${Math.round((passedCount/totalBatches)*100)}%`:'0%'}</strong><small>Đạt chuẩn</small></div></div><div className="mvp-donut-legend"><div className="mvp-stack-bar" aria-hidden="true">{passedCount>0&&<span className="mvp-stack-passed" style={{width:`${(passedCount/totalBatches)*100}%`}}/>}{errorCount>0&&<span className="mvp-stack-error" style={{width:`${(errorCount/totalBatches)*100}%`}}/>}{pendingCount>0&&<span className="mvp-stack-pending" style={{width:`${(pendingCount/totalBatches)*100}%`}}/>}</div><ul className="mvp-legend-list"><li><span className="mvp-legend-dot mvp-dot-passed"/><span>Đạt chuẩn</span><strong>{number(passedCount)} đợt ({totalBatches?Math.round((passedCount/totalBatches)*100):0}%)</strong></li><li><span className="mvp-legend-dot mvp-dot-error"/><span>Có vi phạm</span><strong>{number(errorCount)} đợt ({totalBatches?Math.round((errorCount/totalBatches)*100):0}%)</strong></li><li><span className="mvp-legend-dot mvp-dot-pending"/><span>Chưa kiểm tra / Cần kiểm tra lại</span><strong>{number(pendingCount)} đợt ({totalBatches?Math.round((pendingCount/totalBatches)*100):0}%)</strong></li></ul></div></div></article><article className="panel panel-pad mvp-chart-card"><div className="mvp-chart-header"><h2>Top 5 đợt theo số dòng vi phạm</h2><span className="mvp-chart-sub">So sánh số dòng vi phạm giữa các đợt / chi nhánh</span></div><div className="mvp-hbar-list">{topErrorBatches.map(i=>{const count=i.run?.error_row_count??0,hasRun=!!i.run,w=hasRun&&count>0?Math.max(10,Math.round((count/maxErrors)*100)):hasRun?4:0;return <div className="mvp-hbar-item" key={i.batch_id}><div className="mvp-hbar-meta"><span className="mvp-hbar-title">{i.batch_name} <small>· {i.supplier?.store_name??'Chưa xác định'}</small></span><strong className={`mvp-hbar-val ${count>0?'has-err':''}`}>{hasRun?`${number(count)} dòng vi phạm`:'Chưa kiểm tra'}</strong></div><div className="mvp-hbar-track" aria-hidden="true"><span className={`mvp-hbar-fill ${count>0?'is-error':hasRun?'is-clean':'is-pending'}`} style={{width:`${w}%`}}/></div></div>})}</div></article></section><section className="panel"><div className="panel-heading"><h2>Đợt cần xử lý ({work.length} đợt)</h2></div>{!work.length?<p className="panel-pad">Không có đợt cần xử lý. Xem lịch sử trong Bộ dữ liệu.</p>:<div className="table-scroll"><table className="mvp-work-table"><thead><tr><th>Đợt / bộ dữ liệu</th><th>Chi nhánh</th><th>Dòng vi phạm</th><th>Tình trạng</th><th>Cập nhật</th><th>Tiếp theo</th></tr></thead><tbody>{work.map(i=><tr key={i.batch_id}><td data-label="Đợt / bộ dữ liệu">{i.batch_name}<small>{i.dataset_name}</small></td><td data-label="Chi nhánh">{i.supplier?.store_name??'Chưa xác định'}</td><td data-label="Dòng vi phạm" className="mvp-error-count">{i.run?number(i.run.error_row_count):'—'}</td><td data-label="Tình trạng"><StatusPill state={qualityOf(i)} label={qualityLabels[qualityOf(i)]}/></td><td data-label="Cập nhật"><time title="Lần nhập CSV hoặc kiểm tra gần nhất" dateTime={updatedAt(i)}>{date(updatedAt(i))}</time></td><td data-label="Tiếp theo"><a className="button button-secondary" href={batchHref(i.dataset_id,i.batch_id,!i.current_version?'intake':!i.active_rule_count?'rules':'results')}>{next(i)}</a></td></tr>)}</tbody></table></div>}</section></>)}</>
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
 const [creating,setCreating]=useState(false),[editing,setEditing]=useState(false),batches=useLoad(async signal=>{const items=await allPages<import('../api/datasets').DataBatchItem>(`/api/datasets/${dataset.id}/batches`,signal);return {items,total:items.length}},[dataset])
 const fields=new URLSearchParams(location.hash.split('?')[1]).get('tab')==='fields'
 const batchTotal=batches.data?.total??dataset.batch_summaries?.length??dataset.batch_count??0
 return <>
  <nav className="mvp-breadcrumb" aria-label="Điều hướng phân cấp">
   <a href="#/datasets">Bộ dữ liệu</a>
   <ChevronRight size={14} aria-hidden="true"/>
   <strong aria-current="page">{dataset.name}</strong>
  </nav>
  <PageTitle title={dataset.name} description={dataset.description??'Các đợt dữ liệu của chi nhánh.'} action={manage&&!fields&&<Button tone="primary" onClick={()=>setCreating(true)}>Tạo đợt dữ liệu</Button>}/>
  <section className="panel mvp-context-summary" aria-label="Tóm tắt bộ dữ liệu"><div className="mvp-context-item"><small>Owner phụ trách</small><p>Owner: <strong>{dataset.owner_username??'Chưa chọn Owner'}</strong></p></div><div className="mvp-context-item"><small>Số trường từ điển</small><p><strong>{number(dataset.columns.length)}</strong> trường</p></div><div className="mvp-context-item"><small>Tổng số đợt tiếp nhận</small><p><strong>{number(batchTotal)}</strong> đợt</p></div>{manage&&<div className="mvp-context-action"><Button onClick={()=>setEditing(true)}>Sửa bộ dữ liệu</Button></div>}</section>
  <nav className="batch-tabs" aria-label="Nội dung bộ dữ liệu"><a href={`#/datasets/${dataset.id}/batches`} aria-current={!fields?'page':undefined}>Các đợt dữ liệu</a><a href={`#/datasets/${dataset.id}/batches?tab=fields`} aria-current={fields?'page':undefined}>Trường</a></nav>
  <LoadState loading={batches.loading} error={batches.error} retry={batches.reload}/>
  {fields?<DatasetFields dataset={dataset} batches={batches.data?.items??[]} manage={manage} changed={changed}/>:batches.data&&<section className="panel">{!batches.data.items.length?<Empty title="Chưa có đợt dữ liệu" text="Tạo đợt bằng tên và chi nhánh; không cần khai báo lại bộ dữ liệu mỗi lần nhận file."/>:<div className="table-scroll"><table className="mvp-batches-table"><thead><tr><th>Đợt dữ liệu</th><th>Chi nhánh</th><th>Phiên bản hiện hành</th><th>Số bản ghi</th><th>Dòng vi phạm</th><th>Tình trạng</th><th>Cập nhật</th><th>Thao tác</th></tr></thead><tbody>{batches.data.items.map(b=>{const info=batchItemState(dataset,b);return <tr key={b.id}><td data-label="Đợt dữ liệu"><a href={batchHref(dataset.id,b.id,info.action.tab)}><strong>{b.name}</strong></a></td><td data-label="Chi nhánh">{b.supplier?.store_name??'Chưa xác định'}</td><td data-label="Phiên bản hiện hành">{info.curVer?`v${info.curVer.version_number}`:'Chưa có'}</td><td data-label="Số bản ghi">{info.curVer?number(info.curVer.row_count):'—'}</td><td data-label="Dòng vi phạm" className="mvp-error-count">{info.latestRun&&info.latestRun.status==='completed'&&info.latestRun.error_row_count!=null?number(info.latestRun.error_row_count):'—'}</td><td data-label="Tình trạng"><StatusPill state={info.state} label={qualityLabels[info.state]??'Chưa kiểm tra'}/></td><td data-label="Cập nhật"><time dateTime={info.updated}>{date(info.updated)}</time></td><td data-label="Thao tác" className="mvp-batch-action-cell"><a className="button button-secondary" href={batchHref(dataset.id,b.id,info.action.tab)}>{info.action.label}</a></td></tr>})}</tbody></table></div>}</section>}
  {creating&&<Create kind="batch" datasetId={dataset.id} close={()=>setCreating(false)} saved={id=>{changed();location.hash=batchHref(dataset.id,id,'intake')}}/>}{editing&&<Create kind="dataset" initial={dataset} close={()=>setEditing(false)} saved={changed}/>}
 </>
}

function Create({kind,datasetId,close,saved,initial}:{initial?:CatalogEntry;kind:'dataset'|'batch'|'branch';datasetId?:number;close:()=>void;saved:(id:number)=>void}){
 const [name,setName]=useState(initial?.name??''),[description,setDescription]=useState(initial?.description??''),[owner,setOwner]=useState(String(initial?.owner_user_id??'')),[code,setCode]=useState(''),[store,setStore]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),lock=useRef(false)
 const sources=useLoad(signal=>kind==='batch'?request<Sources>('/api/suppliers',signal):Promise.resolve(null),[kind]),guard=useFormGuard(name!==(initial?.name??'')||description!==(initial?.description??'')||owner!==String(initial?.owner_user_id??'')||!!code||!!store,busy,close)
 async function save(e:React.FormEvent){e.preventDefault();if(lock.current)return;lock.current=true;setBusy(true);setError('');try{const r=kind==='dataset'?(initial?await write(`/api/datasets/${initial.id}`,{name:name.trim(),description:description.trim()||null,owner_user_id:owner?Number(owner):null},'PATCH'):await createDataset({name:name.trim(),description:description.trim()||undefined,owner_user_id:owner?Number(owner):null})):kind==='batch'?await createBatch(datasetId!,{name:name.trim(),store_id:Number(store),copy_template_rules:false}):await write('/api/branches',{code,name});guard.markSaved();close();saved(r.id)}catch(e){setError(e instanceof Error?e.message:'Chưa lưu được.')}finally{lock.current=false;setBusy(false)}}
 return <Dialog title={kind==='dataset'?(initial?'Sửa bộ dữ liệu':'Tạo bộ dữ liệu'):kind==='batch'?'Tạo đợt dữ liệu':'Thêm chi nhánh'} onClose={guard.close} busy={busy}><form className="form-stack" onSubmit={save}>{error&&<Notice kind="error">{error}</Notice>}<fieldset className="form-stack" disabled={busy}><Field label={kind==='dataset'?'Tên bộ dữ liệu':kind==='batch'?'Tên đợt dữ liệu':'Tên chi nhánh'} required><input required maxLength={200} value={name} onChange={e=>setName(e.target.value)}/></Field>{kind==='dataset'&&<><Field label="Mô tả ngắn"><textarea maxLength={2000} value={description} onChange={e=>setDescription(e.target.value)}/></Field><OwnerSelect value={owner} change={setOwner}/></>}{kind==='branch'&&<Field label="Mã chi nhánh" required><input required maxLength={50} value={code} onChange={e=>setCode(e.target.value)}/></Field>}{kind==='batch'&&<><LoadState loading={sources.loading} error={sources.error} retry={sources.reload}/><Field label="Chi nhánh" required><select required value={store} onChange={e=>setStore(e.target.value)}><option value="">Chọn chi nhánh</option>{sources.data?.stores.filter(s=>s.store_active&&s.brand_active).map(s=><option key={s.store_id} value={s.store_id}>{s.store_code} · {s.store_name}</option>)}</select></Field><p className="helper-text">Tên đợt đủ diễn đạt lần tiếp nhận; không bắt buộc nhập kỳ.</p></>}<div className="dialog-footer"><Button onClick={guard.close}>Hủy</Button><Button tone="primary" type="submit" disabled={busy||!name.trim()||(kind==='batch'&&!store)}>Lưu {kind==='dataset'?'bộ dữ liệu':kind==='batch'?'đợt dữ liệu':'chi nhánh'}</Button></div></fieldset></form></Dialog>
}

function Branches(){const load=useLoad(signal=>request<Sources>('/api/suppliers',signal),[]),[create,setCreate]=useState(false);return <><PageTitle title="Chi nhánh" description="Đơn vị cung cấp CSV." action={<Button tone="primary" onClick={()=>setCreate(true)}>Thêm chi nhánh</Button>}/><LoadState loading={load.loading} error={load.error} retry={load.reload}/><section className="panel table-scroll"><table><thead><tr><th>Mã</th><th>Chi nhánh</th><th>Trạng thái</th></tr></thead><tbody>{load.data?.stores.map(s=><tr key={s.store_id}><td>{s.store_code}</td><td>{s.store_name}</td><td><StatusPill state={s.store_active?'PASSED':'UNCHECKED'} label={s.store_active?'Hoạt động':'Ngưng hoạt động'}/></td></tr>)}</tbody></table>{load.data&&!load.data.stores.length&&<p className="panel-pad">Chưa có chi nhánh.</p>}</section>{create&&<Create kind="branch" close={()=>setCreate(false)} saved={load.reload}/>}</>}

function Batch({dataset,batchId,explicitRun,role,userId,routeKey,changed}:{dataset:CatalogEntry;batchId:number;explicitRun?:number;role:string;userId:number;routeKey:string;changed:()=>void}){
 const batch=useLoad(signal=>getBatch(dataset.id,batchId,signal),[dataset.id,batchId,dataset],true),rules=useLoad(signal=>getRules(dataset.id,signal,batchId),[dataset,batchId]),[upload,setUpload]=useState(false),[runVersion,setRunVersion]=useState(0),uploaded=useRef(false),compareSelection=useRef('')
 useEffect(()=>{setUpload(false);setRunVersion(0)},[routeKey])
 const b=batch.data,current=b?.versions.find(v=>v.is_current),latest=current?.latest_run,query=new URLSearchParams(location.hash.split('?')[1]),tab=explicitRun?'results':query.get('tab')??(!current?'intake':!rules.data?.some(r=>r.is_active)?'rules':'results')
 if(tab==='compare'&&(query.has('a')||query.has('b')))compareSelection.current=['a','b'].filter(k=>query.has(k)).map(k=>k+'='+encodeURIComponent(query.get(k)!)).join('&')
 const runId=explicitRun||Number(query.get('run_id'))||latest?.run_id,detail=useLoad(signal=>runId?getRun(dataset.id,runId,signal):Promise.resolve(null),[dataset.id,runId])
 const active=rules.data?.filter(r=>r.is_active).length??0,manage=role==='admin'||role==='data_steward',canOperate=canOperateDataset(role,userId,dataset.owner_user_id),showOperate=manage||role==='data_owner'
 function refresh(){batch.reload();rules.reload();changed()}
 const setTab=(t:string,run?:number)=>{location.hash=batchHref(dataset.id,batchId,t)+(t==='compare'&&compareSelection.current?'&'+compareSelection.current:'')+(run?'&run_id='+run:'')}
 const batchState=!current?'NO_FILE':!latest?'UNCHECKED':latest.status==='running'?'RUNNING':latest.status==='failed'?'FAILED':latest.rules_changed?'STALE':(latest.error_row_count??0)>0?'HAS_ERRORS':'PASSED'
 const primaryAction=!current
  ?{label:'Nộp CSV đầu tiên',disabled:false,click:()=>setUpload(true)}
  :!latest||latest.status==='failed'||latest.rules_changed
  ?{label:'Chạy kiểm tra',disabled:!active&&tab==='rules',click:()=>{if(!active)setTab('rules');else setRunVersion(current.id)}}
  :{label:'Nộp bản đã sửa',disabled:false,click:()=>setUpload(true)}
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
    <div className="mvp-strip-main">
     <div className="mvp-strip-heading">
      <h1>{b.name}</h1>
      <StatusPill state={batchState} label={qualityLabels[batchState]??'Chưa kiểm tra'}/>
     </div>
     <div className="mvp-strip-items">
      <div className="mvp-strip-item"><small>Chi nhánh</small><strong>{b.supplier?.store_name??'Chưa xác định'}</strong></div>
      <div className="mvp-strip-item"><small>Owner</small><strong>{dataset.owner_username??'Chưa chọn Owner'}</strong></div>
      <div className="mvp-strip-item"><small>Phiên bản hiện hành</small><strong>{current?`Phiên bản hiện hành: v${current.version_number} · ${current.original_filename} (${number(current.row_count)} bản ghi)`:'Chưa tiếp nhận CSV'}</strong></div>
      <div className="mvp-strip-item"><small>Quy tắc đang bật</small><strong>{number(active)} quy tắc</strong></div>
     </div>
    </div>
    {current&&!latest&&<Notice>Bản hiện hành chưa được kiểm tra; không dùng kết quả phiên bản trước.</Notice>}
    {latest?.rules_changed&&<Notice kind="warning">Quy tắc đã thay đổi. Cần kiểm tra lại bản hiện hành; kết quả lịch sử giữ nguyên.</Notice>}
   </section>
   <div className="mvp-batch-toolbar">
    <nav className="batch-tabs" aria-label="Công việc trong đợt">{[['intake','Phiên bản'],['rules','Quy tắc'],['results','Kết quả'],['compare','So sánh']].map(([id,label])=><a href={batchHref(dataset.id,batchId,id)+(id==='compare'&&compareSelection.current?'&'+compareSelection.current:'')} key={id} aria-current={tab===id?'page':undefined}>{label}</a>)}</nav>
    {showOperate&&<div className="mvp-toolbar-action"><Button tone="primary" disabled={rules.loading||!canOperate||primaryAction.disabled} title={!canOperate?ownerScopeMessage:primaryAction.disabled?'Hãy bật ít nhất 1 quy tắc trước khi chạy kiểm tra.':undefined} onClick={primaryAction.click}>{primaryAction.label}</Button></div>}
   </div>
   <div key={tab+':'+(runId??0)} className="mvp-tab-transition form-stack">
    {tab==='intake'&&<section className="panel"><div className="panel-heading"><h2>Các phiên bản CSV</h2>{current&&showOperate&&primaryAction.label!=='Nộp bản đã sửa'&&<Button tone="secondary" disabled={!canOperate} title={!canOperate?ownerScopeMessage:undefined} onClick={()=>setUpload(true)}>Nộp bản đã sửa</Button>}</div><div className="table-scroll"><table><thead><tr><th>Phiên bản</th><th>File</th><th>Bản ghi</th><th></th></tr></thead><tbody>{b.versions.map(v=><tr key={v.id}><td><StatusPill state={v.is_current?'PASSED':'UNCHECKED'} label={`v${v.version_number} · ${v.is_current?'Hiện hành':'Lịch sử'}`}/></td><td>{v.original_filename}</td><td>{number(v.row_count)}</td><td><div className="button-row">{showOperate&&<Button disabled={!canOperate||!active||rules.loading} title={!canOperate?ownerScopeMessage:undefined} onClick={()=>setRunVersion(v.id)}>Kiểm tra v{v.version_number}</Button>}{v.latest_run&&<Button onClick={()=>setTab('results',v.latest_run!.run_id)}>Kết quả</Button>}</div></td></tr>)}</tbody></table></div></section>}
    {tab==='rules'&&<RuleList datasets={[dataset]} batchId={batchId} embedded minimal readOnly={!manage} hideActions={role==='viewer'} changed={refresh}/>}
    {tab==='results'&&<><LoadState loading={detail.loading} error={detail.error} retry={detail.reload}/>{detail.data?<><section className="panel panel-pad batch-result-summary"><div className="mvp-result-context-bar"><div className="mvp-result-context-title"><h2>Đang xem kết quả: {runLabel(detail.data)} · Phiên bản {detail.data.version_number}</h2><p>{detail.data.is_current?'Phiên bản hiện hành':'Phiên bản lịch sử'} · {date(detail.data.started_at)}</p></div><div className="mvp-result-context-badges">{current&&<span className="mvp-current-version-pill">Phiên bản hiện hành: v{current.version_number}</span>}<QualityBadge run={detail.data}/></div></div>{!detail.data.is_current&&current&&<Notice kind="warning" action={latest&&<Button onClick={()=>setTab('results',latest.run_id)}>Xem kết quả v{current.version_number}</Button>}><strong>Đang xem kết quả: {runLabel(detail.data)} · Phiên bản {detail.data.version_number}</strong> (bản lịch sử). Nhãn tách biệt: <strong>Phiên bản hiện hành: v{current.version_number}</strong>.</Notice>}{detail.data.status==='completed'&&<p>{resultText(detail.data.total_rows!,detail.data.error_row_count!,detail.data.violation_count!,'dòng vi phạm')}</p>}{detail.data.rules_changed&&<Notice kind="warning">Kết quả dùng bộ quy tắc cũ; không đưa vào KPI hiện tại.</Notice>}{detail.data.status==='failed'&&<Notice kind="error">Lần kiểm tra thất bại; chưa thể kết luận chất lượng. Kết quả cũ được giữ lại.</Notice>}<details className="result-disclosure"><summary>Thông tin truy vết</summary><p>Mã hệ thống lần kiểm tra: #{detail.data.run_id} · Mã phiên bản: {detail.data.version_id}</p></details></section>{detail.data.status==='completed'&&<ViolationList key={detail.data.run_id} dataset={dataset} run={detail.data} minimal userRole={role} userId={userId}/>}</>:!detail.loading&&<Empty title="Chưa có lần kiểm tra" text="Nộp CSV, thiết lập quy tắc rồi kiểm tra bản hiện hành."/>}</>}
    {tab==='compare'&&<Compare dataset={dataset} batchId={batchId}/>}
    {tab==='results'&&<details className="panel result-disclosure run-history"><summary>Lịch sử lần kiểm tra</summary><div className="table-scroll"><table><thead><tr><th>Lần kiểm tra</th><th>Phiên bản</th><th>Kết quả</th></tr></thead><tbody>{dataset.runs.filter(r=>r.batch_id===batchId).map(r=><tr key={r.run_id}><td><a href={batchHref(dataset.id,batchId,'results')+'&run_id='+r.run_id}>Xem {runLabel(r).toLocaleLowerCase('vi')}</a></td><td>Phiên bản {r.version_number}{current&&r.version_number===current.version_number?' (Hiện hành)':''}</td><td>{r.status==='completed'?resultText(r.total_rows!,r.error_row_count!,r.violation_count!,'dòng vi phạm'):r.status==='failed'?'Lỗi kỹ thuật':'Đang kiểm tra'}</td></tr>)}</tbody></table></div></details>}
   </div>
   {upload&&<UploadDialog minimal dataset={dataset} batch={b} onSaved={()=>{uploaded.current=true}} onClose={()=>{setUpload(false);if(uploaded.current){uploaded.current=false;refresh()}}} next={(_ds,next,_batch,version)=>{if(next==='run'&&version)setRunVersion(version);else setTab('rules')}}/>}
   {runVersion>0&&<RunDialog datasets={[dataset]} datasetId={dataset.id} versionId={runVersion} onClose={()=>setRunVersion(0)} started={(_ds,run)=>{refresh();setTab('results',run)}}/>}
  </>}
 </>
}

function Compare({dataset,batchId}:{dataset:CatalogEntry;batchId:number}){
 const runs=useLoad(signal=>allPages<import('../api/runs').RunSummary>(`/api/datasets/${dataset.id}/runs?batch_id=${batchId}`,signal),[dataset.id,batchId])
 const completed=(runs.data??[]).filter(r=>r.batch_id===batchId&&r.status==='completed').sort((a,b)=>b.run_id-a.run_id),q=new URLSearchParams(location.hash.split('?')[1]),a=Number(q.get('a'))||(q.has('a')?0:completed[1]?.run_id??0),b=Number(q.get('b'))||(q.has('b')?0:completed[0]?.run_id??0)
 const valid=completed.some(r=>r.run_id===a)&&completed.some(r=>r.run_id===b)
 const comparison=useLoad(signal=>valid?fetchRunComparison(dataset.id,a,b,signal):Promise.resolve(null),[dataset.id,a,b,valid]),result=comparison.data
 function choose(side:'a'|'b',value:string){const next=new URLSearchParams({tab:'compare',a:String(a),b:String(b)});next.set(side,value);location.hash=`#/datasets/${dataset.id}/batches/${batchId}?${next}`}
 return <section className="panel panel-pad"><h2>So sánh chất lượng</h2><LoadState loading={runs.loading} error={runs.error} retry={runs.reload}/><p>Chênh lệch tổng không chứng minh lỗi cụ thể đã được khắc phục.</p><div className="filter-bar">{(['a','b'] as const).map(side=><Field key={side} label={side==='a'?'A · Lần kiểm tra trước':'B · Lần kiểm tra sau'}><select value={side==='a'?a:b} onChange={e=>choose(side,e.target.value)}><option value={0}>Chọn lần kiểm tra</option>{completed.map(r=><option key={r.run_id} value={r.run_id}>{runLabel(r)} · Phiên bản {r.version_number}</option>)}</select></Field>)}</div><LoadState loading={comparison.loading} error={comparison.error} retry={comparison.reload}/>{!valid&&<p>Cần hai lần kiểm tra hoàn tất trong đợt để so sánh.</p>}{result&&<>{result.comparable?<p className="mvp-comparable-ok">Cùng điều kiện kiểm tra</p>:<div className="mvp-warning-callout" role="status"><AlertTriangle size={19} aria-hidden="true"/><div><strong>Cảnh báo khác điều kiện kiểm tra</strong><p>Khác quy tắc, cấu trúc hoặc điều kiện kiểm tra; không kết luận cải thiện.</p></div></div>}<div className="table-scroll"><table><thead><tr><th>Chỉ số</th><th>A · {runLabel(result.a)} · Phiên bản {result.a.version.version_number}</th><th>B · {runLabel(result.b)} · Phiên bản {result.b.version.version_number}</th><th>Chênh lệch B − A</th></tr></thead><tbody>{[['Bản ghi',result.a.total_rows,result.b.total_rows,result.delta?.total_rows],['Dòng vi phạm',result.a.error_row_count,result.b.error_row_count,result.delta?.error_row_count],['Lượt vi phạm',result.a.violation_count,result.b.violation_count,result.delta?.violation_count]].map(([label,left,right,delta])=><tr key={label}><td>{label}</td><td>{left}</td><td>{right}</td><td>{result.comparable?delta:'Không áp dụng'}</td></tr>)}</tbody></table></div><details className="result-disclosure"><summary>Thông tin truy vết</summary><p>Mã hệ thống: A #{result.a.run_id} · B #{result.b.run_id}</p></details></>}</section>
}

function OwnerSelect({value,change}:{value:string;change:(s:string)=>void}){
 const owners=useLoad(signal=>request<{id:number;username:string}[]>('/api/owners',signal),[])
 return <><LoadState loading={owners.loading} error={owners.error} retry={owners.reload}/><Field label="Owner"><select aria-label="Owner" value={value} onChange={e=>change(e.target.value)} disabled={owners.loading||!!owners.error}><option value="">Chưa chọn Owner</option>{owners.data?.map(o=><option value={o.id} key={o.id}>{o.username}</option>)}</select></Field></>
}
