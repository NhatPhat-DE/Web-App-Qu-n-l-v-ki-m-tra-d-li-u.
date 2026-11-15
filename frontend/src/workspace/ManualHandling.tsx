import {useEffect,useRef,useState} from 'react'
import {businessFetch} from '../api/business'
import {Button,Dialog,Field,Notice,date,useFormGuard} from './ui'
import {activeReasonDraft,clearReasonDraft,readReasonDraft,writeReasonDraft,type DraftScope,type ReasonAction} from './handlingDraft'
import {canOperateDataset,ownerScopeMessage} from './ownership'
export type Handling={id:number;violation_id:number;status:string;revision:number;assignee_id:number;assignee_name:string;claimed_at:string;events:{id:number;action:string;from_status:string;to_status:string;actor_label:string;note:string;created_at:string}[]}
const labels:Record<string,string>={OPEN:'Chưa xử lý',IN_PROGRESS:'Đang xử lý',PENDING_RECHECK:'Đã báo sửa · Chờ xác minh',RESOLVED:'Đã đóng thủ công'}
export default function ManualHandling({datasetId,runId,violationId,state,role,userId,ownerId,loading,error,reload}:{datasetId:number;runId:number;violationId:number;state?:Handling;role?:string;userId?:number;ownerId?:number|null;loading:boolean;error:string;reload:()=>void}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[action,setAction]=useState<ReasonAction|''>(''),[history,setHistory]=useState(false);const lock=useRef(false)
 const supervisor=role==='admin'||role==='data_steward',writer=supervisor||role==='data_owner'
 const scopeAllowed=canOperateDataset(role??'',userId,ownerId)
 const scope:DraftScope={userId:userId??0,datasetId,runId,violationId}
 useEffect(()=>{
  if(!supervisor||loading||error||state?.status!=='PENDING_RECHECK')return
  const draft=activeReasonDraft({userId:userId??0,datasetId,runId,violationId})
  if(draft)setAction(draft.action)
 },[supervisor,loading,error,state?.status,userId,datasetId,runId,violationId])
 const base=`/api/datasets/${datasetId}/runs/${runId}/violations/${violationId}/handling`
 async function send(status?:string,note=''){
  if(lock.current||!scopeAllowed)return false;lock.current=true;setBusy(true);setMessage('')
  try{await businessFetch(base+(status?'/status':'/claim'),{method:status?'PATCH':'POST',headers:{'Content-Type':'application/json'},...(status?{body:JSON.stringify({status,note,expected_revision:state!.revision})}:{})},async r=>{const d=await r.json();if(!r.ok)throw Error(d.error?.message??'Không cập nhật được trạng thái xử lý.')});reload();return true}catch(e){setMessage(e instanceof Error?e.message:'Không cập nhật được trạng thái xử lý.');reload();return false}finally{lock.current=false;setBusy(false)}
 }
 return <div className="form-stack" data-handling-violation={violationId}><strong>{loading?'Đang tải trạng thái':error?'Chưa xác định trạng thái':labels[state?.status??'OPEN']}</strong>{state&&<small>Người nhận: {state.assignee_name} · {date(state.claimed_at)}</small>}{message&&<Notice kind="error">{message}</Notice>}{!state&&!loading&&!error&&writer&&<Button disabled={busy||!scopeAllowed} title={!scopeAllowed?ownerScopeMessage:undefined} onClick={()=>void send()}>Nhận xử lý</Button>}{state?.status==='IN_PROGRESS'&&writer&&(supervisor||state.assignee_id===userId)&&<Button disabled={busy||!scopeAllowed} title={!scopeAllowed?ownerScopeMessage:undefined} onClick={()=>void send('PENDING_RECHECK')}>Báo đã sửa</Button>}{state?.status==='IN_PROGRESS'&&<small>Sửa dữ liệu bên ngoài rồi báo đã sửa. Đây là lỗi của lần kiểm tra đang xem.</small>}{state?.status==='PENDING_RECHECK'&&<><small>Chờ Data Steward xác minh; chưa được coi là đã khắc phục.</small>{supervisor&&<div className="button-row"><Button onClick={()=>setAction('RESOLVED')}>Đóng lỗi</Button><Button onClick={()=>setAction('IN_PROGRESS')}>Trả lại xử lý</Button></div>}</>}{state?.status==='RESOLVED'&&<small>Đóng theo xác minh thủ công, không thay kết quả kiểm tra gốc.</small>}{state&&<Button onClick={()=>setHistory(true)}>Lịch sử xử lý</Button>}{history&&state&&<Dialog title="Lịch sử xử lý lỗi" onClose={()=>setHistory(false)}><div className="manual-handling-history">{state.events.map(e=><article key={e.id}><strong>{labels[e.from_status]} → {labels[e.to_status]}</strong><p>{e.actor_label} · {date(e.created_at)}</p><p>{e.note||'Không có ghi chú thêm.'}</p></article>)}</div></Dialog>}{action&&<Reason scope={scope} action={action} close={()=>setAction('')} busy={busy} save={async note=>{const ok=await send(action,note);return ok}}/>}</div>
}
function Reason({scope,action,close,busy,save}:{scope:DraftScope;action:ReasonAction;close:()=>void;busy:boolean;save:(s:string)=>Promise<boolean>}){
 const [draft]=useState(()=>readReasonDraft(scope)),[note,setNote]=useState(()=>draft?.action===action?draft.note:''),[storageError,setStorageError]=useState(false)
 function discard(){clearReasonDraft(scope);close()}
 const guard=useFormGuard(!!note,busy,discard)
 async function submit(e:React.FormEvent){e.preventDefault();if(await save(note)){clearReasonDraft(scope);guard.markSaved();close()}}
 function change(note:string){setNote(note);setStorageError(!writeReasonDraft(scope,{action,note}))}
 return <Dialog title={action==='RESOLVED'?'Đóng lỗi sau xác minh':'Trả lại xử lý'} onClose={guard.close} busy={busy}><form onSubmit={submit} className="form-stack"><p>{action==='RESOLVED'?'Xác minh thủ công và ghi bằng chứng/ghi chú. Thao tác này không sửa kết quả kiểm tra hoặc ghép lỗi với phiên bản khác.':'Ghi rõ lý do cần tiếp tục sửa dữ liệu.'}</p>{draft?.action===action&&<Notice>Đã khôi phục bản nháp của lỗi này. Nội dung chưa được gửi.</Notice>}{storageError&&<Notice kind="warning">Không lưu được bản nháp trong trình duyệt. Hãy sao chép nội dung trước khi đăng nhập lại.</Notice>}<Field label={action==='RESOLVED'?'Lý do và bằng chứng/ghi chú xác minh':'Lý do trả lại'} required><textarea required value={note} onChange={e=>change(e.target.value)}/></Field><div className="dialog-footer"><Button disabled={busy} onClick={guard.close}>Hủy</Button><Button tone="primary" type="submit" disabled={busy||!note.trim()}>{action==='RESOLVED'?'Xác nhận đóng lỗi':'Trả về đang xử lý'}</Button></div></form></Dialog>
}
