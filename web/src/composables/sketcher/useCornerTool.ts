import { computed, shallowRef, type Ref } from "vue";
import type { SketchEntity, SketchPoint } from "@/types/api";
import type { SketchTool as SketchToolName } from "@/composables/shared/useSketch";
import { useQuantityField, type QuantityField } from "@/composables/editor/useQuantityField";
import { useParameters } from "@/composables/useParameters";
import { parameterQuantities } from "@/lib/units";
import { dimensionRangeError } from "@/sketcher/dimensionKinds";
import { pickDrawableEntity } from "@/sketcher/sketchPick";
import { chamferLines } from "@/sketcher/sketchChamfer";
import {
  filletLines,
  findFilletCorner,
  suggestFilletRadius,
  type FilletCorner,
  type FilletSide,
  type SketchEdit,
} from "@/sketcher/sketchFillet";
import type { SketchEntitiesApi } from "./useSketchEntities";

type EditableSketch = Pick<SketchEntitiesApi, "entities" | "constraints" | "nextEntityId" | "nextConstraintId" | "applyEdit">;
type CornerKind = "fillet" | "chamfer";
type CornerAttempt = { ok: true; edit: SketchEdit; preview: SketchEntity } | { ok: false; error: string };

const PICK_PX = 10;
const INPUT_OFFSET_PX = 12;

export interface CornerPrompt {
  x: number;
  y: number;
  sides: [FilletSide, FilletSide];
  field: QuantityField;
  field2?: QuantityField;
}

export interface CornerToolDeps {
  tool: Ref<SketchToolName>;
  sketch: EditableSketch;
  zoom: () => number;
  canvasRect: () => DOMRect | undefined;
}

export function useCornerTool(kind: CornerKind, deps: CornerToolDeps) {
  const { sketch } = deps;
  const parameters = useParameters();
  const active = computed(() => deps.tool.value === kind);
  const corner = shallowRef<FilletCorner | null>(null);
  const hoveredLineId = shallowRef<string | null>(null);
  const firstSide = shallowRef<FilletSide | null>(null);
  const prompt = shallowRef<CornerPrompt | null>(null);
  let lastValue: number | null = null;
  let lastValue2: number | null = null;

  const threshold = () => PICK_PX / deps.zoom();

  function resolveDistance2(p: CornerPrompt): number | undefined {
    const field2 = p.field2;
    if (!field2 || field2.text.value.trim() === "") return undefined;
    return field2.value.value;
  }

  function attempt(p: CornerPrompt, value: number, entityId: string, value2?: number): CornerAttempt {
    if (kind === "fillet") {
      const result = filletLines(sketch.entities.value, sketch.constraints.value, p.sides, value, {
        arcId: entityId,
        constraintId: sketch.nextConstraintId,
      });
      return result.ok ? { ok: true, edit: result.edit, preview: result.arc } : result;
    }
    const result = chamferLines(
      sketch.entities.value,
      sketch.constraints.value,
      p.sides,
      value,
      {
        lineId: entityId,
        constraintId: sketch.nextConstraintId,
      },
      value2,
    );
    return result.ok ? { ok: true, edit: result.edit, preview: result.line } : result;
  }

  const preview = computed<SketchEntity | null>(() => {
    const p = prompt.value;
    if (!p || p.field.invalid.value || p.field2?.invalid.value) return null;
    const result = attempt(p, p.field.value.value, `${kind}-preview`, resolveDistance2(p));
    return result.ok ? result.preview : null;
  });

  const highlightedIds = computed(() =>
    [firstSide.value?.lineId, hoveredLineId.value, ...(prompt.value?.sides.map((s) => s.lineId) ?? [])]
      .filter((id): id is string => Boolean(id)),
  );

  const marker = computed(() => (corner.value ? { at: corner.value.at, label: kind === "fillet" ? "Скругление" : "Фаска" } : null));
  const hint = computed(() => {
    if (firstSide.value) return "Укажите второй отрезок";
    return kind === "fillet" ? "Кликните угол или два отрезка, затем введите радиус" : "Кликните угол или два отрезка, затем введите отступ";
  });

  function openPrompt(sides: [FilletSide, FilletSide], screen: SketchPoint) {
    const rect = deps.canvasRect();
    const initial = lastValue ?? suggestFilletRadius(sketch.entities.value, sides);
    const field2 = kind === "chamfer"
      ? useQuantityField({
        dimension: "length",
        initial: lastValue2 ?? initial,
        variables: () => parameterQuantities(parameters.parameters.value),
        rangeError: (value) => dimensionRangeError("chamfer", value),
      })
      : undefined;
    if (field2 && lastValue2 === null) field2.text.value = "";
    prompt.value = {
      x: (rect?.left ?? 0) + screen.x + INPUT_OFFSET_PX,
      y: (rect?.top ?? 0) + screen.y + INPUT_OFFSET_PX,
      sides,
      field: useQuantityField({
        dimension: "length",
        initial,
        variables: () => parameterQuantities(parameters.parameters.value),
        rangeError: (value) => dimensionRangeError(kind === "fillet" ? "radius" : "chamfer", value),
      }),
      field2,
    };
  }

  const isCornerEntity = (entity: SketchEntity | null | undefined): entity is SketchEntity =>
    Boolean(entity && (entity.type === "line" || (kind === "fillet" && entity.type === "arc")));

  const cornerEntities = () =>
    kind === "fillet" ? sketch.entities.value : sketch.entities.value.filter((e) => e.type === "line");

  function move(world: SketchPoint) {
    corner.value = findFilletCorner(world, cornerEntities(), threshold());
    const entity = corner.value ? null : pickDrawableEntity(world, sketch.entities.value, threshold());
    hoveredLineId.value = isCornerEntity(entity) ? entity.id : null;
  }

  function pickLine(world: SketchPoint, screen: SketchPoint) {
    const entity = pickDrawableEntity(world, sketch.entities.value, threshold());
    const first = firstSide.value;
    if (!isCornerEntity(entity)) {
      firstSide.value = null;
      return;
    }
    const side = { lineId: entity.id, keep: world };
    if (!first || first.lineId === entity.id) {
      firstSide.value = side;
      return;
    }
    firstSide.value = null;
    openPrompt([first, side], screen);
  }

  function click(world: SketchPoint, screen: SketchPoint) {
    prompt.value = null;
    const found = findFilletCorner(world, cornerEntities(), threshold());
    if (!found) {
      pickLine(world, screen);
      return;
    }
    firstSide.value = null;
    openPrompt(found.sides, screen);
  }

  function type(text: string) {
    const field = prompt.value?.field;
    if (!field) return;
    field.text.value = text;
    field.onInput();
  }

  function type2(text: string) {
    const field2 = prompt.value?.field2;
    if (!field2) return;
    field2.text.value = text;
    if (text.trim() === "") {
      field2.error.value = null;
      return;
    }
    field2.onInput();
  }

  function confirm() {
    const p = prompt.value;
    if (!p) return;
    p.field.commit();
    const hasDistance2 = Boolean(p.field2 && p.field2.text.value.trim() !== "");
    if (hasDistance2) p.field2!.commit();
    else if (p.field2) p.field2.error.value = null;
    if (p.field.invalid.value || (hasDistance2 && p.field2?.invalid.value)) return;
    const value2 = hasDistance2 ? p.field2!.value.value : undefined;
    const result = attempt(p, p.field.value.value, sketch.nextEntityId(), value2);
    if (!result.ok) {
      p.field.error.value = result.error;
      return;
    }
    lastValue = p.field.value.value;
    lastValue2 = value2 !== undefined && value2 !== p.field.value.value ? value2 : null;
    prompt.value = null;
    corner.value = null;
    sketch.applyEdit(result.edit);
  }

  function cancelStep(): boolean {
    if (!prompt.value && !firstSide.value) return false;
    prompt.value = null;
    firstSide.value = null;
    return true;
  }

  function reset() {
    corner.value = null;
    hoveredLineId.value = null;
    firstSide.value = null;
    prompt.value = null;
  }

  return { active, prompt, preview, highlightedIds, marker, hint, move, click, type, type2, confirm, cancelStep, reset };
}
