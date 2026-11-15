export type ReasonAction = 'RESOLVED' | 'IN_PROGRESS'
export type DraftScope = {userId:number;datasetId:number;runId:number;violationId:number}
export type ReasonDraft = {action:ReasonAction;note:string}
type DraftStorage = Pick<Storage,'getItem'|'setItem'|'removeItem'>
const prefix = 'quality-handling-draft:v1:'

export function clearReasonDrafts(storage?:Pick<Storage,'length'|'key'|'removeItem'>):boolean {
  try {
    const target=storage??window.sessionStorage
    for(let i=target.length-1;i>=0;i--){const key=target.key(i);if(key?.startsWith(prefix))target.removeItem(key)}
    return true
  } catch { return false }
}

export function draftKey(scope:DraftScope) {
  if (!Object.values(scope).every(id=>Number.isSafeInteger(id)&&id>0)) throw Error('Phạm vi bản nháp không hợp lệ.')
  return `${prefix}${scope.userId}:${scope.datasetId}:${scope.runId}:${scope.violationId}`
}
function activeKey(scope:DraftScope) { return `${prefix}${scope.userId}:active` }

export function readReasonDraft(scope:DraftScope,storage?:DraftStorage):ReasonDraft|null {
  try {
    const raw=(storage??window.sessionStorage).getItem(draftKey(scope))
    if (!raw) return null
    const value=JSON.parse(raw)
    return value&&(value.action==='RESOLVED'||value.action==='IN_PROGRESS')&&typeof value.note==='string'&&value.note.length>0 ? {action:value.action,note:value.note} : null
  } catch { return null }
}
export function activeReasonDraft(scope:DraftScope,storage?:DraftStorage):ReasonDraft|null {
  try {
    const target=storage??window.sessionStorage
    return target.getItem(activeKey(scope))===draftKey(scope)?readReasonDraft(scope,target):null
  } catch { return null }
}
export function clearReasonDraft(scope:DraftScope,storage?:DraftStorage):boolean {
  try {
    const target=storage??window.sessionStorage,key=draftKey(scope)
    target.removeItem(key)
    if(target.getItem(activeKey(scope))===key) target.removeItem(activeKey(scope))
    return true
  } catch { return false }
}
export function writeReasonDraft(scope:DraftScope,draft:ReasonDraft,storage?:DraftStorage):boolean {
  try {
    const target=storage??window.sessionStorage
    if(!draft.note.length) return clearReasonDraft(scope,target)
    // Chỉ bản nháp vừa dùng được tự mở; không mở chồng nhiều hộp thoại sau đăng nhập.
    const key=draftKey(scope)
    target.setItem(key,JSON.stringify(draft));target.setItem(activeKey(scope),key)
    return true
  } catch { return false }
}
