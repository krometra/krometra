import { computed, ref, type Ref } from "vue";
import {
  MATERIAL_DENSITIES_G_CM3,
  computeMassGrams,
  measureMesh,
  type MaterialKey,
  type MeshMeasurement,
} from "@/lib/measurements";
import type { MeshData } from "@/types/api";

export interface MeasurableBody {
  id: string;
  visible?: boolean;
}

export interface MeshBodyEntry {
  body_id: string;
  mesh: MeshData;
}

export interface MeasurementsDeps {
  bodies: Ref<MeasurableBody[]>;
  meshBodies: Ref<MeshBodyEntry[]>;
  selectedBodyId: Ref<string | null>;
}

export const MATERIAL_KEYS = Object.keys(MATERIAL_DENSITIES_G_CM3) as MaterialKey[];

function combineMeshes(meshes: MeshData[]): { positions: number[]; indices: number[] } {
  const positions: number[] = [];
  const indices: number[] = [];
  let vertexOffset = 0;

  for (const mesh of meshes) {
    const verts = mesh.vertices;
    const idxs = mesh.indices;
    if (!verts || !idxs || verts.length < 9 || idxs.length < 3) continue;

    for (let i = 0; i < verts.length; i++) {
      positions.push(verts[i]);
    }
    for (let i = 0; i < idxs.length; i++) {
      indices.push(idxs[i] + vertexOffset);
    }
    vertexOffset += Math.floor(verts.length / 3);
  }

  return { positions, indices };
}

export function useMeasurements(deps: MeasurementsDeps) {
  const open = ref(false);
  const material = ref<MaterialKey>("pla");

  const targets = computed(() => {
    const selectedId = deps.selectedBodyId.value;
    if (selectedId) {
      const selected = deps.meshBodies.value.find((entry) => entry.body_id === selectedId);
      if (selected) {
        return { scope: "body" as const, meshes: [selected.mesh] };
      }
    }

    const visibleIds = new Set(
      deps.bodies.value.filter((body) => body.visible !== false).map((body) => body.id),
    );
    const seen = new Set<string>();
    const meshes: MeshData[] = [];

    for (const entry of deps.meshBodies.value) {
      if (!visibleIds.has(entry.body_id) || seen.has(entry.body_id)) continue;
      seen.add(entry.body_id);
      meshes.push(entry.mesh);
    }

    if (meshes.length === 0) {
      return { scope: "empty" as const, meshes };
    }
    return { scope: "scene" as const, meshes };
  });

  const measurement = computed<MeshMeasurement | null>(() => {
    if (targets.value.meshes.length === 0) return null;
    const { positions, indices } = combineMeshes(targets.value.meshes);
    const result = measureMesh(positions, indices);
    return result.triangleCount > 0 ? result : null;
  });

  const density = computed(() => MATERIAL_DENSITIES_G_CM3[material.value]);

  const massGrams = computed<number | null>(() => {
    if (!measurement.value) return null;
    return computeMassGrams(measurement.value.volumeMm3, density.value);
  });

  const scope = computed<"body" | "scene" | "empty">(() =>
    measurement.value ? targets.value.scope : "empty",
  );

  function toggle() {
    open.value = !open.value;
  }

  function close() {
    open.value = false;
  }

  function setMaterial(key: MaterialKey) {
    material.value = key;
  }

  return {
    open,
    material,
    density,
    measurement,
    massGrams,
    scope,
    toggle,
    close,
    setMaterial,
  };
}

export type MeasurementsApi = ReturnType<typeof useMeasurements>;
