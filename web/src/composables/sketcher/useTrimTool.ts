import { computed, shallowRef, type Ref } from "vue";
import type { SketchPoint } from "@/types/api";
import type { SketchTool as SketchToolName } from "@/composables/shared/useSketch";
import { applyTrim, findTrimTarget, type TrimTarget } from "@/sketcher/sketchTrim";
import type { SketchEntitiesApi } from "./useSketchEntities";

type EditableSketch = Pick<SketchEntitiesApi, "entities" | "constraints" | "nextEntityId" | "nextConstraintId" | "applyEdit">;

const PICK_PX = 10;

export function useTrimTool(deps: { tool: Ref<SketchToolName>; sketch: EditableSketch; zoom: () => number }) {
  const { sketch } = deps;
  const active = computed(() => deps.tool.value === "trim");
  const target = shallowRef<TrimTarget | null>(null);
  let dragging = false;
  let dirty = false;
  let justTrimmedIds = new Set<string>();

  const removal = computed(() => target.value?.piece ?? null);
  const hint = "Кликните или протяните через участки кривых: они удалятся до ближайших пересечений";

  function targetAt(world: SketchPoint): TrimTarget | null {
    return findTrimTarget(world, sketch.entities.value, PICK_PX / deps.zoom());
  }

  function applyTarget(found: TrimTarget) {
    const prevIds = new Set(sketch.entities.value.map((e) => e.id));
    const edit = applyTrim(found, sketch.entities.value, sketch.constraints.value, {
      entityId: sketch.nextEntityId,
      constraintId: sketch.nextConstraintId,
    });
    const nextIds = new Set([found.entity.id]);
    for (const entity of edit.entities) {
      if (!prevIds.has(entity.id)) nextIds.add(entity.id);
    }
    justTrimmedIds = nextIds;
    sketch.entities.value = edit.entities;
    sketch.constraints.value = edit.constraints;
    dirty = true;
  }

  function trimAt(world: SketchPoint) {
    const found = targetAt(world);
    if (!found) {
      justTrimmedIds.clear();
      target.value = null;
      return;
    }
    if (justTrimmedIds.has(found.entity.id)) {
      target.value = null;
      return;
    }
    applyTarget(found);
    const next = targetAt(world);
    target.value = next && !justTrimmedIds.has(next.entity.id) ? next : null;
  }

  function startDrag(world: SketchPoint) {
    dragging = true;
    dirty = false;
    justTrimmedIds.clear();
    trimAt(world);
  }

  function move(world: SketchPoint) {
    if (dragging) {
      trimAt(world);
      return;
    }
    target.value = targetAt(world);
  }

  function endDrag() {
    if (!dragging) return;
    dragging = false;
    justTrimmedIds.clear();
    if (dirty) {
      dirty = false;
      sketch.applyEdit({ entities: sketch.entities.value, constraints: sketch.constraints.value });
    }
    target.value = null;
  }

  function click(world: SketchPoint) {
    const found = targetAt(world);
    if (!found) return;
    sketch.applyEdit(applyTrim(found, sketch.entities.value, sketch.constraints.value, {
      entityId: sketch.nextEntityId,
      constraintId: sketch.nextConstraintId,
    }));
    target.value = targetAt(world);
  }

  function reset() {
    endDrag();
    dragging = false;
    dirty = false;
    justTrimmedIds.clear();
    target.value = null;
  }

  return { active, removal, hint, startDrag, move, endDrag, click, reset };
}

export type TrimToolApi = ReturnType<typeof useTrimTool>;
