import { ref } from "vue";
import { describe, expect, it } from "vitest";
import type { MeshData } from "@/types/api";
import { MATERIAL_DENSITIES_G_CM3 } from "@/lib/measurements";
import { useMeasurements, type MeasurableBody, type MeshBodyEntry } from "./useMeasurements";

function makeBoxMesh(
  minX: number,
  minY: number,
  minZ: number,
  sizeX: number,
  sizeY: number,
  sizeZ: number,
): MeshData {
  const x0 = minX;
  const y0 = minY;
  const z0 = minZ;
  const x1 = minX + sizeX;
  const y1 = minY + sizeY;
  const z1 = minZ + sizeZ;

  return {
    vertices: [
      x0, y0, z0,
      x1, y0, z0,
      x1, y1, z0,
      x0, y1, z0,
      x0, y0, z1,
      x1, y0, z1,
      x1, y1, z1,
      x0, y1, z1,
    ],
    indices: [
      0, 2, 1, 0, 3, 2,
      4, 5, 6, 4, 6, 7,
      0, 1, 5, 0, 5, 4,
      2, 3, 7, 2, 7, 6,
      0, 4, 7, 0, 7, 3,
      1, 2, 6, 1, 6, 5,
    ],
    bbox: { min: [x0, y0, z0], max: [x1, y1, z1] },
    face_triangle_map: [],
    brep_topo: { faces: [], edges: [] },
  };
}

describe("useMeasurements", () => {
  it("toggles and closes panel state with default pla material", () => {
    const api = useMeasurements({
      bodies: ref<MeasurableBody[]>([]),
      meshBodies: ref<MeshBodyEntry[]>([]),
      selectedBodyId: ref<string | null>(null),
    });

    expect(api.open.value).toBe(false);
    expect(api.material.value).toBe("pla");
    expect(api.density.value).toBe(MATERIAL_DENSITIES_G_CM3.pla);

    api.toggle();
    expect(api.open.value).toBe(true);

    api.toggle();
    expect(api.open.value).toBe(false);

    api.toggle();
    api.close();
    expect(api.open.value).toBe(false);
  });

  it("returns null when scene has no visible bodies", () => {
    const api = useMeasurements({
      bodies: ref<MeasurableBody[]>([{ id: "b1", visible: false }]),
      meshBodies: ref<MeshBodyEntry[]>([{ body_id: "b1", mesh: makeBoxMesh(0, 0, 0, 10, 10, 10) }]),
      selectedBodyId: ref<string | null>(null),
    });

    expect(api.measurement.value).toBeNull();
    expect(api.massGrams.value).toBeNull();
    expect(api.scope.value).toBe("empty");
  });

  it("measures selected body and recalculates mass when material changes", () => {
    const api = useMeasurements({
      bodies: ref<MeasurableBody[]>([{ id: "b1" }, { id: "b2" }]),
      meshBodies: ref<MeshBodyEntry[]>([
        { body_id: "b1", mesh: makeBoxMesh(0, 0, 0, 10, 10, 10) },
        { body_id: "b2", mesh: makeBoxMesh(20, 0, 0, 10, 10, 20) },
      ]),
      selectedBodyId: ref<string | null>("b1"),
    });

    expect(api.scope.value).toBe("body");
    expect(api.measurement.value?.volumeMm3).toBeCloseTo(1000, 4);
    expect(api.measurement.value?.surfaceAreaMm2).toBeCloseTo(600, 4);
    expect(api.measurement.value?.bbox.size).toEqual({ x: 10, y: 10, z: 10 });
    expect(api.measurement.value?.centerOfMass?.x).toBeCloseTo(5, 4);
    expect(api.measurement.value?.centerOfMass?.y).toBeCloseTo(5, 4);
    expect(api.measurement.value?.centerOfMass?.z).toBeCloseTo(5, 4);
    expect(api.massGrams.value).toBeCloseTo(1.24, 4);

    api.setMaterial("aluminum");
    expect(api.density.value).toBe(MATERIAL_DENSITIES_G_CM3.aluminum);
    expect(api.massGrams.value).toBeCloseTo(2.7, 4);

    api.setMaterial("steel");
    expect(api.massGrams.value).toBeCloseTo(7.85, 4);
  });

  it("aggregates visible bodies and ignores hidden and duplicate entries when nothing is selected", () => {
    const bodies = ref<MeasurableBody[]>([
      { id: "b1", visible: true },
      { id: "b2", visible: true },
      { id: "b3", visible: false },
    ]);
    const meshBodies = ref<MeshBodyEntry[]>([
      { body_id: "b1", mesh: makeBoxMesh(0, 0, 0, 10, 10, 10) },
      { body_id: "b1", mesh: makeBoxMesh(0, 0, 0, 10, 10, 10) },
      { body_id: "b2", mesh: makeBoxMesh(10, 0, 0, 10, 10, 10) },
      { body_id: "b3", mesh: makeBoxMesh(50, 0, 0, 50, 50, 50) },
    ]);
    const api = useMeasurements({
      bodies,
      meshBodies,
      selectedBodyId: ref<string | null>(null),
    });

    expect(api.scope.value).toBe("scene");
    expect(api.measurement.value?.volumeMm3).toBeCloseTo(2000, 4);
    expect(api.measurement.value?.surfaceAreaMm2).toBeCloseTo(1200, 4);
    expect(api.measurement.value?.bbox.size).toEqual({ x: 20, y: 10, z: 10 });
    expect(api.measurement.value?.centerOfMass?.x).toBeCloseTo(10, 4);
    expect(api.massGrams.value).toBeCloseTo(2.48, 4);
  });

  it("falls back to visible bodies when selectedBodyId is missing from meshBodies", () => {
    const api = useMeasurements({
      bodies: ref<MeasurableBody[]>([{ id: "b1" }]),
      meshBodies: ref<MeshBodyEntry[]>([{ body_id: "b1", mesh: makeBoxMesh(0, 0, 0, 10, 10, 10) }]),
      selectedBodyId: ref<string | null>("missing"),
    });

    expect(api.scope.value).toBe("scene");
    expect(api.measurement.value?.volumeMm3).toBeCloseTo(1000, 4);
  });
});
