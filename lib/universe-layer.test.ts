import { describe, expect, it } from "vitest";
import { closeUniverse, finishUniverse, getUniverseLayer, leaveUniverse, openUniverse } from "./universe-layer";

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

  it("remembers that the person came back from the site", () => {
    openUniverse(false, true);
    expect(getUniverseLayer()).toMatchObject({ mode: "on", back: true });
    closeUniverse();
    openUniverse(false);
    expect(getUniverseLayer().back).toBe(false);
    closeUniverse();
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
