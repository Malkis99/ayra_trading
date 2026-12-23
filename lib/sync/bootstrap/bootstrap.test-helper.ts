/** Test-only: a fake server that follows docs/sync-05b-eligibility-proposal.md §8–§9.1, an owner without a control record, tabs. */
import { A } from "../fixtures.test-helper";
import { asAccount, freshStore, liveOwner } from "../local/store.test-helper";
import type { AccountControl } from "../control";
import type { SyncLocalStore } from "../local/store";
import { ACCOUNT_DOMAINS } from "../registry";
import { fakeClock, fakeNetwork, tracked } from "../runtime/runtime.test-helper";
import { createSyncBootstrap, type BootstrapOptions, type SyncBootstrapCoordinator } from "./coordinator";
import type { BootstrapReadResult, BootstrapRequest, BootstrapTransport, ProvisionResult } from "./transport";

export const PROJECT = "test-project";
type Control = Pick<AccountControl, "dataEpoch" | "controlRevision" | "lifecycle">;
type Verdict = { status: "new_eligible" | "legacy" | "undetermined"; reason: string | null };

export const coverage = (state = "not_implemented") => ACCOUNT_DOMAINS.map((domain) => ({ domain, state }));
export function envelope(account: string, control: Control | null, verdict: Verdict = { status: "new_eligible", reason: null }) {
  const deleted = control?.lifecycle === "deleted";
  return {
    account, project: PROJECT, protocolVersion: 1, schemaVersion: 2, capabilities: ["bootstrap"],
    eligibility: control ? (deleted ? { status: "blocked", reason: "deleted" } : { status: "existing", reason: control.lifecycle }) : verdict,
    control, migration: "unavailable", timezonePolicy: "unavailable", head: control && !deleted ? "0" : null, coverage: coverage(), snapshot: null,
  };
}

type Step<T> = (perform: () => T, signal: AbortSignal) => T | Promise<T>;
/** `session` is whose cookie the browser holds: the server answers for it and never for an account named by the client. */
export class FakeBootstrapServer implements BootstrapTransport {
  readonly log: string[] = [];
  readonly requests: BootstrapRequest[] = [];
  readonly controls = new Map<string, Control>();
  readonly audits = new Map<string, number>();
  readonly verdicts = new Map<string, Verdict>();
  readScript: Array<Step<BootstrapReadResult>> = [];
  provisionScript: Array<Step<ProvisionResult>> = [];
  private sequence = 4;
  constructor(public session: () => string | null) {}

  readBootstrap(request: BootstrapRequest, signal: AbortSignal): Promise<BootstrapReadResult> {
    this.log.push("read"); this.requests.push(request);
    const user = this.session();
    const perform = (): BootstrapReadResult => user
      ? { kind: "answer", answer: envelope(user, this.controls.get(user) ?? null, this.verdicts.get(user)) } : { kind: "blocked", reason: "unauthenticated" };
    return this.play(this.readScript.shift(), perform, signal);
  }
  provision(request: BootstrapRequest, signal: AbortSignal): Promise<ProvisionResult> {
    this.log.push("provision"); this.requests.push(request);
    const user = this.session();
    const perform = (): ProvisionResult => {
      if (!user) return { kind: "blocked", reason: "unauthenticated" };
      const known = this.controls.get(user);
      if (known?.lifecycle === "deleted") return { kind: "blocked", reason: "account_deleted" };
      if (!known && (this.verdicts.get(user)?.status ?? "new_eligible") !== "new_eligible") return { kind: "not_eligible" };
      if (!known) {
        const n = String(++this.sequence);
        this.controls.set(user, { dataEpoch: n, controlRevision: n, lifecycle: "active" });
        this.audits.set(user, (this.audits.get(user) ?? 0) + 1);
      }
      const control = this.controls.get(user)!, audited = this.audits.has(user);
      return { kind: "answer", answer: { outcome: known ? "replay" : "provisioned", ...control, audit: audited ? "present" : "absent", provenance: audited ? "rpc" : "other_path" } };
    };
    return this.play(this.provisionScript.shift(), perform, signal);
  }
  private async play<T>(step: Step<T> | undefined, perform: () => T, signal: AbortSignal): Promise<T> {
    return step ? step(perform, signal) : perform();
  }
}

/** The owner starts signed in as A with NO control record known; `install` is what the product adapter will do. */
export function scenario() {
  const s = freshStore(), clock = fakeClock(), network = fakeNetwork();
  const o = liveOwner({ dataEpoch: null, controlRevision: null, lifecycle: "unknown" });
  const server = new FakeBootstrapServer(() => o.get().confirmedUserId);
  const installed: AccountControl[] = [], tabs: SyncBootstrapCoordinator[] = [];
  const install = (control: AccountControl) => {
    installed.push(control);
    o.set({ dataEpoch: control.dataEpoch, controlRevision: control.controlRevision, lifecycle: control.lifecycle });
  };
  const tab = (more: Partial<BootstrapOptions> = {}, store: SyncLocalStore = s.another()) => {
    const c = createSyncBootstrap({ store: tracked(store), transport: server, now: o.now, install, timers: clock.timers, monotonic: clock.monotonic,
      random: () => 1, network, ...more,
      config: { requestTimeoutMs: 5000, backoffBaseMs: 1000, backoffMaxMs: 8000, retryAfterMaxMs: 60_000, ...more.config } });
    tabs.push(c);
    return c;
  };
  /** another sign-in: a new generation and nothing known about control */
  const signIn = (id: string, generation: number) => o.set({ ...asAccount(id, generation), dataEpoch: null, controlRevision: null, lifecycle: "unknown" });
  const stopAll = () => Promise.all(tabs.map((t) => t.stop()));
  return { ...s, o, clock, network, server, installed, install, tab, signIn, stopAll, account: (id = A) => s.store.readAccount(PROJECT, id) };
}
