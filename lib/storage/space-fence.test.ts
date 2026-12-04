import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eraseFenced, FenceError, readFenced, setFenceDepsForTests, writeFenced } from "./space-fence";
import { fakeLocks, type FakeLocks } from "./fake-locks.test-helper";

// The space fence (lib/storage/space-fence.ts): serialized writes between tabs, erase as a commit point, crash and timeout.

const S = "account:11111111-1111-1111-1111-111111111111";
const LOCK = `ayra:space-fence:${S}`;
let locks: FakeLocks;

/** Appends a line to record "log" in one fenced transaction (a read-modify-write). */
const append = (epoch: number, line: string) =>
  writeFenced(S, ["log"], epoch, (state) => ({ puts: { log: `${state.records.log ?? ""}${line};` }, value: line }));
const log = async () => (await readFenced(S, ["log"])).records.log;
const refusal = (p: Promise<unknown>) => p.then(() => "ok", (e) => (e instanceof FenceError ? e.reason : String(e)));

beforeEach(() => {
  locks = fakeLocks();
  setFenceDepsForTests({ idb: new IDBFactory(), locks, lockTimeoutMs: 200 });
});
afterEach(() => setFenceDepsForTests(null));

describe("concurrent writes between tabs", () => {
  it("both tabs read before either writes, then both write: both changes are kept (no lost update)", async () => {
    const tabA = await readFenced(S, ["log"]);
    const tabB = await readFenced(S, ["log"]);
    expect(tabA.records.log).toBeNull();
    expect(tabB.records.log).toBeNull();
    await Promise.all([append(tabA.epoch, "A"), append(tabB.epoch, "B")]);
    expect((await log())!.split(";").filter(Boolean).sort()).toEqual(["A", "B"]);
  });

  it("many interleaved writers: every change is kept exactly once", async () => {
    await Promise.all(Array.from({ length: 25 }, (_, i) => append(0, String(i))));
    expect((await log())!.split(";").filter(Boolean).map(Number).sort((a, b) => a - b)).toEqual(Array.from({ length: 25 }, (_, i) => i));
  });

  it("a write that fails inside its transaction (tab closed, error) leaves nothing, and the lock is free again", async () => {
    await append(0, "kept");
    const failed = writeFenced(S, ["log"], 0, () => {
      throw new Error("tab closed mid-write");
    });
    await expect(failed).rejects.toThrow("tab closed mid-write");
    expect(await log()).toBe("kept;");
    expect(locks.held()).toEqual([]);
  });
});

describe("erase as a commit point", () => {
  it("a write paused between its check and its commit: the erase waits for it, then deletes what it wrote", async () => {
    const pause = locks.pauseNext(LOCK, "shared");
    const write = append(0, "late");
    await pause.granted; // the writer holds the lock, its transaction not yet run
    let erased = false;
    const erase = eraseFenced(S, async () => {
      erased = true;
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(erased).toBe(false); // the exclusive phase has not started while the write is running
    pause.resume();
    expect(await write).toBe("late"); // begun before the erase: allowed to finish before its exclusive phase
    await erase;
    expect(erased).toBe(true);
    const after = await readFenced(S, ["log"]);
    expect(after.records.log).toBeNull();
    expect(after).toMatchObject({ epoch: 1, erase: "done" });
  });

  it("a write begun before the erase but reaching its commit after it is refused: nothing comes back", async () => {
    const { epoch } = await readFenced(S, ["log"]);
    await append(epoch, "old");
    await eraseFenced(S, async () => undefined);
    expect(await refusal(append(epoch, "resurrected"))).toBe("erased");
    expect(await log()).toBeNull();
  });

  it("an erase started in another tab while this tab waits for the lock: this tab's old write is refused afterwards", async () => {
    const { epoch } = await readFenced(S, ["log"]);
    const eraseHold = locks.pauseNext(LOCK, "exclusive");
    const erase = eraseFenced(S, async () => undefined);
    await eraseHold.granted;
    const write = refusal(append(epoch, "from the old tab"));
    eraseHold.resume();
    await erase;
    expect(await write).toBe("erased");
    expect(await log()).toBeNull();
  });

  it("after an erase a tab that read the new epoch writes normally", async () => {
    await append(0, "old");
    await eraseFenced(S, async () => undefined);
    const fresh = await readFenced(S, ["log"]);
    await append(fresh.epoch, "new");
    expect(await log()).toBe("new;");
  });

  it("the erase is reported finished only after the caller's erase finished; its failure rejects", async () => {
    const steps: string[] = [];
    await eraseFenced(S, async () => {
      steps.push("caller");
    }).then(() => steps.push("finished"));
    expect(steps).toEqual(["caller", "finished"]);
    await expect(eraseFenced(S, async () => {
      throw new Error("keys not removed");
    })).rejects.toThrow("keys not removed");
  });

  it("closed during the erase (after the commit point): records stay gone, old writes refused, state «started», a repeat finishes it", async () => {
    const { epoch } = await readFenced(S, ["log"]);
    await append(epoch, "old");
    await expect(eraseFenced(S, async () => {
      throw new Error("tab closed while removing keys");
    })).rejects.toThrow();
    const stopped = await readFenced(S, ["log"]);
    expect(stopped).toMatchObject({ epoch: 1, erase: "started" });
    expect(stopped.records.log).toBeNull();
    expect(locks.held()).toEqual([]);
    expect(await refusal(append(epoch, "old tab"))).toBe("erased");
    // a new write of the new epoch works: the fenced records of the stopped erase are already gone
    await append(stopped.epoch, "after");
    // the user repeats the erase: it erases again and finishes
    await eraseFenced(S, async () => undefined);
    const done = await readFenced(S, ["log"]);
    expect(done).toMatchObject({ epoch: 2, erase: "done" });
    expect(done.records.log).toBeNull();
  });

  it("a lock that is not released in time: the erase gives up (busy) without erasing anything, and can be repeated", async () => {
    await append(0, "kept");
    const hold = locks.pauseNext(LOCK, "shared");
    const stuck = append(0, "slow");
    await hold.granted;
    let ran = false;
    expect(await refusal(eraseFenced(S, async () => {
      ran = true;
    }))).toBe("busy");
    expect(ran).toBe(false);
    hold.resume();
    await stuck;
    expect(await log()).toBe("kept;slow;");
    await eraseFenced(S, async () => undefined);
    expect(await log()).toBeNull();
  });

  it("a write waiting longer than the limit for the lock is refused (busy), never written later", async () => {
    const hold = locks.pauseNext(LOCK, "exclusive");
    const erase = eraseFenced(S, async () => undefined);
    await hold.granted;
    expect(await refusal(append(0, "waited"))).toBe("busy");
    hold.resume();
    await erase;
    expect(await log()).toBeNull();
  });

  it("erasing one space leaves another space's records and epoch as they were", async () => {
    const other = "guest";
    await writeFenced(other, ["log"], 0, () => ({ puts: { log: "guest;" }, value: null }));
    await eraseFenced(S, async () => undefined);
    expect(await readFenced(other, ["log"])).toMatchObject({ epoch: 0, erase: "done", records: { log: "guest;" } });
  });
});

describe("support checked at run time", () => {
  it("without Web Locks nothing is written", async () => {
    setFenceDepsForTests({ idb: new IDBFactory(), locks: null });
    expect(await refusal(append(0, "x"))).toBe("unsupported");
  });

  it("without IndexedDB nothing is read or written, and an erase still runs the caller's part", async () => {
    setFenceDepsForTests({ idb: null, locks });
    expect(await refusal(readFenced(S, ["log"]))).toBe("unsupported");
    expect(await refusal(append(0, "x"))).toBe("unsupported");
    let ran = false;
    await eraseFenced(S, async () => {
      ran = true;
    });
    expect(ran).toBe(true);
  });

  it("a database that cannot be opened is unavailable, not a success", async () => {
    const broken = { open: () => { throw new Error("SecurityError"); } } as unknown as IDBFactory;
    setFenceDepsForTests({ idb: broken, locks });
    expect(await refusal(append(0, "x"))).toBe("unavailable");
    expect(await refusal(eraseFenced(S, async () => undefined))).toBe("unavailable");
  });
});
