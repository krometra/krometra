import { describe, expect, it } from "vitest";
import {
  MATERIAL_DENSITIES_G_CM3,
  angleBetweenVectorsDeg,
  computeMassGrams,
  distanceBetweenPoints,
  measureMesh,
} from "./measurements";

function makeBoxIndexed(
  ox: number,
  oy: number,
  oz: number,
  sx: number,
  sy: number,
  sz: number,
): { positions: number[]; indices: number[] } {
  const positions = [
    ox, oy, oz,
    ox + sx, oy, oz,
    ox + sx, oy + sy, oz,
    ox, oy + sy, oz,
    ox, oy, oz + sz,
    ox + sx, oy, oz + sz,
    ox + sx, oy + sy, oz + sz,
    ox, oy + sy, oz + sz,
  ];
  const indices = [
    0, 2, 1, 0, 3, 2,
    4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4,
    2, 3, 7, 2, 7, 6,
    0, 4, 7, 0, 7, 3,
    1, 2, 6, 1, 6, 5,
  ];
  return { positions, indices };
}

function toNonIndexed(positions: number[], indices: number[]): Float32Array {
  const out = new Float32Array(indices.length * 3);
  for (let i = 0; i < indices.length; i++) {
    const src = indices[i] * 3;
    const dst = i * 3;
    out[dst] = positions[src];
    out[dst + 1] = positions[src + 1];
    out[dst + 2] = positions[src + 2];
  }
  return out;
}

describe("distanceBetweenPoints", () => {
  it("computes Euclidean distance in 3D", () => {
    expect(distanceBetweenPoints({ x: 0, y: 0, z: 0 }, { x: 3, y: 4, z: 0 })).toBeCloseTo(5, 9);
    expect(distanceBetweenPoints({ x: 1, y: 2, z: 3 }, { x: 4, y: 6, z: 15 })).toBeCloseTo(13, 9);
  });

  it("returns zero for identical points", () => {
    expect(distanceBetweenPoints({ x: 5, y: -2, z: 7 }, { x: 5, y: -2, z: 7 })).toBe(0);
  });
});

describe("angleBetweenVectorsDeg", () => {
  it("returns 0 for same-direction vectors", () => {
    expect(angleBetweenVectorsDeg({ x: 1, y: 0, z: 0 }, { x: 5, y: 0, z: 0 })).toBeCloseTo(0, 9);
  });

  it("returns 90 for orthogonal vectors", () => {
    expect(angleBetweenVectorsDeg({ x: 1, y: 0, z: 0 }, { x: 0, y: 3, z: 0 })).toBeCloseTo(90, 9);
  });

  it("returns 180 for opposite vectors", () => {
    expect(angleBetweenVectorsDeg({ x: 0, y: 0, z: 2 }, { x: 0, y: 0, z: -4 })).toBeCloseTo(180, 9);
  });

  it("returns null if either vector is zero", () => {
    expect(angleBetweenVectorsDeg({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 })).toBeNull();
    expect(angleBetweenVectorsDeg({ x: 1, y: 2, z: 3 }, { x: 0, y: 0, z: 0 })).toBeNull();
  });
});

describe("measureMesh", () => {
  it("measures a 10x10x10 indexed cube", () => {
    const { positions, indices } = makeBoxIndexed(0, 0, 0, 10, 10, 10);
    const result = measureMesh(positions, indices);

    expect(result.triangleCount).toBe(12);
    expect(result.volumeMm3).toBeCloseTo(1000, 6);
    expect(result.surfaceAreaMm2).toBeCloseTo(600, 6);
    expect(result.centerOfMass).not.toBeNull();
    expect(result.centerOfMass!.x).toBeCloseTo(5, 6);
    expect(result.centerOfMass!.y).toBeCloseTo(5, 6);
    expect(result.centerOfMass!.z).toBeCloseTo(5, 6);
    expect(result.bbox).toEqual({
      min: { x: 0, y: 0, z: 0 },
      max: { x: 10, y: 10, z: 10 },
      size: { x: 10, y: 10, z: 10 },
    });
  });

  it("measures an inverted-winding cube with identical volume and centroid", () => {
    const { positions, indices } = makeBoxIndexed(0, 0, 0, 10, 10, 10);
    const inverted = [...indices];
    for (let i = 0; i < inverted.length; i += 3) {
      const tmp = inverted[i + 1];
      inverted[i + 1] = inverted[i + 2];
      inverted[i + 2] = tmp;
    }

    const result = measureMesh(positions, inverted);
    expect(result.volumeMm3).toBeCloseTo(1000, 6);
    expect(result.surfaceAreaMm2).toBeCloseTo(600, 6);
    expect(result.centerOfMass!.x).toBeCloseTo(5, 6);
    expect(result.centerOfMass!.y).toBeCloseTo(5, 6);
    expect(result.centerOfMass!.z).toBeCloseTo(5, 6);
  });

  it("measures a shifted 10x10x10 cube accurately", () => {
    const { positions, indices } = makeBoxIndexed(100, -50, 25, 10, 10, 10);
    const result = measureMesh(positions, indices);

    expect(result.volumeMm3).toBeCloseTo(1000, 6);
    expect(result.surfaceAreaMm2).toBeCloseTo(600, 6);
    expect(result.centerOfMass!.x).toBeCloseTo(105, 6);
    expect(result.centerOfMass!.y).toBeCloseTo(-45, 6);
    expect(result.centerOfMass!.z).toBeCloseTo(30, 6);
    expect(result.bbox).toEqual({
      min: { x: 100, y: -50, z: 25 },
      max: { x: 110, y: -40, z: 35 },
      size: { x: 10, y: 10, z: 10 },
    });
  });

  it("measures non-indexed geometry", () => {
    const { positions, indices } = makeBoxIndexed(0, 0, 0, 10, 10, 10);
    const nonIndexed = toNonIndexed(positions, indices);
    const result = measureMesh(nonIndexed);

    expect(result.triangleCount).toBe(12);
    expect(result.volumeMm3).toBeCloseTo(1000, 6);
    expect(result.surfaceAreaMm2).toBeCloseTo(600, 6);
    expect(result.centerOfMass!.x).toBeCloseTo(5, 6);
    expect(result.centerOfMass!.y).toBeCloseTo(5, 6);
    expect(result.centerOfMass!.z).toBeCloseTo(5, 6);
  });

  it("handles empty mesh inputs", () => {
    const expected = {
      volumeMm3: 0,
      surfaceAreaMm2: 0,
      bbox: {
        min: { x: 0, y: 0, z: 0 },
        max: { x: 0, y: 0, z: 0 },
        size: { x: 0, y: 0, z: 0 },
      },
      centerOfMass: null,
      triangleCount: 0,
    };
    expect(measureMesh([])).toEqual(expected);
    expect(measureMesh([], [])).toEqual(expected);
    expect(measureMesh([0, 0, 0, 1, 0, 0])).toEqual(expected);
    expect(measureMesh([0, 0, 0, 1, 0, 0, 0, 1, 0], [])).toEqual(expected);
  });

  it("returns null centerOfMass for zero-volume coplanar geometry", () => {
    const positions = [0, 0, 0, 10, 0, 0, 0, 10, 0];
    const result = measureMesh(positions);

    expect(result.triangleCount).toBe(1);
    expect(result.volumeMm3).toBeCloseTo(0, 9);
    expect(result.surfaceAreaMm2).toBeCloseTo(50, 9);
    expect(result.centerOfMass).toBeNull();
  });
});

describe("computeMassGrams", () => {
  it("computes mass from volume in mm3 and density in g/cm3", () => {
    expect(computeMassGrams(1000, MATERIAL_DENSITIES_G_CM3.pla)).toBeCloseTo(1.24, 9);
    expect(computeMassGrams(1000, MATERIAL_DENSITIES_G_CM3.aluminum)).toBeCloseTo(2.7, 9);
    expect(computeMassGrams(2500, MATERIAL_DENSITIES_G_CM3.steel)).toBeCloseTo(19.625, 9);
    expect(computeMassGrams(0, MATERIAL_DENSITIES_G_CM3.copper)).toBe(0);
  });

  it("exposes standard material density presets", () => {
    expect(MATERIAL_DENSITIES_G_CM3.pla).toBeGreaterThan(0);
    expect(MATERIAL_DENSITIES_G_CM3.petg).toBeGreaterThan(0);
    expect(MATERIAL_DENSITIES_G_CM3.abs).toBeGreaterThan(0);
    expect(MATERIAL_DENSITIES_G_CM3.aluminum).toBeGreaterThan(0);
    expect(MATERIAL_DENSITIES_G_CM3.steel).toBeGreaterThan(0);
    expect(MATERIAL_DENSITIES_G_CM3.brass).toBeGreaterThan(0);
    expect(MATERIAL_DENSITIES_G_CM3.copper).toBeGreaterThan(0);
  });
});
