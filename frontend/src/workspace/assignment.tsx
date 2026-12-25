import {useState} from 'react'
import {request} from './api'
import {businessFetch} from '../api/business'
import {patchBatch} from '../api/datasets'
import type {BatchDetail} from '../api/datasets'
import {Button,Dialog,Field,LoadState,Notice,useLoad,useFormGuard} from './ui'
import {confirmAction} from './confirmationState'
export type Responsible={id:number;username:string;display_name?:string|null}
export const responsibleLabel=(u:Responsible)=>`${u.display_name||'Chưa khai báo họ tên'} (${u.username})`
export function ResponsibleSelect({value,change,manager=false,required=false}:{value:string;change:(s:string)=>void;manager?:boolean;required?:boolean}){
 const users=useLoad(signal=>request<Responsible[]>(`/api/owners?kind=${manager?'catalog_manager':'data_owner'}`,signal),[manager])
 return <><LoadState loading={users.loading} error={users.error} retry={users.reload}/><Field required={required} label={manager?'Người quản trị bộ dữ liệu (Data Steward)':'Người phụ trách báo cáo (Data Owner)'}><select required={required} aria-label={manager?'Người quản trị bộ dữ liệu (Data Steward)':'Người phụ trách báo cáo (Data Owner)'} value={value} onChange={e=>change(e.target.value)} disabled={users.loading||!!users.error}><option value="">{manager?'Chọn Data Steward đang hoạt động':'Chọn Data Owner đang hoạt động'}</option>{users.data?.map(u=><option key={u.id} value={u.id}>{responsibleLabel(u)}</option>)}</select></Field>{users.data?.length===0&&<Notice>Chưa có tài khoản phù hợp. Vui lòng liên hệ Admin tạo hoặc kích hoạt tài khoản {manager?'Data Steward':'Data Owner'}.</Notice>}</>
}
export async function downloadTemplate(datasetId:number){
 await businessFetch(`/api/datasets/${datasetId}/template.csv`,{},async r=>{if(!r.ok){const b=await r.json();throw Error(b.error?.message??'Không tải được CSV mẫu.')}const blob=await r.blob(),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=/filename="([^"]+)"/.exec(r.headers.get('content-disposition')??'')?.[1]??'mau_cau_truc.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)})
}
export function TemplateButton({datasetId}:{datasetId:number}){const [error,setError]=useState(''),[busy,setBusy]=useState(false);return <div>{error&&<Notice kind="error">{error}</Notice>}<Button disabled={busy} onClick={async()=>{setBusy(true);setError('');try{await downloadTemplate(datasetId)}catch(e){setError(e instanceof Error?e.message:'Không tải được mẫu.')}finally{setBusy(false)}}}>Tải CSV mẫu</Button></div>}
export function BatchSettings({batch,close,saved}:{batch:BatchDetail;close:()=>void;saved:()=>void}){
 const [name,setName]=useState(batch.name),[owner,setOwner]=useState(String(batch.assigned_owner_user_id??'')),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const guard=useFormGuard(name!==batch.name||owner!==String(batch.assigned_owner_user_id??''),busy,close)
 async function save(e:React.FormEvent){e.preventDefault();if(busy)return;const changed=owner!==String(batch.assigned_owner_user_id??'');if(changed&&!await confirmAction({title:'Thay đổi người phụ trách đợt?',message:`Người cũ: ${batch.assigned_owner_username??'Chưa phân công'}. Owner cũ sẽ mất quyền ở yêu cầu tiếp theo. Các phiên bản, người xử lý và lịch sử được giữ nguyên. Nếu còn lỗi đang xử lý, hệ thống sẽ yêu cầu hoàn tất trước.`,confirmLabel:'Xác nhận phân công',cancelLabel:'Hủy'}))return;setBusy(true);setError('');try{await patchBatch(batch.dataset_id,batch.id,{name:name.trim(),...(changed&&owner?{assigned_owner_user_id:Number(owner)}:{})});guard.markSaved();close();saved()}catch(e){setError(e instanceof Error?e.message:'Không cập nhật được phân công.')}finally{setBusy(false)}}
 return <Dialog title="Sửa đợt và phân công người phụ trách" onClose={guard.close} busy={busy}><form className="form-stack" onSubmit={save}>{error&&<Notice kind="error">{error}</Notice>}<Field label="Tên đợt" required><input value={name} required maxLength={200} onChange={e=>setName(e.target.value)}/></Field><p>{batch.supplier?.store_name??'Chưa xác định chi nhánh'} · {batch.period_label??'Chưa xác định kỳ'}</p><ResponsibleSelect required={!!batch.assigned_owner_user_id} value={owner} change={setOwner}/><p className="helper-text">Phân công áp dụng riêng đợt này. Không đổi người thực sự đã xử lý các phiên bản/lỗi trước đó.</p><div className="dialog-footer"><Button onClick={guard.close}>Hủy</Button><Button tone="primary" type="submit" disabled={busy||!name.trim()||!!batch.assigned_owner_user_id&&!owner}>Lưu thay đổi</Button></div></form></Dialog>
}
