import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocalSocialRepository, canSeeSocialCounts, formatSocialCount, localProfileId, readSocialCounts } from "./repository";
import { parseSocial, socialCounts } from "./model";
import { AppStorage } from "@/lib/storage";
import { fakeLocks } from "@/lib/storage/fake-locks.test-helper";
import { spaceTabChannel } from "@/lib/auth/space-channel";

const KEY="test_social", A="11111111-1111-4111-8111-111111111111", B="22222222-2222-4222-8222-222222222222";
const empty=()=>({schemaVersion:1 as const,follows:[],likes:[]});
const lockDescriptor=Object.getOwnPropertyDescriptor(navigator,"locks");
let locks: ReturnType<typeof fakeLocks>;
beforeEach(()=>{localStorage.clear();AppStorage.setUserId(null);locks=fakeLocks();Object.defineProperty(navigator,"locks",{configurable:true,value:locks});});
afterEach(()=>{AppStorage.setUserId(null);vi.restoreAllMocks();vi.useRealTimers();if(lockDescriptor)Object.defineProperty(navigator,"locks",lockDescriptor);else Reflect.deleteProperty(navigator,"locks");});

it("missing, known zero, corrupt and future versions are distinct and reads never create a record",async()=>{
  const repo=new LocalSocialRepository(KEY),write=vi.spyOn(Storage.prototype,"setItem");
  expect(await repo.getCounts("me")).toMatchObject({status:"unknown",reason:"missing",counts:null,authoritative:false});
  await expect(repo.listFollowers("me")).rejects.toThrow();expect(write).not.toHaveBeenCalled();
  localStorage.setItem(KEY,JSON.stringify(empty()));expect(await repo.getCounts("me")).toMatchObject({status:"known",counts:{followers:0,following:0,likes:0},source:"device"});
  for(const raw of ["{",'{}','null','{"schemaVersion":1,"follows":[],"likes":[{}]}']){localStorage.setItem(KEY,raw);expect(await repo.getCounts("me")).toMatchObject({status:"error",reason:"corrupt",counts:null});expect(localStorage.getItem(KEY)).toBe(raw);}
  localStorage.setItem(KEY,'{"schemaVersion":99}');expect(await repo.getCounts("me")).toMatchObject({status:"unknown",reason:"version",counts:null});
});
it("blocked storage is unavailable, not a known zero",async()=>{
  const get=Storage.prototype.getItem;vi.spyOn(Storage.prototype,"getItem").mockImplementation(function(this:Storage,key){if(key===KEY)throw new DOMException("blocked","SecurityError");return get.call(this,key);});
  expect(await new LocalSocialRepository(KEY).getCounts("me")).toMatchObject({status:"unavailable",reason:"storage",counts:null});
});
it("real local actions, self/duplicate refusals and lists stay consistent",async()=>{
  const repo=new LocalSocialRepository(KEY);
  expect(await repo.follow("me","me")).toEqual({ok:false,error:"self"});expect(await repo.likeProfile("me","me")).toEqual({ok:false,error:"self"});
  expect(await repo.follow("a","me")).toEqual({ok:true});expect(await repo.follow("a","me")).toEqual({ok:false,error:"duplicate"});
  expect(await repo.follow("me","b")).toEqual({ok:true});expect(await repo.likeProfile("a","me")).toEqual({ok:true});
  expect(await repo.getCounts("me")).toMatchObject({status:"known",counts:{followers:1,following:1,likes:1}});
  expect(await repo.listFollowers("me")).toHaveLength(1);await repo.unfollow("a","me");await repo.unlikeProfile("a","me");
  expect(await repo.getCounts("me")).toMatchObject({counts:{followers:0,following:1,likes:0}});
});
it("concurrent local operations read fresh under the lock and cannot double count a relation",async()=>{
  const a=new LocalSocialRepository(KEY),b=new LocalSocialRepository(KEY);
  const results=await Promise.all([a.follow("a","me"),b.follow("b","me"),a.likeProfile("a","me"),b.follow("a","me")]);
  expect(results.filter(r=>r.ok)).toHaveLength(3);expect(await a.getCounts("me")).toMatchObject({counts:{followers:2,following:0,likes:1}});
});
it("duplicate legacy rows count once without rewriting the original record",()=>{
  const relation={followerId:"a",followeeId:"me",createdAt:"2026-01-01T00:00:00Z"};const parsed=parseSocial(JSON.stringify({...empty(),follows:[relation,relation,{...relation,followerId:"me"}]}));
  expect(parsed.status).toBe("known");if(parsed.status==="known"){expect(socialCounts(parsed.data,"me").followers).toBe(1);expect(parsed.data.follows).toHaveLength(3);}
});
it("corrupt/newer records are preserved and failed writes never report success",async()=>{
  const repo=new LocalSocialRepository(KEY);localStorage.setItem(KEY,"{");expect(await repo.follow("a","me")).toEqual({ok:false,error:"corrupt"});expect(localStorage.getItem(KEY)).toBe("{");
  localStorage.setItem(KEY,'{"schemaVersion":2}');expect(await repo.follow("a","me")).toEqual({ok:false,error:"unavailable"});expect(localStorage.getItem(KEY)).toBe('{"schemaVersion":2}');
  localStorage.removeItem(KEY);const set=Storage.prototype.setItem;vi.spyOn(Storage.prototype,"setItem").mockImplementation(function(this:Storage,key,value){if(key===KEY)return;set.call(this,key,value);});
  expect(await repo.follow("a","me")).toEqual({ok:false,error:"unavailable"});
});
it("a queued mutation is refused after A → B → A and never changes either owner",async()=>{
  AppStorage.setUserId(A);const owner=`account:${A}`,repo=new LocalSocialRepository(KEY);const gate=locks.pauseNext(`ayra:social:${owner}:${KEY}`,"exclusive");const pending=repo.follow("a",A);await gate.granted;
  AppStorage.setUserId(B);spaceTabChannel.notifyLocal(owner,`account:${B}`);AppStorage.setUserId(A);spaceTabChannel.notifyLocal(`account:${B}`,owner);gate.resume();
  expect(await pending).toEqual({ok:false,error:"stale"});expect(AppStorage.getItem(KEY,A)).toBeNull();expect(AppStorage.getItem(KEY,B)).toBeNull();
});
it("Guest/A/B records and a retained old repository are isolated",async()=>{
  const guest=new LocalSocialRepository(KEY);await guest.follow("g","local");AppStorage.setUserId(A);const a=new LocalSocialRepository(KEY);await a.follow("one",A);
  AppStorage.setUserId(B);expect(await a.getCounts(A)).toMatchObject({status:"unavailable",reason:"owner",counts:null});expect(await a.follow("two",A)).toEqual({ok:false,error:"stale"});
  expect(readSocialCounts(`account:${B}`,B,KEY).status).toBe("unknown");AppStorage.setUserId(null);expect(await guest.getCounts("local")).toMatchObject({counts:{followers:1}});
});
it("without Web Locks an update is explicitly unavailable and writes nothing",async()=>{
  Object.defineProperty(navigator,"locks",{configurable:true,value:undefined});expect(await new LocalSocialRepository(KEY).follow("a","me")).toEqual({ok:false,error:"unavailable"});expect(localStorage.getItem(KEY)).toBeNull();
});
it("a bounded lock wait reports busy without creating data",async()=>{
  vi.useFakeTimers();let release!:()=>void;void locks.request(`ayra:social:guest:${KEY}`,{mode:"exclusive"},()=>new Promise<void>(resolve=>{release=resolve;}));
  const pending=new LocalSocialRepository(KEY).follow("a","me");await vi.advanceTimersByTimeAsync(5001);expect(await pending).toEqual({ok:false,error:"busy"});expect(localStorage.getItem(KEY)).toBeNull();release();
});
it("a deleted owner cannot recreate a local social record",async()=>{
  AppStorage.setUserId(A);const repo=new LocalSocialRepository(KEY);vi.spyOn(AppStorage,"isAccountDeleted").mockReturnValue(true);expect(await repo.follow("a",A)).toEqual({ok:false,error:"stale"});expect(await repo.getCounts(A)).toMatchObject({status:"unavailable",reason:"deleted"});
});
it("visibility rules and localized counts are preserved",()=>{
  expect(canSeeSocialCounts("me","me","hidden")).toBe(true);expect(canSeeSocialCounts("other","me","hidden")).toBe(false);expect(canSeeSocialCounts(null,"me","public")).toBe(true);expect(localProfileId(null)).toBe("local");
  expect(formatSocialCount(0,"ru")).toBe("0");expect(formatSocialCount(1085,"ru").replace(/\s/g," ")).toBe("1 085");expect(formatSocialCount(24100,"en")).toBe("24.1K");
});
