import {useEffect,useRef,useState} from 'react'
import {businessFetch} from '../api/business'
import {Button,Dialog,Field,Notice,date,useFormGuard} from './ui'
import {activeReasonDraft,clearReasonDraft,readReasonDraft,writeReasonDraft,type DraftScope,type ReasonAction} from './handlingDraft'
import {canOperateBatch,ownerScopeMessage} from './ownership'
export type Handling={id:number;violation_id:number;status:string;revision:number;assignee_id:number;assignee_name:string;claimed_at:string;events:{id:number;action:string;from_status:string;to_status:string;actor_label:string;note:string;created_at:string}[]}
export const handlingLabels:Record<string,string>={OPEN:'Chưa xử lý',IN_PROGRESS:'Đang xử lý',PENDING_RECHECK:'Đã báo sửa · Chờ xác minh',RESOLVED:'Đã đóng thủ công'}
const labels=handlingLabels

export default function ManualHandling({datasetId,runId,violationId,state,role,userId,ownerId,loading,error,reload,inDrawer=false,initialAction='',initialHistory=false,onOpenDrawer}:{datasetId:number;runId:number;violationId:number;state?:Handling;role?:string;userId?:number;ownerId?:number|null;loading:boolean;error:string;reload:()=>void;inDrawer?:boolean;initialAction?:ReasonAction|'';initialHistory?:boolean;onOpenDrawer?:(view:'detail'|'history'|ReasonAction)=>void}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[action,setAction]=useState<ReasonAction|''>(initialAction),[history,setHistory]=useState(initialHistory);const lock=useRef(false)
 const supervisor=role==='admin'||role==='data_steward',writer=supervisor||role==='data_owner'
 const scopeAllowed=canOperateBatch(role??'',userId,ownerId)
 const scope:DraftScope={userId:userId??0,datasetId,runId,violationId}
 useEffect(()=>{if(initialAction)setAction(initialAction)},[initialAction])
 useEffect(()=>{if(initialHistory)setHistory(true)},[initialHistory])
 useEffect(()=>{
  if(!supervisor||loading||error||state?.status!=='PENDING_RECHECK')return
  const draft=activeReasonDraft({userId:userId??0,datasetId,runId,violationId})
  if(draft){
   if(inDrawer||!onOpenDrawer)setAction(draft.action)
  }
 },[supervisor,loading,error,state?.status,userId,datasetId,runId,violationId,inDrawer,onOpenDrawer])
 const base=`/api/datasets/${datasetId}/runs/${runId}/violations/${violationId}/handling`
 async function send(status?:string,note=''){
  if(loading||error||lock.current||!scopeAllowed)return false;lock.current=true;setBusy(true);setMessage('')
  try{await businessFetch(base+(status?'/status':'/claim'),{method:status?'PATCH':'POST',headers:{'Content-Type':'application/json'},...(status?{body:JSON.stringify({status,note,expected_revision:state!.revision})}:{})},async r=>{const d=await r.json();if(!r.ok)throw Error(d.error?.message??'Không cập nhật được trạng thái xử lý.')});reload();return true}catch(e){setMessage(e instanceof Error?e.message:'Không cập nhật được trạng thái xử lý.');reload();return false}finally{lock.current=false;setBusy(false)}
 }
 function triggerReason(nextAction:ReasonAction){
  if(!inDrawer&&onOpenDrawer){onOpenDrawer(nextAction);return}
  setAction(nextAction)
 }
 function triggerHistory(){
  if(!inDrawer&&onOpenDrawer){onOpenDrawer('history');return}
  setHistory(v=>!v)
 }
 if(loading||error)return <div className="form-stack mvp-handling-box" role="status">
  {loading?'Đang tải trạng thái…':<><strong>Trạng thái xử lý · Chưa xác định</strong><Button onClick={reload}>Thử lại trạng thái</Button></>}
 </div>
 return <div className="form-stack mvp-handling-box" data-handling-violation={violationId}>
  <div className="mvp-handling-status-line">
   <strong>{labels[state?.status??'OPEN']}</strong>
   {state&&<small>Người nhận: {state.assignee_name} · {date(state.claimed_at)}</small>}
  </div>
  {message&&<Notice kind="error">{message}</Notice>}
  <div className="button-row mvp-handling-actions">
   {!state&&!loading&&!error&&writer&&<Button disabled={busy||!scopeAllowed} title={!scopeAllowed?ownerScopeMessage:undefined} onClick={async()=>{if(!inDrawer&&onOpenDrawer)onOpenDrawer('detail');await send()}}>Nhận xử lý</Button>}
   {state?.status==='IN_PROGRESS'&&writer&&(supervisor||state.assignee_id===userId)&&<Button disabled={busy||!scopeAllowed} title={!scopeAllowed?ownerScopeMessage:undefined} onClick={async()=>{if(!inDrawer&&onOpenDrawer)onOpenDrawer('detail');await send('PENDING_RECHECK')}}>Báo đã sửa</Button>}
   {state?.status==='PENDING_RECHECK'&&supervisor&&<><Button onClick={()=>triggerReason('RESOLVED')}>Đóng lỗi</Button><Button onClick={()=>triggerReason('IN_PROGRESS')}>Trả lại xử lý</Button></>}
   {state&&<Button tone="ghost" onClick={triggerHistory}>{inDrawer&&history?'Ẩn lịch sử xử lý':'Lịch sử xử lý'}</Button>}
  </div>
  {state?.status==='IN_PROGRESS'&&writer&&<small>Sửa dữ liệu bên ngoài rồi báo đã sửa. Đây là lỗi của lần kiểm tra đang xem.</small>}
  {state?.status==='PENDING_RECHECK'&&<small>Chờ Data Steward xác minh; chưa được coi là đã khắc phục.</small>}
  {state?.status==='RESOLVED'&&<small>Đóng theo xác minh thủ công, không thay kết quả kiểm tra gốc.</small>}
  {inDrawer&&action&&supervisor&&state?.status==='PENDING_RECHECK'&&<ReasonInline key={action} scope={scope} action={action} close={()=>setAction('')} busy={busy} save={async note=>{const ok=await send(action,note);return ok}}/>}
  {!inDrawer&&action&&supervisor&&state?.status==='PENDING_RECHECK'&&<Reason scope={scope} action={action} close={()=>setAction('')} busy={busy} save={async note=>{const ok=await send(action,note);return ok}}/>}
  {inDrawer&&state&&(history||state.events.length>0)&&<section className="mvp-drawer-history" aria-label="Lịch sử xử lý lỗi"><h4>Lịch sử xử lý lỗi ({state.events.length})</h4><div className="manual-handling-history">{state.events.map(e=><article key={e.id}><strong>{labels[e.from_status]??e.from_status} → {labels[e.to_status]??e.to_status}</strong><p>{e.actor_label} · {date(e.created_at)}</p><p>{e.note||'Không có ghi chú thêm.'}</p></article>)}</div></section>}
  {!inDrawer&&history&&state&&<Dialog title="Lịch sử xử lý lỗi" onClose={()=>setHistory(false)}><div className="manual-handling-history">{state.events.map(e=><article key={e.id}><strong>{labels[e.from_status]} → {labels[e.to_status]}</strong><p>{e.actor_label} · {date(e.created_at)}</p><p>{e.note||'Không có ghi chú thêm.'}</p></article>)}</div></Dialog>}
 </div>
}

function ReasonInline({scope,action,close,busy,save}:{scope:DraftScope;action:ReasonAction;close:()=>void;busy:boolean;save:(s:string)=>Promise<boolean>}){
 const [draft]=useState(()=>readReasonDraft(scope)),[note,setNote]=useState(()=>draft?.action===action?draft.note:''),[storageError,setStorageError]=useState(false)
 function discard(){clearReasonDraft(scope);close()}
 const guard=useFormGuard(!!note,busy,discard)
 async function submit(e:React.FormEvent){e.preventDefault();if(await save(note)){clearReasonDraft(scope);guard.markSaved();close()}}
 function change(val:string){setNote(val);setStorageError(!writeReasonDraft(scope,{action,note:val}))}
 return <form onSubmit={submit} className="form-stack mvp-drawer-reason-form">
  <h4>{action==='RESOLVED'?'Đóng lỗi sau xác minh':'Trả lại xử lý'}</h4>
  <p className="helper-text">{action==='RESOLVED'?'Xác minh thủ công và ghi bằng chứng/ghi chú. Thao tác này không sửa kết quả kiểm tra hoặc ghép lỗi với phiên bản khác.':'Ghi rõ lý do cần tiếp tục sửa dữ liệu.'}</p>
  {draft?.action===action&&<Notice>Đã khôi phục bản nháp của lỗi này. Nội dung chưa được gửi.</Notice>}
  {storageError&&<Notice kind="warning">Không lưu được bản nháp trong trình duyệt. Hãy sao chép nội dung trước khi đăng nhập lại.</Notice>}
  <Field label={action==='RESOLVED'?'Lý do và bằng chứng/ghi chú xác minh':'Lý do trả lại'} required><textarea required rows={3} value={note} onChange={e=>change(e.target.value)}/></Field>
  <div className="button-row"><Button disabled={busy} onClick={()=>{void guard.close()}}>Hủy</Button><Button tone="primary" type="submit" disabled={busy||!note.trim()}>{action==='RESOLVED'?'Xác nhận đóng lỗi':'Trả về đang xử lý'}</Button></div>
 </form>
}

function Reason({scope,action,close,busy,save}:{scope:DraftScope;action:ReasonAction;close:()=>void;busy:boolean;save:(s:string)=>Promise<boolean>}){
 const [draft]=useState(()=>readReasonDraft(scope)),[note,setNote]=useState(()=>draft?.action===action?draft.note:''),[storageError,setStorageError]=useState(false)
 function discard(){clearReasonDraft(scope);close()}
 const guard=useFormGuard(!!note,busy,discard)
 async function submit(e:React.FormEvent){e.preventDefault();if(await save(note)){clearReasonDraft(scope);guard.markSaved();close()}}
 function change(note:string){setNote(note);setStorageError(!writeReasonDraft(scope,{action,note}))}
 return <Dialog title={action==='RESOLVED'?'Đóng lỗi sau xác minh':'Trả lại xử lý'} onClose={guard.close} busy={busy}><form onSubmit={submit} className="form-stack"><p>{action==='RESOLVED'?'Xác minh thủ công và ghi bằng chứng/ghi chú. Thao tác này không sửa kết quả kiểm tra hoặc ghép lỗi với phiên bản khác.':'Ghi rõ lý do cần tiếp tục sửa dữ liệu.'}</p>{draft?.action===action&&<Notice>Đã khôi phục bản nháp của lỗi này. Nội dung chưa được gửi.</Notice>}{storageError&&<Notice kind="warning">Không lưu được bản nháp trong trình duyệt. Hãy sao chép nội dung trước khi đăng nhập lại.</Notice>}<Field label={action==='RESOLVED'?'Lý do và bằng chứng/ghi chú xác minh':'Lý do trả lại'} required><textarea required value={note} onChange={e=>change(e.target.value)}/></Field><div className="dialog-footer"><Button disabled={busy} onClick={guard.close}>Hủy</Button><Button tone="primary" type="submit" disabled={busy||!note.trim()}>{action==='RESOLVED'?'Xác nhận đóng lỗi':'Trả về đang xử lý'}</Button></div></form></Dialog>
}
