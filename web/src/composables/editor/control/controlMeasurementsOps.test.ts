import { describe, expect, it } from "vitest";
import { ref } from "vue";
import { createControlDispatcher } from "@/lib/control/dispatcher";
import { fail } from "@/lib/control/protocol";
import { MATERIAL_DENSITIES_G_CM3 } from "@/lib/measurements";
import type { MeshData } from "@/types/api";
import { useMeasurements, type MeasurableBody, type MeshBodyEntry } from "../useMeasurements";
import type { EditorControlContext } from "./controlContext";
import { measurementsOps } from "./controlMeasurementsOps";

function createBoxMesh(sizeX: number, sizeY: number, sizeZ: number): MeshData {
  return {
    vertices: [
      0, 0, 0,
      sizeX, 0, 0,
      sizeX, sizeY, 0,
      0, sizeY, 0,
      0, 0, sizeZ,
      sizeX, 0, sizeZ,
      sizeX, sizeY, sizeZ,
      0, sizeY, sizeZ,
    ],
    indices: [
      0, 2, 1, 0, 3, 2,
      4, 5, 6, 4, 6, 7,
      0, 1, 5, 0, 5, 4,
      2, 3, 7, 2, 7, 6,
      0, 4, 7, 0, 7, 3,
      1, 2, 6, 1, 6, 5,
    ],
    normals: [],
    brep_topo: { faces: [], edges: [] },
  } as unknown as MeshData;
}

function createTestHarness(entries: MeshBodyEntry[], selectedId: string | null = null) {
  const bodies = ref<MeasurableBody[]>(entries.map((entry) => ({ id: entry.body_id, visible: true })));
  const meshBodies = ref<MeshBodyEntry[]>(entries);
  const selectedBodyId = ref<string | null>(selectedId);
  const measurements = useMeasurements({ bodies, meshBodies, selectedBodyId });

  const context = {
    measurements,
    bodyMesh: (bodyId: string) => {
      const found = meshBodies.value.find((entry) => entry.body_id === bodyId)?.mesh;
      if (!found) throw fail("not_found", `Тело «${bodyId}» не найдено.`);
      return found;
    },
  } as unknown as EditorControlContext;

  const dispatcher = createControlDispatcher();
  dispatcher.register(measurementsOps(context));
  dispatcher.markReady();

  return { dispatcher, measurements, selectedBodyId };
}

describe("controlMeasurementsOps", () => {
  it("возвращает текущие измерения сцены и выбранный материал", async () => {
    const { dispatcher } = createTestHarness([
      { body_id: "b1", mesh: createBoxMesh(10, 10, 10) },
    ]);

    const reply = await dispatcher.request({ op: "measurements.get" });

    expect(reply.ok).toBe(true);
    if (!reply.ok) return;
    const result = reply.result as Record<string, unknown>;
    expect(result.open).toBe(false);
    expect(result.material).toBe("pla");
    expect(result.density).toBe(MATERIAL_DENSITIES_G_CM3.pla);
    expect(result.scope).toBe("scene");
    expect((result.measurement as { volumeMm3: number }).volumeMm3).toBeCloseTo(1000, 6);
    expect(result.massGrams as number).toBeCloseTo(MATERIAL_DENSITIES_G_CM3.pla, 6);
  });

  it("считает чистое измерение по bodyId и material без изменения состояния панели", async () => {
    const { dispatcher, measurements, selectedBodyId } = createTestHarness([
      { body_id: "b1", mesh: createBoxMesh(10, 10, 10) },
      { body_id: "b2", mesh: createBoxMesh(20, 10, 10) },
    ]);

    const reply = await dispatcher.request({
      op: "measurements.get",
      params: { bodyId: "b2", material: "aluminum" },
    });

    expect(reply.ok).toBe(true);
    if (!reply.ok) return;
    const result = reply.result as Record<string, unknown>;
    expect(result.scope).toBe("body");
    expect(result.material).toBe("aluminum");
    expect(result.density).toBe(MATERIAL_DENSITIES_G_CM3.aluminum);
    expect((result.measurement as { volumeMm3: number }).volumeMm3).toBeCloseTo(2000, 6);
    expect(result.massGrams as number).toBeCloseTo(2 * MATERIAL_DENSITIES_G_CM3.aluminum, 6);

    expect(measurements.material.value).toBe("pla");
    expect(measurements.open.value).toBe(false);
    expect(selectedBodyId.value).toBeNull();
  });

  it("возвращает empty и null при пустой сцене", async () => {
    const { dispatcher } = createTestHarness([]);

    const reply = await dispatcher.request({ op: "measurements.get" });

    expect(reply.ok).toBe(true);
    if (!reply.ok) return;
    expect(reply.result).toMatchObject({
      open: false,
      material: "pla",
      scope: "empty",
      measurement: null,
      massGrams: null,
    });
  });

  it("возвращает not_found для неизвестного bodyId", async () => {
    const { dispatcher } = createTestHarness([
      { body_id: "b1", mesh: createBoxMesh(10, 10, 10) },
    ]);

    const reply = await dispatcher.request({
      op: "measurements.get",
      params: { bodyId: "missing" },
    });

    expect(reply.ok).toBe(false);
    if (reply.ok) return;
    expect(reply.error.code).toBe("not_found");
  });

  it("открывает/закрывает панель и переключает материал через measurements.setPanel", async () => {
    const { dispatcher, measurements } = createTestHarness([
      { body_id: "b1", mesh: createBoxMesh(10, 10, 10) },
    ]);

    const openReply = await dispatcher.request({
      op: "measurements.setPanel",
      params: { open: true, material: "steel" },
    });

    expect(openReply.ok).toBe(true);
    expect(measurements.open.value).toBe(true);
    expect(measurements.material.value).toBe("steel");
    if (openReply.ok) {
      expect(openReply.result).toMatchObject({
        open: true,
        material: "steel",
        density: MATERIAL_DENSITIES_G_CM3.steel,
      });
    }

    const idempotentReply = await dispatcher.request({
      op: "measurements.setPanel",
      params: { open: true },
    });

    expect(idempotentReply.ok).toBe(true);
    expect(measurements.open.value).toBe(true);

    const closeReply = await dispatcher.request({
      op: "measurements.setPanel",
      params: { open: false },
    });

    expect(closeReply.ok).toBe(true);
    expect(measurements.open.value).toBe(false);
    expect(measurements.material.value).toBe("steel");
  });

  it("отклоняет неизвестный материал с invalid_params", async () => {
    const { dispatcher } = createTestHarness([]);

    const reply = await dispatcher.request({
      op: "measurements.setPanel",
      params: { material: "unobtanium" },
    });

    expect(reply.ok).toBe(false);
    if (reply.ok) return;
    expect(reply.error.code).toBe("invalid_params");
  });
});
