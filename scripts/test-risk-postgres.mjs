// Isolated PostgreSQL only. Never loads .env, DATABASE_URL or production credentials.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { asUser, readSql } from "./watchlist-meta-sql-checks.mjs";
if(process.env.AYRA_TEST_DB_LOCAL_ONLY!=="1" || !["127.0.0.1","localhost","::1"].includes(process.env.PGHOST)) throw Error("Explicit isolated loopback PostgreSQL required");
const config={host:process.env.PGHOST,port:Number(process.env.PGPORT||5432),user:process.env.PGUSER||"postgres",password:process.env.PGPASSWORD||"",database:"postgres",connectionTimeoutMillis:5000};
const name=`ayra_risk_${Date.now()}_${process.pid}`,admin=new pg.Client(config),clients=[];
const A="00000000-0000-4000-8000-000000002501",B="00000000-0000-4000-8000-000000002502",C="00000000-0000-4000-8000-000000002503",D="00000000-0000-4000-8000-000000002504";
let created=false;
async function connection(){const db=new pg.Client({...config,database:name});await db.connect();clients.push(db);return db;}
const object=(kind,id,data)=>({kind,id,data:{...data,id}});
const read=(db,user)=>asUser(db,user,async db=>(await db.query("SELECT public.journal_risk_read() result")).rows[0].result);
const cas=(db,user,revision,changes,op=randomUUID())=>asUser(db,user,async db=>(await db.query("SELECT public.journal_risk_cas($1,$2,$3::jsonb) result",[revision,op,JSON.stringify(changes)])).rows[0].result);
const denied=async action=>assert.rejects(action,error=>error.code==="42501");
try{
 await admin.connect();await admin.query(`CREATE DATABASE "${name}"`);created=true;
 const db=await connection();await db.query(readSql("tests/stub/supabase_stub.sql"));
 for(const migration of ["0001_init","0002_profile_defaults","0003_nickname_cooldown","0004_journal_sync"])await db.query(readSql(`migrations/${migration}.sql`));
 await db.query("INSERT INTO auth.users(id,email) VALUES ($1,'risk-a@test.invalid'),($2,'risk-b@test.invalid'),($3,'risk-off@test.invalid'),($4,'risk-race@test.invalid')",[A,B,C,D]);
 await db.query("INSERT INTO public.user_features(user_id,cloud_sync) VALUES ($1,true),($2,true),($3,false),($4,true) ON CONFLICT(user_id) DO UPDATE SET cloud_sync=excluded.cloud_sync",[A,B,C,D]);
 const now=new Date().toISOString();
 for(const user of [A,B]){
  await db.query("INSERT INTO public.journal_accounts(user_id,id,data) VALUES($1,'main',$2::jsonb)",[user,JSON.stringify({id:"main",name:"Main",currency:"USD",type:"personal",createdAt:now,updatedAt:now})]);
  await db.query("INSERT INTO public.journal_trades(user_id,id,data) VALUES($1,'trade',$2::jsonb)",[user,JSON.stringify({id:"trade",accountId:"main",instrument:"EURUSD",direction:"long",result:"win",status:"closed",openedAt:now,createdAt:now,updatedAt:now,pnlMoney:10})]);
 }
 const snapshot=async()=>({accounts:(await db.query("SELECT row_to_json(t) r FROM public.journal_accounts t ORDER BY user_id,id")).rows,trades:(await db.query("SELECT row_to_json(t) r FROM public.journal_trades t ORDER BY user_id,id")).rows,policies:(await db.query("SELECT schemaname,tablename,policyname,qual,with_check FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname")).rows,trigger:(await db.query("SELECT prosrc,proacl::text FROM pg_proc WHERE oid='public.journal_row_before_write()'::regprocedure")).rows});
 const baseline=await snapshot();
 await db.query(readFileSync(new URL("../supabase/review/0025_journal_personal_risk.sql",import.meta.url),"utf8"));
 assert.deepEqual(await snapshot(),baseline);
 const rls=(await db.query("SELECT relname,relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='risk_internal' AND c.relkind='r'")).rows;
 assert.equal(rls.length,3);assert(rls.every(row=>row.relrowsecurity));
 for(const role of ["anon","authenticated","service_role"]){
  assert.equal((await db.query("SELECT has_schema_privilege($1,'risk_internal','USAGE') allowed",[role])).rows[0].allowed,false);
  for(const privilege of ["SELECT","INSERT","UPDATE","DELETE"]){assert.equal((await db.query("SELECT has_table_privilege($1,'risk_internal.objects',$2) allowed",[role,privilege])).rows[0].allowed,false);}
 }
 assert.equal((await db.query("SELECT count(*)::int n FROM pg_proc WHERE oid IN ('public.journal_risk_read()'::regprocedure,'public.journal_risk_cas(bigint,uuid,jsonb)'::regprocedure) AND prosecdef AND proconfig @> ARRAY['search_path=\"\"']")).rows[0].n,2);
 await denied(()=>asUser(db,A,db=>db.query("SELECT public.journal_risk_read()"),"anon"));
 await denied(()=>read(db,C));
 await denied(()=>asUser(db,A,db=>db.query("SELECT * FROM risk_internal.objects")));
 assert.deepEqual(await read(db,B),{revision:0,objects:[]});
 console.log("PASS existing Journal rows/policies/trigger unchanged; three RLS tables; no direct client grants; anon/cloud-off denied");

 const initial=[object("system","s",{name:"Personal",description:"",template:false,archivedAt:null}),object("version","v1",{systemId:"s",number:1,name:"Personal",description:"",createdAt:now,rules:[]})];
 const operation=randomUUID();assert.equal((await cas(db,A,0,initial,operation)).status,"applied");
 // Lost acknowledgement: exact replay returns the old operation revision, not another write.
 const replay=await cas(db,A,0,initial,operation);assert.equal(replay.operationRevision,1);assert.equal((await read(db,A)).revision,1);
 await assert.rejects(()=>cas(db,A,1,[object("system","different",{name:"Other"})],operation),error=>error.code==="22023");
 assert.equal((await cas(db,A,0,[object("catalog","catalog",{schemaVersion:1,futureClock:"2099-01-01"})])).status,"conflict");
 assert.deepEqual(await read(db,B),{revision:0,objects:[]});
 const assignment=object("assignment","a1",{accountId:"main",systemId:"s",versionId:"v1",effectiveAt:now,sequence:1});
 await cas(db,A,1,[assignment]);
 const receipt=object("receipt","r1",{accountId:"main",tradeId:"trade",assignmentId:"a1",versionId:"v1",checkedAt:now,day:now.slice(0,10),checks:[],inputs:{}});
 await cas(db,A,2,[receipt]);
 await assert.rejects(()=>cas(db,A,3,[object("version","v1",{...initial[1].data,name:"Overwrite"})]),error=>error.code==="22023");
 await assert.rejects(()=>cas(db,A,3,[object("receipt","r1",{...receipt.data,checks:[{state:"passed"}]})]),error=>error.code==="22023");
 assert.equal((await read(db,A)).revision,3);
 await assert.rejects(()=>cas(db,B,0,[assignment]),error=>error.code==="23503");
 await assert.rejects(()=>cas(db,B,0,[object("assignment","wrong-account",{...assignment.data,accountId:"foreign"})]),error=>error.code==="23503");
 await assert.rejects(()=>cas(db,A,3,[object("catalog","catalog",{schemaVersion:1,large:"x".repeat(270000)})]),error=>error.code==="22023");
 assert.equal((await read(db,A)).revision,3);
 console.log("PASS CAS conflicts, exact replay, operation-ID mismatch, historical immutability, FK/account isolation and oversize rollback");
 const day=object("day","day1",{accountId:"main",date:now.slice(0,10),timezone:"UTC",currency:"USD",assignmentId:"a1",versionId:"v1",effectiveAt:now,sequence:1,overrides:{}});
 await cas(db,A,3,[day]);
 await cas(db,A,4,[object("receipt","day-receipt",{...receipt.data,id:"day-receipt",inputs:{dayLimits:day.data}})]);
 await assert.rejects(()=>cas(db,A,5,[object("day","day1",{...day.data,overrides:{risk:{value:99,unit:"money"}}})]),error=>error.code==="22023");
 await assert.rejects(()=>cas(db,B,0,[day]),error=>error.code==="23503");
 await assert.rejects(()=>cas(db,A,5,[object("receipt","bad-day-receipt",{...receipt.data,id:"bad-day-receipt",inputs:{dayLimits:{...day.data,accountId:"foreign"}}})]),error=>error.code==="23503");
 const daySessions=await Promise.all([connection(),connection()]);
 const dayRace=await Promise.all(daySessions.map((client,i)=>cas(client,A,5,[object("day",`day-race-${i}`,{...day.data,id:`day-race-${i}`,sequence:i+2})])));
 assert.equal(dayRace.filter(row=>row.status==="applied").length,1);assert.equal(dayRace.filter(row=>row.status==="conflict").length,1);
 console.log("PASS immutable per-account daily records, receipt snapshot FK, foreign-day isolation and concurrent day CAS");

 const sessions=await Promise.all(Array.from({length:12},connection));
 const changes=sessions.map((_,i)=>[object("catalog","catalog",{schemaVersion:1,choice:i})]);
 const ops=sessions.map(()=>randomUUID());
 const results=await Promise.all(sessions.map((session,i)=>cas(session,D,0,changes[i],ops[i])));
 assert.equal(results.filter(row=>row.status==="applied").length,1);assert.equal(results.filter(row=>row.status==="conflict").length,11);
 assert.equal((await read(db,D)).revision,1);
 const winner=results.findIndex(row=>row.status==="applied");
 const retries=await Promise.all(sessions.map(session=>cas(session,D,0,changes[winner],ops[winner])));
 assert(retries.every(row=>row.status==="applied"&&row.operationRevision===1));assert.equal((await read(db,D)).revision,1);
 assert.equal((await db.query("SELECT count(*)::int n FROM risk_internal.operations WHERE user_id=$1",[D])).rows[0].n,1);
 console.log("PASS 12 parallel first writes: one commit, eleven CAS conflicts; 12 exact replays: no duplicate operation");
 const beforeDown=(await db.query("SELECT count(*)::int n FROM risk_internal.objects")).rows[0].n;
 await db.query(readFileSync(new URL("../supabase/review/0025_journal_personal_risk.down.sql",import.meta.url),"utf8"));
 assert.equal((await db.query("SELECT count(*)::int n FROM risk_internal.objects")).rows[0].n,beforeDown);
 await denied(()=>read(db,A));assert.deepEqual(await snapshot(),baseline);
 console.log("PASS rollback revokes RPC access without deleting objects or changing existing Journal data");
}finally{
 await Promise.all(clients.map(client=>client.end().catch(()=>{})));
 if(created){await admin.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()",[name]);await admin.query(`DROP DATABASE "${name}"`);}
 await admin.end();
}
