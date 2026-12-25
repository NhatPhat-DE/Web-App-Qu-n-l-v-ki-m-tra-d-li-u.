export type PeriodSelection = {kind:'month'|'week'|'quarter';year:number;unit:number}
export function isoWeeks(year:number):number {
 const day=new Date(Date.UTC(year,0,1)).getUTCDay()
 const leap=year%4===0&&(year%100!==0||year%400===0)
 return day===4||(day===3&&leap)?53:52
}
export function periodValue(p:PeriodSelection):string {
 if(!Number.isInteger(p.year)||p.year<1000||p.year>9999) return ''
 const max=p.kind==='month'?12:p.kind==='quarter'?4:isoWeeks(p.year)
 if(!Number.isInteger(p.unit)||p.unit<1||p.unit>max)return ''
 return `${p.year}-${p.kind==='quarter'?'Q'+p.unit:(p.kind==='week'?'W':'')+String(p.unit).padStart(2,'0')}`
}
export function periodSelection(label?:string|null):PeriodSelection {
 const m=label?.match(/^([1-9][0-9]{3})-(?:(\d{2})|W(\d{2})|Q([1-4]))$/)
 if(m)return {kind:m[3]?'week':m[4]?'quarter':'month',year:Number(m[1]),unit:Number(m[2]||m[3]||m[4])}
 const d=new Date();return {kind:'month',year:d.getFullYear(),unit:d.getMonth()+1}
}
