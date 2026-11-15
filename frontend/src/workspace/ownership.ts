export const ownerScopeMessage='Bạn chỉ được nhận lỗi, báo đã sửa và nộp phiên bản cho bộ dữ liệu được giao cho mình làm Owner.'
export function canOperateDataset(role:string,userId:number|undefined,ownerId:number|null|undefined){
 return role==='admin'||role==='data_steward'||role==='data_owner'&&userId!=null&&ownerId===userId
}
