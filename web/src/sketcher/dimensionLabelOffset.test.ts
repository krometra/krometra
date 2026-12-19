import { describe, expect, it } from "vitest";
import {
  dragLabelOffset,
  hitTestDimensionLabel,
  pruneLabelOffsets,
  resolveLabelPosition,
  updateLabelOffsetMap,
  type DimensionLabelOffsetMap,
} from "./dimensionLabelOffset";

describe("resolveLabelPosition", () => {
  it("returns anchor copy when offset is undefined", () => {
    const anchor = { x: 10, y: -4 };
    const result = resolveLabelPosition(anchor);
    expect(result).toEqual({ x: 10, y: -4 });
    expect(result).not.toBe(anchor);
  });

  it("adds offset to anchor", () => {
    expect(resolveLabelPosition({ x: 10, y: -4 }, { dx: 3.5, dy: 7 })).toEqual({
      x: 13.5,
      y: 3,
    });
  });
});

describe("dragLabelOffset", () => {
  it("computes raw offset relative to anchor", () => {
    expect(dragLabelOffset({ x: 2, y: 5 }, { x: 9, y: 1 })).toEqual({
      dx: 7,
      dy: -4,
    });
  });

  it("snaps offset components to snapStep", () => {
    expect(
      dragLabelOffset({ x: 0, y: 0 }, { x: 12.3, y: -7.6 }, { snapStep: 5 }),
    ).toEqual({ dx: 10, dy: -10 });
  });

  it("normalizes negative zero after snapping", () => {
    const result = dragLabelOffset({ x: 0, y: 0 }, { x: -0.1, y: -0.2 }, { snapStep: 5 });
    expect(Object.is(result.dx, 0)).toBe(true);
    expect(Object.is(result.dy, 0)).toBe(true);
  });

  it("ignores non-positive or non-finite snapStep", () => {
    expect(
      dragLabelOffset({ x: 0, y: 0 }, { x: 3.4, y: 1.7 }, { snapStep: 0 }),
    ).toEqual({ dx: 3.4, dy: 1.7 });
    expect(
      dragLabelOffset({ x: 0, y: 0 }, { x: 3.4, y: 1.7 }, { snapStep: -2 }),
    ).toEqual({ dx: 3.4, dy: 1.7 });
    expect(
      dragLabelOffset({ x: 0, y: 0 }, { x: 3.4, y: 1.7 }, { snapStep: Number.NaN }),
    ).toEqual({ dx: 3.4, dy: 1.7 });
  });

  it("clamps offset vector length to maxDistance", () => {
    const result = dragLabelOffset(
      { x: 0, y: 0 },
      { x: 30, y: 40 },
      { maxDistance: 10 },
    );
    expect(result.dx).toBeCloseTo(6, 10);
    expect(result.dy).toBeCloseTo(8, 10);
    expect(Math.hypot(result.dx, result.dy)).toBeCloseTo(10, 10);
  });

  it("does not scale offset shorter than maxDistance", () => {
    expect(
      dragLabelOffset({ x: 1, y: 1 }, { x: 4, y: 5 }, { maxDistance: 10 }),
    ).toEqual({ dx: 3, dy: 4 });
  });

  it("returns zero offset when maxDistance is zero", () => {
    expect(
      dragLabelOffset({ x: 0, y: 0 }, { x: 5, y: 5 }, { maxDistance: 0 }),
    ).toEqual({ dx: 0, dy: 0 });
  });

  it("applies snapStep before maxDistance", () => {
    const result = dragLabelOffset(
      { x: 0, y: 0 },
      { x: 12, y: 12 },
      { snapStep: 10, maxDistance: 10 },
    );
    expect(result.dx).toBeCloseTo(Math.SQRT1_2 * 10, 10);
    expect(result.dy).toBeCloseTo(Math.SQRT1_2 * 10, 10);
  });
});

describe("updateLabelOffsetMap", () => {
  it("adds or updates offset without mutating input map", () => {
    const initial: DimensionLabelOffsetMap = { d1: { dx: 1, dy: 2 } };
    const updated = updateLabelOffsetMap(initial, "d2", { dx: 5, dy: -3 });

    expect(initial).toEqual({ d1: { dx: 1, dy: 2 } });
    expect(updated).toEqual({
      d1: { dx: 1, dy: 2 },
      d2: { dx: 5, dy: -3 },
    });
    expect(updated).not.toBe(initial);
  });

  it("removes entry when offset is zero by default", () => {
    const initial: DimensionLabelOffsetMap = {
      d1: { dx: 4, dy: 5 },
      d2: { dx: 1, dy: 1 },
    };
    const updated = updateLabelOffsetMap(initial, "d1", { dx: 0, dy: 0 });

    expect(initial).toEqual({
      d1: { dx: 4, dy: 5 },
      d2: { dx: 1, dy: 1 },
    });
    expect(updated).toEqual({ d2: { dx: 1, dy: 1 } });
  });

  it("removes entry when both components are within epsilon", () => {
    const initial: DimensionLabelOffsetMap = { d1: { dx: 4, dy: 5 } };
    expect(
      updateLabelOffsetMap(initial, "d1", { dx: 0.05, dy: -0.05 }, { epsilon: 0.05 }),
    ).toEqual({});
    expect(
      updateLabelOffsetMap(initial, "d1", { dx: 0.06, dy: 0 }, { epsilon: 0.05 }),
    ).toEqual({ d1: { dx: 0.06, dy: 0 } });
  });

  it("normalizes negative zero in stored offsets", () => {
    const updated = updateLabelOffsetMap({}, "d1", { dx: 5, dy: -0 });
    expect(Object.is(updated.d1.dy, 0)).toBe(true);
  });
});

describe("pruneLabelOffsets", () => {
  it("keeps only offsets whose ids are in validIds", () => {
    const initial: DimensionLabelOffsetMap = {
      d1: { dx: 1, dy: 2 },
      d2: { dx: 3, dy: 4 },
      d3: { dx: 5, dy: 6 },
    };
    const pruned = pruneLabelOffsets(initial, ["d1", "d3", "d9"]);

    expect(pruned).toEqual({
      d1: { dx: 1, dy: 2 },
      d3: { dx: 5, dy: 6 },
    });
    expect(pruned.d1).not.toBe(initial.d1);
    expect(initial).toHaveProperty("d2");
  });

  it("accepts a Set as validIds", () => {
    const initial: DimensionLabelOffsetMap = {
      d1: { dx: 1, dy: 2 },
      d2: { dx: 3, dy: 4 },
    };
    expect(pruneLabelOffsets(initial, new Set(["d2"]))).toEqual({
      d2: { dx: 3, dy: 4 },
    });
  });

  it("returns empty object when validIds is empty", () => {
    expect(pruneLabelOffsets({ d1: { dx: 1, dy: 2 } }, [])).toEqual({});
  });
});

describe("hitTestDimensionLabel", () => {
  const labels = [
    { id: "bottom", center: { x: 10, y: 10 }, halfWidth: 6, halfHeight: 3 },
    { id: "top", center: { x: 14, y: 11 }, halfWidth: 5, halfHeight: 3 },
  ];

  it("returns null when point misses all labels", () => {
    expect(hitTestDimensionLabel({ x: 0, y: 0 }, labels)).toBeNull();
  });

  it("returns matching label id including exact border", () => {
    expect(hitTestDimensionLabel({ x: 4, y: 7 }, labels)).toBe("bottom");
    expect(hitTestDimensionLabel({ x: 19, y: 14 }, labels)).toBe("top");
  });

  it("returns the last (topmost) label when boxes overlap", () => {
    expect(hitTestDimensionLabel({ x: 12, y: 10 }, labels)).toBe("top");
  });

  it("returns null for empty label list", () => {
    expect(hitTestDimensionLabel({ x: 10, y: 10 }, [])).toBeNull();
  });
});
