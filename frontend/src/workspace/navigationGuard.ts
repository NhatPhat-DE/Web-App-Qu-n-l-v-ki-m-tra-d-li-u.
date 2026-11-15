import {confirmAction} from './confirmationState'

const dirtyForms=new Set<string>()
export function registerDirtyForm(id:string){
 dirtyForms.add(id)
 return ()=>{dirtyForms.delete(id)}
}
export const confirmLeave=async()=>!dirtyForms.size||await confirmAction({title:'Rời trang khi chưa lưu?',message:'Bạn có thay đổi chưa lưu. Rời trang sẽ bỏ những thay đổi này.',confirmLabel:'Bỏ thay đổi và rời trang'})
