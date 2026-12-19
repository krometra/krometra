import { computed, shallowRef, type Ref } from "vue";
import type { SketchPoint } from "@/types/api";
import type { SketchTool as SketchToolName } from "@/composables/shared/useSketch";
import { applySplit, findSplitTarget, type SplitTarget } from "@/sketcher/sketchSplit";
import type { SketchEntitiesApi } from "./useSketchEntities";

type EditableSketch = Pick<SketchEntitiesApi, "entities" | "constraints" | "nextEntityId" | "nextConstraintId" | "applyEdit">;

const PICK_PX = 10;

export function useSplitTool(deps: { tool: Ref<SketchToolName>; sketch: EditableSketch; zoom: () => number }) {
  const { sketch } = deps;
  const active = computed(() => deps.tool.value === "split");
  const target = shallowRef<SplitTarget | null>(null);

  const marker = computed(() => target.value && { at: target.value.point, label: null });
  const highlightedIds = computed(() => (target.value ? [target.value.entity.id] : []));
  const hint = "Кликните на отрезок, дугу или окружность: кривая разделится в этой точке";

  function targetAt(world: SketchPoint): SplitTarget | null {
    return findSplitTarget(sketch.entities.value, world, PICK_PX / deps.zoom());
  }

  function move(world: SketchPoint) {
    target.value = targetAt(world);
  }

  function click(world: SketchPoint) {
    const found = targetAt(world);
    if (!found) return;
    let count = 0;
    const nextId = () => (count++ === 0 ? sketch.nextEntityId() : sketch.nextConstraintId());
    const edit = applySplit(sketch.entities.value, sketch.constraints.value, found, nextId);
    if (!edit) return;
    sketch.applyEdit(edit);
    target.value = null;
  }

  function reset() {
    target.value = null;
  }

  return { active, marker, highlightedIds, hint, move, click, reset };
}

export type SplitToolApi = ReturnType<typeof useSplitTool>;
