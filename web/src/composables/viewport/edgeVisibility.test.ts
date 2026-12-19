import { describe, expect, it } from "vitest";
import {
  DEFAULT_DEPTH_BIAS_FACTOR,
  DEFAULT_MIN_DEPTH_BIAS,
  filterVisibleEdgeHits,
  isEdgeOccluded,
  preferVisibleEdgeOverFace,
  relativeDepthBias,
} from "./edgeVisibility";

interface MockEdgeHit {
  id: string;
  distance: number;
}

describe("relativeDepthBias", () => {
  it("keeps minimum bias at small distances close to the camera", () => {
    expect(relativeDepthBias(0)).toBe(DEFAULT_MIN_DEPTH_BIAS);
    expect(relativeDepthBias(1)).toBe(DEFAULT_MIN_DEPTH_BIAS);
    expect(relativeDepthBias(10)).toBe(DEFAULT_MIN_DEPTH_BIAS);
  });

  it("scales linearly with distance for large scenes", () => {
    expect(relativeDepthBias(100)).toBeCloseTo(100 * DEFAULT_DEPTH_BIAS_FACTOR);
    expect(relativeDepthBias(1000)).toBeCloseTo(1000 * DEFAULT_DEPTH_BIAS_FACTOR);
  });

  it("supports custom minBias and factor", () => {
    expect(relativeDepthBias(5, 0.2, 0.01)).toBe(0.2);
    expect(relativeDepthBias(50, 0.2, 0.01)).toBeCloseTo(0.5);
  });

  it("falls back safely on negative or non-finite values", () => {
    expect(relativeDepthBias(-10)).toBe(DEFAULT_MIN_DEPTH_BIAS);
    expect(relativeDepthBias(Number.NaN)).toBe(DEFAULT_MIN_DEPTH_BIAS);
    expect(relativeDepthBias(Number.POSITIVE_INFINITY)).toBe(DEFAULT_MIN_DEPTH_BIAS);
    expect(relativeDepthBias(100, -1, -0.5)).toBeCloseTo(100 * DEFAULT_DEPTH_BIAS_FACTOR);
  });
});

describe("isEdgeOccluded", () => {
  it("returns false when there is no face hit", () => {
    expect(isEdgeOccluded(20, null)).toBe(false);
    expect(isEdgeOccluded(0, null)).toBe(false);
  });

  it("treats an edge on the front face as visible within default bias", () => {
    expect(isEdgeOccluded(10, 10)).toBe(false);
    expect(isEdgeOccluded(10, 9.96)).toBe(false);
    expect(isEdgeOccluded(1000, 996)).toBe(false);
  });

  it("treats an edge on the back face behind a body as occluded", () => {
    expect(isEdgeOccluded(20, 10)).toBe(true);
    expect(isEdgeOccluded(10, 9.9)).toBe(true);
    expect(isEdgeOccluded(1000, 994)).toBe(true);
  });

  it("respects explicit bias option", () => {
    expect(isEdgeOccluded(10, 9.8, { bias: 0.25 })).toBe(false);
    expect(isEdgeOccluded(10, 9.7, { bias: 0.25 })).toBe(true);
  });

  it("handles exact boundary with bias", () => {
    expect(isEdgeOccluded(10, 9.95, { bias: 0.05 })).toBe(false);
    expect(isEdgeOccluded(10, 9.9499, { bias: 0.05 })).toBe(true);
  });

  it("returns false for invalid or negative distances", () => {
    expect(isEdgeOccluded(-1, 5)).toBe(false);
    expect(isEdgeOccluded(10, -2)).toBe(false);
    expect(isEdgeOccluded(Number.NaN, 5)).toBe(false);
    expect(isEdgeOccluded(10, Number.NaN)).toBe(false);
    expect(isEdgeOccluded(Number.POSITIVE_INFINITY, 5)).toBe(false);
    expect(isEdgeOccluded(10, Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe("filterVisibleEdgeHits", () => {
  it("filters out occluded back edges and invalid hits", () => {
    const hits: MockEdgeHit[] = [
      { id: "front-exact", distance: 10 },
      { id: "front-bias", distance: 10.04 },
      { id: "back", distance: 25 },
      { id: "negative", distance: -1 },
      { id: "nan", distance: Number.NaN },
    ];

    expect(filterVisibleEdgeHits(hits, 10).map((hit) => hit.id)).toEqual([
      "front-exact",
      "front-bias",
    ]);
  });

  it("keeps all valid hits when nearestFaceDistance is null", () => {
    const hits: MockEdgeHit[] = [
      { id: "a", distance: 15 },
      { id: "b", distance: 30 },
    ];

    expect(filterVisibleEdgeHits(hits, null)).toEqual(hits);
  });
});

describe("preferVisibleEdgeOverFace", () => {
  it("returns the nearest visible edge hit", () => {
    const hits: MockEdgeHit[] = [
      { id: "far-visible", distance: 10.03 },
      { id: "nearest-visible", distance: 9.99 },
      { id: "occluded", distance: 40 },
    ];

    expect(preferVisibleEdgeOverFace(hits, 10)).toEqual({
      id: "nearest-visible",
      distance: 9.99,
    });
  });

  it("returns null when only occluded edges are hit", () => {
    const hits: MockEdgeHit[] = [
      { id: "back-1", distance: 20 },
      { id: "back-2", distance: 35 },
    ];

    expect(preferVisibleEdgeOverFace(hits, 10)).toBeNull();
  });

  it("returns null for an empty hit list or only invalid hits", () => {
    expect(preferVisibleEdgeOverFace([], 10)).toBeNull();
    expect(
      preferVisibleEdgeOverFace(
        [
          { id: "neg", distance: -3 },
          { id: "inf", distance: Number.POSITIVE_INFINITY },
        ],
        10,
      ),
    ).toBeNull();
  });
});
