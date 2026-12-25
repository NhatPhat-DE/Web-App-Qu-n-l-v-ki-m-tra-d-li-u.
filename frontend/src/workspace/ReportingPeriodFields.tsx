import {Field} from './ui'
import {isoWeeks} from './reportingPeriod'
import type {PeriodSelection} from './reportingPeriod'

export default function ReportingPeriodFields({value,change,disabled=false}:{value:PeriodSelection;change:(p:PeriodSelection)=>void;disabled?:boolean}) {
 const max=value.kind==='month'?12:value.kind==='quarter'?4:isoWeeks(value.year)
 const unitLabel=value.kind==='month'?'Tháng báo cáo':value.kind==='quarter'?'Quý báo cáo':'Tuần ISO'
 function update(p:PeriodSelection){const limit=p.kind==='month'?12:p.kind==='quarter'?4:isoWeeks(p.year);change({...p,unit:Math.min(p.unit,limit)})}
 return <><Field label="Loại kỳ báo cáo" required><select aria-label="Loại kỳ báo cáo" disabled={disabled} value={value.kind} onChange={e=>update({...value,kind:e.target.value as PeriodSelection['kind']})}><option value="month">Tháng</option><option value="week">Tuần ISO</option><option value="quarter">Quý</option></select></Field><Field label="Năm báo cáo" required><input aria-label="Năm báo cáo" type="number" required min={1000} max={9999} step={1} disabled={disabled} value={Number.isNaN(value.year)?'':value.year} onChange={e=>update({...value,year:e.target.valueAsNumber})}/></Field><Field label={unitLabel} required><select aria-label={unitLabel} required disabled={disabled} value={value.unit} onChange={e=>change({...value,unit:Number(e.target.value)})}>{Array.from({length:max},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select></Field></>
}
