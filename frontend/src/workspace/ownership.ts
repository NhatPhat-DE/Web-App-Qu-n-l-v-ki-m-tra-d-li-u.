export const ownerScopeMessage='Bạn chỉ được xem, nộp CSV, chạy kiểm tra và xử lý lỗi trong đợt được phân công cho mình.'
export function canOperateBatch(role:string,userId:number|undefined,assignedOwnerId:number|null|undefined){
 return role==='admin'||role==='data_steward'||role==='data_owner'&&userId!=null&&assignedOwnerId===userId
}

export function comparisonAction(hasFile:boolean, hasRules:boolean, manage:boolean, canOperate:boolean) {
  if (!hasFile) return {tab:'intake', label:canOperate ? 'Nộp tệp CSV đầu tiên' : 'Xem đợt tiếp nhận'}
  if (!hasRules) return {tab:'rules', label:manage ? 'Thiết lập quy tắc' : 'Xem quy tắc'}
  return {tab:'intake', label:canOperate ? 'Mở phiên bản để kiểm tra' : 'Xem phiên bản'}
}
