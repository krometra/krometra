import { describe, expect, it } from "vitest";
import type { DepthHit } from "./pickDepth";
import { useDepthPick } from "./useDepthPick";

const sampleHits: DepthHit[] = [
  { kind: "body", id: "b1", distance: 5 },
  { kind: "face", id: "f1", bodyId: "b1", distance: 2 },
  { kind: "edge", id: "e1", bodyId: "b1", distance: 2 },
];

describe("useDepthPick", () => {
  it("starts closed with empty state", () => {
    const depth = useDepthPick();

    expect(depth.isOpen.value).toBe(false);
    expect(depth.hits.value).toEqual([]);
    expect(depth.position.value).toBeNull();
    expect(depth.activeHit.value).toBeNull();
  });

  it("opens when at least two unique hits are collected", () => {
    const depth = useDepthPick();
    const pos = { x: 120, y: 240 };

    const opened = depth.open(sampleHits, pos);
    pos.x = 999;

    expect(opened).toBe(true);
    expect(depth.isOpen.value).toBe(true);
    expect(depth.position.value).toEqual({ x: 120, y: 240 });
    expect(depth.hits.value.map((h) => `${h.kind}:${h.id}`)).toEqual([
      "edge:e1",
      "face:f1",
      "body:b1",
    ]);
    expect(depth.activeHit.value).toEqual(depth.hits.value[0]);
  });

  it("forwards collect options when opening", () => {
    const depth = useDepthPick();

    expect(depth.open(sampleHits, { x: 10, y: 20 }, { maxDistance: 2 })).toBe(true);
    expect(depth.hits.value.map((h) => `${h.kind}:${h.id}`)).toEqual([
      "edge:e1",
      "face:f1",
    ]);

    expect(depth.open(sampleHits, { x: 10, y: 20 }, { maxItems: 1 })).toBe(false);
    expect(depth.isOpen.value).toBe(false);
  });

  it("refuses to open for zero, one, or duplicate-only hits and closes if already open", () => {
    const depth = useDepthPick();

    expect(depth.open([], { x: 0, y: 0 })).toBe(false);
    expect(depth.isOpen.value).toBe(false);

    expect(depth.open([{ kind: "body", id: "b1", distance: 1 }], { x: 0, y: 0 })).toBe(false);
    expect(depth.isOpen.value).toBe(false);

    expect(depth.open(sampleHits, { x: 10, y: 10 })).toBe(true);
    expect(
      depth.open(
        [
          { kind: "face", id: "f1", bodyId: "b1", distance: 4 },
          { kind: "face", id: "f1", bodyId: "b1", distance: 1 },
        ],
        { x: 20, y: 20 },
      ),
    ).toBe(false);
    expect(depth.isOpen.value).toBe(false);
    expect(depth.hits.value).toEqual([]);
    expect(depth.position.value).toBeNull();
    expect(depth.activeHit.value).toBeNull();
  });

  it("validates hold duration and pointer movement in tryOpenFromHold", () => {
    const depth = useDepthPick({ holdMs: 300, maxMovePx: 5 });

    expect(depth.tryOpenFromHold(299, 0, sampleHits, { x: 1, y: 2 })).toBe(false);
    expect(depth.isOpen.value).toBe(false);

    expect(depth.tryOpenFromHold(500, 6, sampleHits, { x: 1, y: 2 })).toBe(false);
    expect(depth.isOpen.value).toBe(false);

    expect(depth.tryOpenFromHold(300, 5, [{ kind: "body", id: "only", distance: 1 }], { x: 1, y: 2 })).toBe(false);
    expect(depth.isOpen.value).toBe(false);

    expect(depth.tryOpenFromHold(300, 5, sampleHits, { x: 30, y: 40 })).toBe(true);
    expect(depth.isOpen.value).toBe(true);
    expect(depth.position.value).toEqual({ x: 30, y: 40 });
    expect(depth.hits.value).toHaveLength(3);
  });

  it("cycles activeHit with wrap-around and supports explicit current key", () => {
    const depth = useDepthPick();

    expect(depth.cycleNext()).toBeNull();
    expect(depth.activeHit.value).toBeNull();

    depth.open(sampleHits, { x: 0, y: 0 });
    expect(depth.activeHit.value?.id).toBe("e1");

    expect(depth.cycleNext()?.id).toBe("f1");
    expect(depth.cycleNext()?.id).toBe("b1");
    expect(depth.cycleNext()?.id).toBe("e1");

    expect(depth.cycleNext({ kind: "face", bodyId: "b1", id: "f1" })?.id).toBe("b1");
    expect(depth.activeHit.value?.id).toBe("b1");
  });

  it("selects a hit and resets menu state", () => {
    const depth = useDepthPick();
    depth.open(sampleHits, { x: 50, y: 60 });
    const target = depth.hits.value[1];

    const selected = depth.select(target);

    expect(selected).toEqual(target);
    expect(depth.isOpen.value).toBe(false);
    expect(depth.hits.value).toEqual([]);
    expect(depth.position.value).toBeNull();
    expect(depth.activeHit.value).toBeNull();
  });

  it("closes and clears all reactive fields", () => {
    const depth = useDepthPick();
    depth.open(sampleHits, { x: 15, y: 25 });

    depth.close();

    expect(depth.isOpen.value).toBe(false);
    expect(depth.hits.value).toEqual([]);
    expect(depth.position.value).toBeNull();
    expect(depth.activeHit.value).toBeNull();
  });
});
