from fastapi import APIRouter,Depends
from pydantic import BaseModel,ConfigDict,StrictStr,Field
from app.access import require_business_access
from app.routers.datasets import catalog_response
from app.services import manual_handling as service

router=APIRouter(prefix='/datasets/{dataset_id}/runs/{run_id}',tags=['manual error handling'])

class Change(BaseModel):
    model_config=ConfigDict(extra='forbid')
    status:StrictStr
    note:StrictStr=Field(default='',max_length=4000)
    expected_revision:int=Field(ge=1,strict=True)

@router.get('/handling')
def listing(dataset_id:int,run_id:int):return catalog_response(service.listing,dataset_id,run_id)

@router.post('/violations/{violation_id}/handling/claim',status_code=201)
def claim(dataset_id:int,run_id:int,violation_id:int,actor=Depends(require_business_access)):
    return catalog_response(service.claim,dataset_id,run_id,violation_id,actor)

@router.patch('/violations/{violation_id}/handling/status')
def change(dataset_id:int,run_id:int,violation_id:int,body:Change,actor=Depends(require_business_access)):
    return catalog_response(service.change,dataset_id,run_id,violation_id,body.status,body.note,body.expected_revision,actor)
