import {useEffect,useRef,useSyncExternalStore} from 'react'
import {subscribeConfirmation,getConfirmation} from './confirmationState'
import {Button,Dialog} from './ui'
export default function ConfirmationHost(){
 const content=useRef<HTMLDivElement>(null)
 const item=useSyncExternalStore(subscribeConfirmation,getConfirmation,getConfirmation)
 useEffect(()=>{content.current?.querySelector<HTMLButtonElement>('[data-confirm-cancel]')?.focus()},[item])
 return item?<Dialog title={item.title??'Xác nhận thao tác'} onClose={()=>item.finish(false)}><div ref={content}><p>{item.message}</p><div className="dialog-footer"><Button data-confirm-cancel autoFocus onClick={()=>item.finish(false)}>{item.cancelLabel??'Tiếp tục chỉnh sửa'}</Button><Button tone="danger" onClick={()=>item.finish(true)}>{item.confirmLabel??'Bỏ thay đổi và đóng'}</Button></div></div></Dialog>:null
}
