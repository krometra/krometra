import { describe, expect, it } from "vitest";
import {
  DEFAULT_DEPTH_HOLD_MS,
  DEFAULT_DEPTH_MAX_MOVE_PX,
  collectDepthHits,
  nextDepthHit,
  shouldOpenDepthMenu,
  type DepthHit,
} from "./pickDepth";

describe("collectDepthHits", () => {
  it("filters invalid distances and respects maxDistance", () => {
    const hits: DepthHit[] = [
      { kind: "body", id: "b1", distance: Number.NaN },
      { kind: "body", id: "b2", distance: Number.POSITIVE_INFINITY },
      { kind: "body", id: "b3", distance: Number.NEGATIVE_INFINITY },
      { kind: "body", id: "b4", distance: -0.1 },
      { kind: "body", id: "b5", distance: 0 },
      { kind: "body", id: "b6", distance: 5 },
      { kind: "body", id: "b7", distance: 10.01 },
    ];

    const result = collectDepthHits(hits, { maxDistance: 10 });
    expect(result.map((h) => h.id)).toEqual(["b5", "b6"]);
  });

  it("sorts by distance, then kind priority (edge < face < body < plane), then id", () => {
    const hits: DepthHit[] = [
      { kind: "plane", id: "xy", distance: 2 },
      { kind: "body", id: "b1", distance: 2 },
      { kind: "face", id: "f2", distance: 2 },
      { kind: "face", id: "f1", distance: 2 },
      { kind: "edge", id: "e1", distance: 2 },
      { kind: "plane", id: "xz", distance: 1 },
      { kind: "edge", id: "e2", distance: 3 },
    ];

    const result = collectDepthHits(hits);
    expect(result.map((h) => `${h.kind}:${h.id}`)).toEqual([
      "plane:xz",
      "edge:e1",
      "face:f1",
      "face:f2",
      "body:b1",
      "plane:xy",
      "edge:e2",
    ]);
  });

  it("deduplicates by (kind, bodyId, id) keeping the closest hit by default", () => {
    const hits: DepthHit[] = [
      { kind: "face", bodyId: "b1", id: "f1", distance: 5, label: "far" },
      { kind: "face", bodyId: "b1", id: "f1", distance: 2, label: "near" },
      { kind: "face", bodyId: "b2", id: "f1", distance: 3, label: "other-body" },
      { kind: "face", id: "f1", distance: 4, label: "no-body" },
      { kind: "edge", bodyId: "b1", id: "f1", distance: 6, label: "edge-same-id" },
    ];

    const deduped = collectDepthHits(hits);
    expect(deduped).toEqual([
      { kind: "face", bodyId: "b1", id: "f1", distance: 2, label: "near" },
      { kind: "face", bodyId: "b2", id: "f1", distance: 3, label: "other-body" },
      { kind: "face", id: "f1", distance: 4, label: "no-body" },
      { kind: "edge", bodyId: "b1", id: "f1", distance: 6, label: "edge-same-id" },
    ]);

    const raw = collectDepthHits(hits, { dedupe: false });
    expect(raw).toHaveLength(5);
    expect(raw[0]?.label).toBe("near");
    expect(raw[3]?.label).toBe("far");
  });

  it("limits output length only when maxItems is positive", () => {
    const hits: DepthHit[] = [
      { kind: "body", id: "b1", distance: 1 },
      { kind: "body", id: "b2", distance: 2 },
      { kind: "body", id: "b3", distance: 3 },
    ];

    expect(collectDepthHits(hits, { maxItems: 2 }).map((h) => h.id)).toEqual(["b1", "b2"]);
    expect(collectDepthHits(hits, { maxItems: 0 }).map((h) => h.id)).toEqual(["b1", "b2", "b3"]);
    expect(collectDepthHits(hits, { maxItems: -1 }).map((h) => h.id)).toEqual(["b1", "b2", "b3"]);
  });

  it("preserves optional metadata and does not mutate input", () => {
    const input: DepthHit[] = [
      { kind: "face", id: "f2", bodyId: "b1", distance: 8, label: "Задняя", point: [1, 2, 3] },
      { kind: "face", id: "f1", bodyId: "b1", distance: 2, label: "Передняя", point: [0, 0, 1] },
    ];
    const snapshot = [...input];

    const result = collectDepthHits(input);
    expect(input).toEqual(snapshot);
    expect(result[0]).toEqual({
      kind: "face",
      id: "f1",
      bodyId: "b1",
      distance: 2,
      label: "Передняя",
      point: [0, 0, 1],
    });
  });
});

describe("nextDepthHit", () => {
  const hits: DepthHit[] = [
    { kind: "edge", bodyId: "b1", id: "e1", distance: 1 },
    { kind: "face", bodyId: "b1", id: "f1", distance: 2 },
    { kind: "face", bodyId: "b2", id: "f1", distance: 3 },
  ];

  it("returns null for an empty list", () => {
    expect(nextDepthHit([])).toBeNull();
    expect(nextDepthHit([], { kind: "edge", bodyId: "b1", id: "e1" })).toBeNull();
  });

  it("returns the first hit when current is omitted or missing", () => {
    expect(nextDepthHit(hits)).toBe(hits[0]);
    expect(nextDepthHit(hits, { kind: "body", id: "unknown" })).toBe(hits[0]);
    expect(nextDepthHit(hits, { kind: "face", bodyId: "b3", id: "f1" })).toBe(hits[0]);
  });

  it("cycles through hits matching (kind, bodyId, id)", () => {
    expect(nextDepthHit(hits, { kind: "edge", bodyId: "b1", id: "e1" })).toBe(hits[1]);
    expect(nextDepthHit(hits, { kind: "face", bodyId: "b1", id: "f1" })).toBe(hits[2]);
    expect(nextDepthHit(hits, { kind: "face", bodyId: "b2", id: "f1" })).toBe(hits[0]);
  });

  it("treats undefined bodyId as empty string when matching", () => {
    const planeHits: DepthHit[] = [
      { kind: "plane", id: "xy", distance: 1 },
      { kind: "plane", id: "xz", distance: 2 },
    ];
    expect(nextDepthHit(planeHits, { kind: "plane", id: "xy" })).toBe(planeHits[1]);
    expect(nextDepthHit(planeHits, { kind: "plane", bodyId: "", id: "xy" })).toBe(planeHits[1]);
  });
});

describe("shouldOpenDepthMenu", () => {
  it("uses default thresholds (400 ms, 6 px)", () => {
    expect(DEFAULT_DEPTH_HOLD_MS).toBe(400);
    expect(DEFAULT_DEPTH_MAX_MOVE_PX).toBe(6);

    expect(shouldOpenDepthMenu(400, 6)).toBe(true);
    expect(shouldOpenDepthMenu(650, 0)).toBe(true);
    expect(shouldOpenDepthMenu(399, 0)).toBe(false);
    expect(shouldOpenDepthMenu(400, 6.1)).toBe(false);
    expect(shouldOpenDepthMenu(400, -1)).toBe(false);
    expect(shouldOpenDepthMenu(Number.NaN, 0)).toBe(false);
    expect(shouldOpenDepthMenu(500, Number.POSITIVE_INFINITY)).toBe(false);
  });

  it("supports custom config thresholds", () => {
    expect(shouldOpenDepthMenu(250, 8, { holdMs: 250, maxMovePx: 10 })).toBe(true);
    expect(shouldOpenDepthMenu(249, 8, { holdMs: 250, maxMovePx: 10 })).toBe(false);
    expect(shouldOpenDepthMenu(500, 11, { holdMs: 250, maxMovePx: 10 })).toBe(false);
  });
});
