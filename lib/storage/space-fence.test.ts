import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eraseFenced, FENCE_OPEN_TIMEOUT_MS, FenceError, fenceDeletedSpaces, fenceHolds, markFenceDeleted, readFenced, setFenceDepsForTests, writeFenced } from "./space-fence";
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

let idb: IDBFactory;
beforeEach(() => {
  localStorage.clear();
  locks = fakeLocks();
  idb = new IDBFactory();
  setFenceDepsForTests({ idb, locks, lockTimeoutMs: 200 });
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
    // a new tab, of the new epoch, is refused too while the erase is unfinished: nothing is saved in the middle of it
    expect(await refusal(append(stopped.epoch, "after"))).toBe("unfinished");
    expect(await log()).toBeNull();
    // the user repeats the erase: it takes the free lock, erases again and finishes
    await eraseFenced(S, async () => undefined);
    const done = await readFenced(S, ["log"]);
    expect(done).toMatchObject({ epoch: 2, erase: "done" });
    expect(done.records.log).toBeNull();
    // only now new writes are saved again
    await append(done.epoch, "after");
    expect(await log()).toBe("after;");
  });

  it("started → tab closed → new write refused → repeated erase → done: no deadlock, no write in between", async () => {
    await append(0, "old");
    // the erasing tab is closed after the commit point: its lock is released by the browser, its state stays «started»
    await expect(eraseFenced(S, () => new Promise<never>((_, reject) => setTimeout(() => reject(new Error("tab closed")), 5)))).rejects.toThrow("tab closed");
    expect(locks.held()).toEqual([]);
    const stopped = await readFenced(S, ["log"]);
    expect(stopped).toMatchObject({ epoch: 1, erase: "started", records: { log: null } });
    expect(await fenceHolds(S)).toBe(true); // the unfinished erase is still found
    // a new write in another tab: refused, nothing stored, the state unchanged
    expect(await refusal(append(stopped.epoch, "new"))).toBe("unfinished");
    expect(await readFenced(S, ["log"])).toMatchObject({ epoch: 1, erase: "started", records: { log: null } });
    expect(locks.held()).toEqual([]);
    // the repeated erase gets the lock at once and finishes
    await eraseFenced(S, async () => undefined);
    expect(await readFenced(S, ["log"])).toMatchObject({ epoch: 2, erase: "done", records: { log: null } });
    expect(await fenceHolds(S)).toBe(false);
  });

  it("an erase refused inside the lock (the space became active while it waited) changes nothing at all", async () => {
    await append(0, "kept");
    let active = false;
    const allowed = () => {
      if (active) throw new Error("the space is active");
    };
    const hold = locks.pauseNext(LOCK, "shared");
    const write = append(0, "running");
    await hold.granted; // a write of the space holds the lock shared
    let ran = false;
    const erase = refusal(eraseFenced(S, async () => {
      ran = true;
    }, allowed));
    await new Promise((r) => setTimeout(r, 20));
    active = true; // meanwhile this tab switched into the space
    hold.resume();
    await write;
    expect(await erase).toBe("Error: the space is active");
    expect(ran).toBe(false);
    // no destructive commit: the records, the epoch and the erase state are as before
    expect(await readFenced(S, ["log"])).toMatchObject({ epoch: 0, erase: "done", records: { log: "kept;running;" } });
    expect(locks.held()).toEqual([]);
    await append(0, "still writable");
    expect(await log()).toBe("kept;running;still writable;");
  });

  it("an erase refused before it waits for the lock changes nothing either", async () => {
    await append(0, "kept");
    await expect(eraseFenced(S, async () => undefined, () => {
      throw new Error("active");
    })).rejects.toThrow("active");
    expect(await readFenced(S, ["log"])).toMatchObject({ epoch: 0, erase: "done", records: { log: "kept;" } });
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

describe("finding what is left (fenceHolds)", () => {
  it("nothing stored: false; a record: true; after a finished erase: false", async () => {
    expect(await fenceHolds(S)).toBe(false);
    await append(0, "x");
    expect(await fenceHolds(S)).toBe(true);
    expect(await fenceHolds("guest")).toBe(false);
    await eraseFenced(S, async () => undefined);
    expect(await fenceHolds(S)).toBe(false);
  });

  it("a database of a newer version that this code cannot open: rejects, never «nothing left»", async () => {
    await new Promise<void>((resolve, reject) => {
      const req = idb.open("ayra_space_fence", 2); // left by a newer app version
      req.onupgradeneeded = () => {
        req.result.createObjectStore("spaces");
        req.result.createObjectStore("records");
      };
      req.onsuccess = () => {
        req.result.close();
        resolve();
      };
      req.onerror = () => reject(req.error);
    });
    expect(await refusal(fenceHolds(S))).toBe("unavailable");
    expect(await refusal(readFenced(S, ["log"]))).toBe("unavailable");
    expect(await refusal(append(0, "x"))).toBe("unavailable");
    expect(await refusal(eraseFenced(S, async () => undefined))).toBe("unavailable"); // never reported erased
  });

  it("a database that cannot be opened: rejects", async () => {
    setFenceDepsForTests({ idb: { open: () => { throw new Error("SecurityError"); } } as unknown as IDBFactory, locks });
    expect(await refusal(fenceHolds(S))).toBe("unavailable");
  });

  it("without IndexedDB: rejects (whether anything is left cannot be checked)", async () => {
    setFenceDepsForTests({ idb: null, locks });
    expect(await refusal(fenceHolds(S))).toBe("unavailable");
  });
});

describe("support checked at run time", () => {
  it("without Web Locks nothing is written", async () => {
    setFenceDepsForTests({ idb: new IDBFactory(), locks: null });
    expect(await refusal(append(0, "x"))).toBe("unsupported");
  });

  it("without IndexedDB nothing is read or written, and an erase is refused before the caller's part runs", async () => {
    setFenceDepsForTests({ idb: null, locks });
    expect(await refusal(readFenced(S, ["log"]))).toBe("unsupported");
    expect(await refusal(append(0, "x"))).toBe("unsupported");
    let ran = false;
    expect(await refusal(eraseFenced(S, async () => {
      ran = true;
    }))).toBe("unavailable");
    expect(ran).toBe(false);
  });

  it("a database that cannot be opened is unavailable, not a success", async () => {
    const broken = { open: () => { throw new Error("SecurityError"); } } as unknown as IDBFactory;
    setFenceDepsForTests({ idb: broken, locks });
    expect(await refusal(append(0, "x"))).toBe("unavailable");
    let ran = false;
    expect(await refusal(eraseFenced(S, async () => { ran = true; }))).toBe("unavailable");
    expect(ran).toBe(false);
  });
});

describe("the state cannot be checked: unknown, never empty (final audit P0, owner decision 2026-12-05)", () => {
  /** The old device registry of round 4 (removed): whatever it holds must change nothing. */
  const OLD_REGISTRY = "ayra_space_fence_spaces";
  const registries: [string, string | null][] = [
    ["absent", null],
    ["empty []", "[]"],
    ["damaged", "{broken"],
    ["listing another space only", JSON.stringify(["guest"])],
    ["listing this space", JSON.stringify([S])],
  ];
  const off = () => setFenceDepsForTests({ idb: null, locks });
  const on = () => setFenceDepsForTests({ idb, locks, lockTimeoutMs: 200 });

  for (const [what, value] of registries) {
    it(`records stored, old registry ${what}, IndexedDB off: unknown → check rejects, erase refused before anything runs; on again: all there, the repeat erases`, async () => {
      await append(0, "kept");
      if (value === null) localStorage.removeItem(OLD_REGISTRY);
      else localStorage.setItem(OLD_REGISTRY, value);
      off();
      expect(await refusal(fenceHolds(S))).toBe("unavailable");
      let ran = false;
      expect(await refusal(eraseFenced(S, async () => { ran = true; }))).toBe("unavailable");
      expect(ran).toBe(false); // the caller's erase never ran
      expect(locks.held()).toEqual([]);
      on(); // the same database, reachable again
      expect(await readFenced(S, ["log"])).toMatchObject({ epoch: 0, erase: "done", records: { log: "kept;" } });
      await eraseFenced(S, async () => undefined);
      expect(await fenceHolds(S)).toBe(false);
      expect(await readFenced(S, ["log"])).toMatchObject({ epoch: 1, erase: "done", records: { log: null } });
    });
  }

  it("only an erase stopped after its commit point («started»), IndexedDB off: refused; on again: the repeat reaches «done»", async () => {
    await append(0, "x");
    expect(await refusal(eraseFenced(S, async () => { throw new Error("tab closed"); }))).toContain("tab closed");
    expect(await readFenced(S, [])).toMatchObject({ erase: "started" });
    off();
    expect(await refusal(fenceHolds(S))).toBe("unavailable");
    expect(await refusal(eraseFenced(S, async () => undefined))).toBe("unavailable");
    on();
    expect(await readFenced(S, [])).toMatchObject({ epoch: 1, erase: "started" }); // not touched by the refused repeat
    await eraseFenced(S, async () => undefined);
    expect(await readFenced(S, [])).toMatchObject({ epoch: 2, erase: "done" });
  });

  it("a browser that never had IndexedDB: nothing is read or written (unsupported), and an erase is refused too (unknown)", async () => {
    off();
    expect(await refusal(readFenced(S, ["log"]))).toBe("unsupported");
    expect(await refusal(append(0, "x"))).toBe("unsupported");
    expect(await refusal(fenceHolds(S))).toBe("unavailable");
    let ran = false;
    expect(await refusal(eraseFenced(S, async () => { ran = true; }))).toBe("unavailable");
    expect(ran).toBe(false);
  });

  it("the database does not open in time (temporarily unavailable): the erase is refused, the caller's part never runs", async () => {
    const hanging = { open: () => ({}) } as unknown as IDBFactory; // never answers
    setFenceDepsForTests({ idb: hanging, locks, lockTimeoutMs: 200 });
    let ran = false;
    expect(await refusal(eraseFenced(S, async () => { ran = true; }))).toBe("unavailable");
    expect(ran).toBe(false);
    expect(await refusal(fenceHolds(S))).toBe("unavailable");
  }, FENCE_OPEN_TIMEOUT_MS * 3);

  it("two spaces erased at once while IndexedDB is off: both refused, nothing changed; on again: both erased, each on its own", async () => {
    const G = "guest";
    await append(0, "s");
    await writeFenced(G, ["log"], 0, () => ({ puts: { log: "g;" }, value: null }));
    off();
    const both = await Promise.all([refusal(eraseFenced(S, async () => undefined)), refusal(eraseFenced(G, async () => undefined))]);
    expect(both).toEqual(["unavailable", "unavailable"]);
    on();
    expect((await readFenced(G, ["log"])).records.log).toBe("g;");
    expect(await log()).toBe("s;");
    await Promise.all([eraseFenced(S, async () => undefined), eraseFenced(G, async () => undefined)]);
    expect(await fenceHolds(S)).toBe(false);
    expect(await fenceHolds(G)).toBe(false);
    expect(await readFenced(G, [])).toMatchObject({ epoch: 1, erase: "done" });
    expect(await readFenced(S, [])).toMatchObject({ epoch: 1, erase: "done" });
  });

  it("no marker of its own: a fenced write stores nothing outside the database", async () => {
    await append(0, "x");
    expect(Object.keys(localStorage)).toEqual([]);
  });
});

describe("the writer is checked after the lock and right before the commit (final audit P1)", () => {
  class NotOwner extends Error {}

  it("a write waiting for the lock while its owner changed is refused and changes nothing", async () => {
    let owner = true;
    let release!: () => void;
    void locks.request(LOCK, { mode: "exclusive" }, () => new Promise<void>((r) => (release = r)));
    const write = writeFenced(S, ["log"], 0, () => ({ puts: { log: "x;" }, value: null }), () => {
      if (!owner) throw new NotOwner();
    });
    await new Promise((r) => setTimeout(r, 10));
    owner = false;
    release();
    await expect(write).rejects.toBeInstanceOf(NotOwner);
    expect(await log()).toBeNull();
  });

  it("the owner changing between the lock and the transaction (while the database opens) is caught inside the transaction", async () => {
    let owner = true;
    let checks = 0;
    const opening = new Proxy(idb, {
      get(target, prop) {
        if (prop === "open") return (...args: Parameters<IDBFactory["open"]>) => {
          owner = false; // after the check at the lock, before the transaction
          return target.open(...args);
        };
        const v = Reflect.get(target, prop);
        return typeof v === "function" ? v.bind(target) : v;
      },
    });
    setFenceDepsForTests({ idb: opening, locks, lockTimeoutMs: 200 });
    const write = writeFenced(S, ["log"], 0, () => ({ puts: { log: "x;" }, value: null }), () => {
      checks++;
      if (!owner) throw new NotOwner();
    });
    await expect(write).rejects.toBeInstanceOf(NotOwner);
    expect(checks).toBe(2); // passed at the lock, refused in the transaction
    setFenceDepsForTests({ idb, locks, lockTimeoutMs: 200 });
    expect(await log()).toBeNull();
  });
});

describe("AC-4a: the deleted mark of a space", () => {
  it("reading the marks never creates the database; marking creates it and keeps the epoch", async () => {
    expect(await fenceDeletedSpaces()).toEqual([]);
    expect((await idb.databases()).map((d) => d.name)).toEqual([]);
    await writeFenced(S, ["log"], 0, () => ({ puts: { log: "a" }, value: null }));
    await markFenceDeleted(S);
    expect(await fenceDeletedSpaces()).toEqual([S]);
    expect(await readFenced(S, ["log"])).toMatchObject({ epoch: 0, erase: "done", deleted: true, records: { log: "a" } });
  });

  it("a marked space refuses every write inside the transaction (deleted); the mark is not data: fenceHolds counts only records", async () => {
    await markFenceDeleted(S);
    expect(await refusal(append(0, "x"))).toBe("deleted");
    expect(await fenceHolds(S)).toBe(false);
  });

  it("without IndexedDB marking and reading reject (unavailable): never taken for none", async () => {
    setFenceDepsForTests({ idb: null, locks, lockTimeoutMs: 200 });
    expect(await refusal(markFenceDeleted(S))).toBe("unavailable");
    expect(await refusal(fenceDeletedSpaces())).toBe("unavailable");
  });
});
