type Options={title?:string;message:string;confirmLabel?:string;cancelLabel?:string}
type Pending=Options&{finish:(answer:boolean)=>void}
let pending:Pending|null=null
const listeners=new Set<()=>void>()
export const subscribeConfirmation=(fn:()=>void)=>{listeners.add(fn);return()=>{listeners.delete(fn)}}
export const getConfirmation=()=>pending
export function confirmAction(options:Options):Promise<boolean>{
 if(pending)return Promise.resolve(false)
 return new Promise(resolve=>{pending={...options,finish(answer){pending=null;for(const fn of listeners)fn();resolve(answer)}};for(const fn of listeners)fn()})
}
