// Test-only stand-in. Real RLS, locking and idempotency are exercised separately on PostgreSQL 16.
export class FakeRiskCloud {
 rows=new Map();
 read(userId){const row=this.rows.get(userId);return {revision:row?.revision??0,objects:structuredClone(row?[...row.objects.values()]:[])};}
 apply(userId,body,journalRows){
  const fail=code=>({status:400,data:{code,message:"risk contract rejected"}});
  if(!body||!Number.isSafeInteger(body.p_expected_revision)||body.p_expected_revision<0||typeof body.p_operation_id!=="string"||!Array.isArray(body.p_changes))return fail("22023");
  const row=this.rows.get(userId)??{revision:0,objects:new Map(),operations:new Map()};
  const previous=row.operations.get(body.p_operation_id);
  if(previous){if(JSON.stringify(previous.changes)!==JSON.stringify(body.p_changes))return fail("22023");return{status:200,data:{status:"applied",operationRevision:previous.revision,revision:row.revision}};}
  if(row.revision!==body.p_expected_revision)return{status:200,data:{status:"conflict",revision:row.revision}};
  const next=new Map(row.objects),keys=new Set();
  for(const item of body.p_changes){
   if(!item||!["catalog","system","version","assignment","receipt","day"].includes(item.kind)||typeof item.id!=="string"||!item.id||!item.data||item.data.id!==item.id||Buffer.byteLength(JSON.stringify(item.data))>262144)return fail("22023");
   const key=`${item.kind}:${item.id}`;if(keys.has(key))return fail("22023");keys.add(key);
   if(["version","assignment","receipt","day"].includes(item.kind)&&next.has(key)&&JSON.stringify(next.get(key).data)!==JSON.stringify(item.data))return fail("22023");
   if(item.kind==="catalog"&&(item.id!=="catalog"||item.data.schemaVersion!==1))return fail("22023");
   if(["assignment","receipt","day"].includes(item.kind)){
    const account=journalRows.get(`${userId}:journal_accounts:${item.data.accountId}`);
    if(!account||account.data.deletedAt)return fail("23503");
   }
   if(item.kind==="receipt"){
    const trade=journalRows.get(`${userId}:journal_trades:${item.data.tradeId}`);
    if(!trade||trade.data.deletedAt||trade.data.accountId!==item.data.accountId)return fail("23503");
   }
   next.set(key,structuredClone(item));
  }
  for(const item of next.values()){
   if(item.kind==="version"&&!next.has(`system:${item.data.systemId}`))return fail("23503");
   if(item.kind==="assignment"&&item.data.versionId&&next.get(`version:${item.data.versionId}`)?.data.systemId!==item.data.systemId)return fail("23503");
   if(["receipt","day"].includes(item.kind)){const assignment=next.get(`assignment:${item.data.assignmentId}`);if(assignment?.data.accountId!==item.data.accountId||assignment?.data.versionId!==item.data.versionId)return fail("23503");}
   if(item.kind==="receipt"&&item.data.inputs?.dayLimits?.id){const day=next.get(`day:${item.data.inputs.dayLimits.id}`);if(!day||JSON.stringify(day.data)!==JSON.stringify(item.data.inputs.dayLimits))return fail("23503");}
  }
  const revision=row.revision+1;
  row.objects=next;row.revision=revision;row.operations.set(body.p_operation_id,{revision,changes:structuredClone(body.p_changes)});this.rows.set(userId,row);
  return{status:200,data:{status:"applied",operationRevision:revision,revision}};
 }
}
