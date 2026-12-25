export const ownerScopeMessage='Bạn chỉ được xem, nộp CSV, chạy kiểm tra và xử lý lỗi trong đợt được phân công cho mình.'
export function canOperateBatch(role:string,userId:number|undefined,assignedOwnerId:number|null|undefined){
 return role==='admin'||role==='data_steward'||role==='data_owner'&&userId!=null&&assignedOwnerId===userId
}
