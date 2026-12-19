import { defineOp, type ControlOp } from "@/lib/control/dispatcher";
import { param } from "@/lib/control/params";
import {
  MATERIAL_DENSITIES_G_CM3,
  computeMassGrams,
  measureMesh,
  type MeshMeasurement,
} from "@/lib/measurements";
import { MATERIAL_KEYS } from "../useMeasurements";
import type { EditorControlContext } from "./controlContext";

function snapshotState(context: EditorControlContext) {
  return {
    open: context.measurements.open.value,
    material: context.measurements.material.value,
    density: context.measurements.density.value,
    scope: context.measurements.scope.value,
    measurement: context.measurements.measurement.value,
    massGrams: context.measurements.massGrams.value,
  };
}

export function measurementsOps(context: EditorControlContext): ControlOp[] {
  return [
    defineOp({
      op: "measurements.get",
      description:
        "Измерения меша текущей цели (выделенное тело или все видимые тела сцены) и расчёт массы по материалу. Модель и состояние панели не меняет. Возвращает { open, material, density, scope, measurement, massGrams }, где scope — body | scene | empty, measurement — { volumeMm3, surfaceAreaMm2, bbox: { min, max, size }, centerOfMass, triangleCount } или null, density — г/см³, massGrams — г или null.",
      params: {
        bodyId: param.optional(
          param.id("Id тела для чистого расчёта по мешу без смены выделения. Id — из op state."),
        ),
        material: param.optional(
          param.oneOf(MATERIAL_KEYS, "Ключ материала для расчёта плотности и массы без смены материала панели."),
        ),
      },
      run: ({ bodyId, material }) => {
        const activeMaterial = material ?? context.measurements.material.value;
        const density = MATERIAL_DENSITIES_G_CM3[activeMaterial];

        let measurement: MeshMeasurement | null;
        let scope: "body" | "scene" | "empty";

        if (bodyId !== undefined) {
          const mesh = context.bodyMesh(bodyId);
          const computed = measureMesh(mesh.vertices, mesh.indices);
          measurement = computed.triangleCount > 0 ? computed : null;
          scope = measurement ? "body" : "empty";
        } else {
          measurement = context.measurements.measurement.value;
          scope = context.measurements.scope.value;
        }

        const massGrams =
          measurement !== null ? computeMassGrams(measurement.volumeMm3, density) : null;

        return {
          open: context.measurements.open.value,
          material: activeMaterial,
          density,
          scope,
          measurement,
          massGrams,
        };
      },
    }),
    defineOp({
      op: "measurements.setPanel",
      description:
        "Открывает или закрывает панель измерений меша и/или переключает выбранный материал. Модель не меняет. Возвращает актуальное состояние { open, material, density, scope, measurement, massGrams }.",
      params: {
        open: param.optional(param.boolean("Открыть (true) или закрыть (false) панель измерений.")),
        material: param.optional(
          param.oneOf(MATERIAL_KEYS, "Ключ материала панели измерений."),
        ),
      },
      run: ({ open, material }) => {
        if (open !== undefined && context.measurements.open.value !== open) {
          context.measurements.toggle();
        }
        if (material !== undefined) {
          context.measurements.setMaterial(material);
        }
        return snapshotState(context);
      },
    }),
  ];
}
