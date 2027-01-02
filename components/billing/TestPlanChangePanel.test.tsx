import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ru } from "@/lib/i18n/dictionaries/ru";
import { TestPlanChangePanel } from "./TestPlanChangePanel";

vi.mock("@/lib/context",()=>({useApp:()=>({dict:ru,lang:"ru"})}));
const t=ru.plans.change;
const base={enabled:true,canConfirm:true,userId:"owner",current:"Pro",pending:null};
const quote={from:"Pro",to:"Elite",kind:"upgrade",effectiveAt:"2027-01-01T00:00:00Z",estimatedDue:1845,credit:645,newMonthlyPrice:2490,currency:"USD"};
const response=(value:object)=>new Response(JSON.stringify(value));
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
describe("sandbox plan-change confirmation",()=>{
  it("previews first and submits only after a separate explicit click",async()=>{
    const fetcher=vi.fn().mockResolvedValueOnce(response(base)).mockResolvedValueOnce(response({userId:"owner",quote})).mockResolvedValueOnce(response({userId:"owner",current:"Pro",pending:{target_plan:"Elite",state:"scheduled",effective_at:quote.effectiveAt}}));
    vi.stubGlobal("fetch",fetcher);render(<TestPlanChangePanel userId="owner"/>);
    await screen.findByRole("combobox");
    fireEvent.change(screen.getByRole("combobox"),{target:{value:"Elite"}});
    fireEvent.click(screen.getByRole("button",{name:t.preview}));
    await screen.findByRole("button",{name:t.confirm});
    expect(fetcher).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button",{name:t.confirm}));
    await waitFor(()=>expect(screen.getByText(new RegExp(t.pending.replace(".","\\.")))).toBeTruthy());
    expect(JSON.parse(fetcher.mock.calls[2][1].body)).toMatchObject({action:"confirm",from:"Pro",to:"Elite",expectedDue:1845});
  });
  it("does not enable confirmation when the mutation flag is off",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(response({...base,canConfirm:false})).mockResolvedValueOnce(response({userId:"owner",quote})));
    render(<TestPlanChangePanel userId="owner"/>);
    await screen.findByRole("combobox");fireEvent.change(screen.getByRole("combobox"),{target:{value:"Elite"}});fireEvent.click(screen.getByRole("button",{name:t.preview}));
    expect((await screen.findByRole("button",{name:t.confirm}) as HTMLButtonElement).disabled).toBe(true);
  });
});
