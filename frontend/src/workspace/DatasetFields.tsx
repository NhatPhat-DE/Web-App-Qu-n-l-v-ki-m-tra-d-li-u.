import {useState} from 'react'
import {businessFetch} from '../api/business'
import type {DataBatchItem} from '../api/datasets'
import type {CatalogEntry} from './api'
import {getRules} from './api'
import {Button,Dialog,Field,LoadState,Notice,typeLabels,useFormGuard,useLoad} from './ui'
export default function DatasetFields({dataset,batches,manage,changed}:{dataset:CatalogEntry;batches:DataBatchItem[];manage:boolean;changed:()=>void}){
 const [scope,setScope]=useState(''),[editing,setEditing]=useState<number|null>(null)
 const rules=useLoad(signal=>getRules(dataset.id,signal,scope?Number(scope):undefined),[dataset.id,scope])
 const required=new Set(rules.data?.filter(r=>r.is_active&&r.rule_type==='required').flatMap(r=>r.columns))
 const field=dataset.columns.find(c=>c.id===editing)
 return <section className="panel panel-pad"><h2>Trường của bộ dữ liệu</h2><Field label="Phạm vi quy tắc"><select value={scope} onChange={e=>setScope(e.target.value)}><option value="">Quy tắc mẫu của bộ dữ liệu</option>{batches.map(b=><option value={b.id} key={b.id}>{b.name}</option>)}</select></Field><p>Bắt buộc được suy ra từ quy tắc “Không được thiếu” đang bật trong phạm vi đã chọn.</p><LoadState loading={rules.loading} error={rules.error} retry={rules.reload}/><div className="table-scroll"><table><thead><tr><th>Tên cột</th><th>Kiểu dữ liệu</th><th>Mô tả</th><th>Bắt buộc</th>{manage&&<th>Thao tác</th>}</tr></thead><tbody>{dataset.columns.map(c=><tr key={c.id}><td>{c.name}</td><td>{c.data_type?typeLabels[c.data_type]??c.data_type:'Chưa khai báo'}</td><td>{c.description||'Chưa có mô tả'}</td><td>{rules.loading?'Đang tải':rules.error?'Chưa xác định':required.has(c.name)?'Có':'Không'}</td>{manage&&<td><Button onClick={()=>setEditing(c.id)} aria-label={'Sửa mô tả '+c.name}>Sửa mô tả</Button></td>}</tr>)}</tbody></table></div>{!dataset.columns.length&&<p>Chưa có trường. Tải CSV trong đợt để xác định cấu trúc.</p>}{field&&<DescriptionEditor key={field.id} datasetId={dataset.id} field={field} close={()=>setEditing(null)} saved={changed}/>}</section>
}
function DescriptionEditor({datasetId,field,close,saved}:{datasetId:number;field:CatalogEntry['columns'][number];close:()=>void;saved:()=>void}){
 const [value,setValue]=useState(field.description??''),[busy,setBusy]=useState(false),[error,setError]=useState('');const guard=useFormGuard(value!==(field.description??''),busy,close)
 async function save(e:React.FormEvent){e.preventDefault();if(busy)return;setBusy(true);setError('');try{await businessFetch(`/api/datasets/${datasetId}/columns/${field.id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({description:value})},async r=>{const d=await r.json();if(!r.ok)throw Error(d.error?.message??'Không lưu được mô tả.')});guard.markSaved();close();saved()}catch(e){setError(e instanceof Error?e.message:'Không lưu được mô tả.')}finally{setBusy(false)}}
 return <Dialog title={'Sửa mô tả trường '+field.name} onClose={guard.close} busy={busy}><form onSubmit={save} className="form-stack">{error&&<Notice kind="error">{error}</Notice>}<Field label="Mô tả trường"><textarea value={value} onChange={e=>setValue(e.target.value)}/></Field><div className="dialog-footer"><Button onClick={guard.close}>Hủy</Button><Button type="submit" tone="primary" disabled={busy}>Lưu mô tả</Button></div></form></Dialog>
}
