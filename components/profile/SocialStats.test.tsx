import React from "react";
import { renderToString } from "react-dom/server";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SocialStats } from "./SocialStats";
import { AppStorage } from "@/lib/storage";
import { SOCIAL_KEY } from "@/lib/storage/social";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import { ru } from "@/lib/i18n/dictionaries/ru";
import { en } from "@/lib/i18n/dictionaries/en";
const state=vi.hoisted(()=>({lang:"ru",user:null as {id:string}|null,activeSpaceId:"guest",isSpaceReady:true,isLoading:false,authGeneration:0}));
vi.mock("@/lib/context",()=>({useApp:()=>({dict:state.lang==="ru"?ru:en,lang:state.lang})}));
vi.mock("@/lib/game-context",()=>({useGame:()=>({gameState:{profileDetails:{visibility:"public"}}})}));
vi.mock("@/lib/auth/auth-context",()=>({useAuth:()=>state}));
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222";
const data=(profileId="local",n=0)=>JSON.stringify({schemaVersion:1,follows:Array.from({length:n},(_,i)=>({followerId:`person-${i}`,followeeId:profileId,createdAt:"2026-01-01T00:00:00Z"})),likes:[]});
const announce=(key=SOCIAL_KEY)=>window.dispatchEvent(new StorageEvent("storage",{key,newValue:'{"schemaVersion":999}'}));
beforeEach(()=>{localStorage.clear();AppStorage.setUserId(null);Object.assign(state,{lang:"ru",user:null,activeSpaceId:"guest",isSpaceReady:true,isLoading:false,authGeneration:0});});
afterEach(()=>{cleanup();vi.restoreAllMocks();AppStorage.setUserId(null);});
it.each(["ru","en"])("%s: absent is unknown, explicit empty is local zero; updates are read-only",lang=>{
  state.lang=lang;const s=(lang==="ru"?ru:en).profile.social;const view=render(<SocialStats compact/>);
  expect(screen.getByTestId("social-stats").getAttribute("data-state")).toBe("unknown");expect(screen.getByTestId("social-followers").textContent).toBe("—");expect(screen.getByTestId("social-source").textContent).toBe(s.unknown);
  localStorage.setItem(SOCIAL_KEY,data());const write=vi.spyOn(Storage.prototype,"setItem");act(()=>announce());
  expect(screen.getByTestId("social-followers").textContent).toBe("0");expect(screen.getByTestId("social-source").textContent).toBe(s.deviceOnly);expect(write).not.toHaveBeenCalled();write.mockRestore();
  localStorage.setItem(SOCIAL_KEY,data("local",2));act(()=>announce());expect(screen.getByTestId("social-followers").textContent).toBe("2");
  fireEvent.click(screen.getByRole("button",{name:new RegExp(s.followers)}));expect(screen.getByRole("dialog").textContent).toContain(s.noServer);expect(screen.queryByRole("list")).toBeNull();view.unmount();
});
it("corrupt data is an error; retry rereads a repaired record without writing",()=>{
  localStorage.setItem(SOCIAL_KEY,"{");render(<SocialStats compact/>);expect(screen.getByTestId("social-stats").getAttribute("data-state")).toBe("error");expect(screen.getByTestId("social-followers").textContent).toBe("—");
  fireEvent.click(screen.getByRole("button",{name:/Подписчики/}));localStorage.setItem(SOCIAL_KEY,data("local",1));const write=vi.spyOn(Storage.prototype,"setItem");fireEvent.click(screen.getByRole("button",{name:ru.profile.social.retry}));expect(screen.getByTestId("social-followers").textContent).toBe("1");expect(write).not.toHaveBeenCalled();
});
it("storage refusal is unavailable, never a zero",()=>{
  const get=Storage.prototype.getItem;vi.spyOn(Storage.prototype,"getItem").mockImplementation(function(this:Storage,key){if(key===SOCIAL_KEY)throw new DOMException("blocked","SecurityError");return get.call(this,key);});render(<SocialStats compact/>);
  expect(screen.getByTestId("social-stats").getAttribute("data-state")).toBe("unavailable");expect(screen.getByTestId("social-followers").textContent).toBe("—");
});
it("SSR and pending owner render Loading rather than cached counts",()=>{
  localStorage.setItem(SOCIAL_KEY,data("local",3));expect(renderToString(<SocialStats compact/>)).toContain('data-state="loading"');state.isSpaceReady=false;const view=render(<SocialStats compact/>);expect(screen.getByTestId("social-stats").getAttribute("data-state")).toBe("loading");expect(screen.getByTestId("social-followers").textContent).toBe("—");
  state.isSpaceReady=true;view.rerender(<SocialStats compact/>);expect(screen.getByTestId("social-followers").textContent).toBe("3");
});
it("live Guest → A → B → Guest → A, generations and late notifications cannot restore stale values or an old dialog",()=>{
  AppStorage.setItem(SOCIAL_KEY,data("local",1),null);AppStorage.setItem(SOCIAL_KEY,data(A,2),A);AppStorage.setItem(SOCIAL_KEY,data(B,3),B);
  const view=render(<SocialStats compact/>);expect(screen.getByTestId("social-followers").textContent).toBe("1");fireEvent.click(screen.getByRole("button",{name:/Подписчики/}));
  for(const [user,count]of [[A,"2"],[B,"3"],[null,"1"],[A,"2"]]as const){act(()=>{const from=AppStorage.getActiveSpaceId();AppStorage.setUserId(user);Object.assign(state,{user:user?{id:user}:null,activeSpaceId:AppStorage.getActiveSpaceId(),authGeneration:state.authGeneration+1});spaceTabChannel.notifyLocal(from,state.activeSpaceId);});view.rerender(<SocialStats compact/>);expect(screen.getByTestId("social-followers").textContent).toBe(count);expect(screen.queryByRole("dialog")).toBeNull();act(()=>announce());expect(screen.getByTestId("social-followers").textContent).toBe(count);}
  state.isSpaceReady=false;state.authGeneration++;view.rerender(<SocialStats compact/>);expect(screen.getByTestId("social-followers").textContent).toBe("—");state.isSpaceReady=true;view.rerender(<SocialStats compact/>);expect(screen.getByTestId("social-followers").textContent).toBe("2");
});
