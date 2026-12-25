import { describe, expect, it } from "vitest";
import { closeUniverse, finishUniverse, getUniverseLayer, leaveUniverse, openUniverse, readUniverseWorld } from "./universe-layer";

describe("universe layer", () => {
  it("stays while the flight changes the page, and goes away after it", () => {
    openUniverse(true);
    expect(getUniverseLayer()).toMatchObject({ mode: "on", appear: true });
    leaveUniverse();
    closeUniverse(); // the /universe page unmounts under the frame
    expect(getUniverseLayer().mode).toBe("leaving");
    finishUniverse();
    expect(getUniverseLayer()).toMatchObject({ mode: "off", appear: false });
  });

  it("remembers the world the person comes back from, known worlds only", () => {
    openUniverse(false, readUniverseWorld("trading"));
    expect(getUniverseLayer()).toMatchObject({ mode: "on", from: "trading" });
    closeUniverse();
    expect([null, "", "academy", "<script>"].map(readUniverseWorld)).toEqual([null, null, null, null]);
  });

  it("closes with the page when there is no flight", () => {
    openUniverse(false);
    closeUniverse();
    expect(getUniverseLayer().mode).toBe("off");
    leaveUniverse();
    expect(getUniverseLayer().mode).toBe("off");
  });

  it("gets a new frame when the Universe is opened again during the flight", () => {
    openUniverse(false);
    const { key } = getUniverseLayer();
    leaveUniverse();
    openUniverse(false);
    expect(getUniverseLayer()).toMatchObject({ mode: "on", key: key + 1 });
    closeUniverse();
  });
});
