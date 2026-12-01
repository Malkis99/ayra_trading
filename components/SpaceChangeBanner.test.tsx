import React from "react";
import { act,cleanup,render,fireEvent } from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {AppStorage} from "@/lib/storage";
const A="11111111-1111-1111-1111-111111111111",B="22222222-2222-2222-2222-222222222222";
const fake=vi.hoisted(()=>({auth:{authState:"guest",activeSpaceId:"guest"},dirty:false,listeners:new Set<(m:{type:string;fromSpaceId:string;toSpaceId:string})=>void>(),broadcast:vi.fn(),notify:vi.fn(),flush:vi.fn(async()=>({success:true}))}));
vi.mock("@/lib/auth/auth-context",()=>({useAuth:()=>fake.auth}));
vi.mock("@/lib/context",()=>({useApp:()=>({dict:{auth:{spaceChangedUpdateBtn:"Update"}},showToast:vi.fn()})}));
vi.mock("@/lib/auth/space-channel",()=>({spaceTabChannel:{subscribe:(fn:typeof fake.listeners extends Set<infer T>?T:never)=>{fake.listeners.add(fn);return()=>fake.listeners.delete(fn)},notifyLocal:(...args:unknown[])=>fake.notify(...args),broadcastSpaceChange:(...args:unknown[])=>fake.broadcast(...args)},dirtyFormRegistry:{isAnyFormDirty:()=>fake.dirty,flushAllDirtyForms:()=>fake.flush()}}));
import {SpaceChangeBanner} from "./SpaceChangeBanner";
const send=(to:string,from="guest")=>act(()=>fake.listeners.forEach(fn=>fn({type:"SPACE_CHANGED",fromSpaceId:from,toSpaceId:to})));
beforeEach(()=>{localStorage.clear();AppStorage.setUserId(null);fake.auth={authState:"guest",activeSpaceId:"guest"};fake.dirty=false;fake.listeners.clear();vi.clearAllMocks()});afterEach(cleanup);
it("rejects a delayed account message after logout; replayed transports cannot restore its space",()=>{
 render(<SpaceChangeBanner/>);send(`account:${A}`);send("guest",`account:${A}`);send(`account:${A}`);
 expect(AppStorage.getActiveSpaceId()).toBe("guest");expect(fake.notify).not.toHaveBeenCalled();expect(fake.broadcast).not.toHaveBeenCalled();
});
it("applies a matching authenticated space locally once and never relays a peer message",()=>{
 fake.auth={authState:"authenticated",activeSpaceId:`account:${B}`};AppStorage.setUserId(A);render(<SpaceChangeBanner/>);send(`account:${B}`,`account:${A}`);send(`account:${B}`,`account:${A}`);
 expect(AppStorage.getActiveSpaceId()).toBe(`account:${B}`);expect(fake.notify).toHaveBeenCalledTimes(1);expect(fake.broadcast).not.toHaveBeenCalled();
});
it("a pending dirty-form switch is discarded when logout changes the authoritative scope",()=>{
 fake.auth={authState:"authenticated",activeSpaceId:`account:${A}`};fake.dirty=true;const {rerender,queryByText}=render(<SpaceChangeBanner/>);send(`account:${A}`);expect(queryByText("Update")).not.toBeNull();fake.auth={authState:"guest",activeSpaceId:"guest"};rerender(<SpaceChangeBanner/>);expect(queryByText("Update")).toBeNull();expect(AppStorage.getActiveSpaceId()).toBe("guest");expect(fake.broadcast).not.toHaveBeenCalled();
});
it("a loading session never accepts an incoming account-space command",()=>{
 fake.auth={authState:"loading",activeSpaceId:"guest"};render(<SpaceChangeBanner/>);send(`account:${A}`);expect(AppStorage.getActiveSpaceId()).toBe("guest");expect(fake.broadcast).not.toHaveBeenCalled();
});

it("a form flush started in A cannot switch back after A → Guest → B",async()=>{
 let release!:(value:{success:boolean})=>void;const flushed=new Promise<{success:boolean}>(resolve=>{release=resolve});fake.flush.mockImplementationOnce(()=>flushed);
 fake.auth={authState:"authenticated",activeSpaceId:"account:"+A};fake.dirty=true;const {rerender,getByRole}=render(<SpaceChangeBanner/>);send("account:"+A);fireEvent.click(getByRole("button",{name:"Update"}));
 fake.auth={authState:"guest",activeSpaceId:"guest"};rerender(<SpaceChangeBanner/>);fake.auth={authState:"authenticated",activeSpaceId:"account:"+B};AppStorage.setUserId(B);rerender(<SpaceChangeBanner/>);
 await act(async()=>{release({success:true});await flushed});expect(AppStorage.getActiveSpaceId()).toBe("account:"+B);expect(fake.notify).not.toHaveBeenCalled();expect(fake.broadcast).not.toHaveBeenCalled();
});
