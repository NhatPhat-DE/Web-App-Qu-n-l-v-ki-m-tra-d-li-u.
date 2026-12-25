import {BatchScopeError} from '../api/datasets'
import {Button,Notice} from './ui'
export default function BatchConflictNotice({error,open,cancel}:{error:BatchScopeError;open:()=>void;cancel:()=>void}) {
 return <Notice kind="error"><p>{error.message}</p><div className="button-row">{error.existingBatch&&<Button onClick={open}>Mở đợt hiện có</Button>}<Button tone="ghost" onClick={cancel}>Hủy</Button></div></Notice>
}
