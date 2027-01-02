import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";
import { authorizedTestConfig } from "@/lib/billing/test-session";
import { planChangesEnabled, testLedger, preparePlanChange, submitPlanChange } from "@/lib/billing/creem-test-ledger";
vi.mock("@/lib/billing/test-session", () => ({ authorizedTestConfig: vi.fn() }));
vi.mock("@/lib/billing/creem-test-ledger", () => ({ testLedger: vi.fn(), planChangesEnabled: vi.fn(), preparePlanChange: vi.fn(), submitPlanChange: vi.fn(), getPlanChangeState: vi.fn() }));
const config = { userId: "owner", key: "creem_test_fixture", secret: "secret", origin: "http://localhost", products: { Pro: "prod_Pro", Elite: "prod_Elite" } };
function req(body: object, origin="http://localhost") { return new Request("http://localhost/api/billing/creem-test/change",{method:"POST",headers:{origin,"Content-Type":"application/json"},body:JSON.stringify(body)}); }
afterEach(()=>{vi.resetAllMocks();});
describe("sandbox plan-change route",()=>{
  it("fails closed without the authenticated sandbox owner or feature flag",async()=>{
    vi.mocked(authorizedTestConfig).mockResolvedValue(null);
    expect((await POST(req({action:"confirm",from:"Pro",to:"Elite",expectedDue:1800}))).status).toBe(404);
    expect(submitPlanChange).not.toHaveBeenCalled();
  });
  it("rejects cross-origin and non-integer confirmation amounts",async()=>{
    vi.mocked(authorizedTestConfig).mockResolvedValue(config);vi.mocked(planChangesEnabled).mockReturnValue(true);
    vi.mocked(testLedger).mockReturnValue({} as NonNullable<ReturnType<typeof testLedger>>);
    expect((await POST(req({action:"confirm",from:"Pro",to:"Elite",expectedDue:1800},"https://else.example"))).status).toBe(403);
    expect((await POST(req({action:"confirm",from:"Pro",to:"Elite",expectedDue:1.5}))).status).toBe(400);
    expect(submitPlanChange).not.toHaveBeenCalled();
  });
  it("uses the server quote for preview and never submits a payment",async()=>{
    vi.mocked(authorizedTestConfig).mockResolvedValue(config);vi.mocked(planChangesEnabled).mockReturnValue(true);
    vi.mocked(testLedger).mockReturnValue({} as NonNullable<ReturnType<typeof testLedger>>);
    vi.mocked(preparePlanChange).mockResolvedValue({quote:{from:"Pro",to:"Elite",kind:"upgrade",estimatedDue:1845,credit:645,newMonthlyPrice:2490,currency:"USD",effectiveAt:"2027-01-01T00:00:00Z"},order:{userId:"owner",plan:"Pro",requestId:"r",checkoutId:"ch_1",expires:0},latest:"tran_1"});
    const response=await POST(req({action:"preview",from:"Pro",to:"Elite",expectedDue:0}));
    expect((await response.json()).quote.estimatedDue).toBe(1845);
    expect(submitPlanChange).not.toHaveBeenCalled();
  });
});
