import { computed, shallowRef, type Ref } from "vue";
import type { SketchEntity, SketchPoint } from "@/types/api";
import type { SketchTool as SketchToolName } from "@/composables/shared/useSketch";
import { applyExtend, findExtendTarget, type ExtendTarget } from "@/sketcher/sketchExtend";
import type { SketchEntitiesApi } from "./useSketchEntities";

type EditableSketch = Pick<SketchEntitiesApi, "entities" | "constraints" | "nextConstraintId" | "applyEdit">;

const PICK_PX = 10;

export function useExtendTool(deps: { tool: Ref<SketchToolName>; sketch: EditableSketch; zoom: () => number }) {
  const { sketch } = deps;
  const active = computed(() => deps.tool.value === "extend");
  const target = shallowRef<ExtendTarget | null>(null);

  const preview = computed<SketchEntity | null>(() => {
    const found = target.value;
    if (!found) return null;
    const from = found.end === "end" ? found.entity.end : found.entity.start;
    return { id: "extend-preview", type: "line", start: from, end: found.point };
  });
  const hint = "Кликните ближе к концу отрезка: он продлится до ближайшего пересечения";

  function targetAt(world: SketchPoint): ExtendTarget | null {
    return findExtendTarget(world, sketch.entities.value, PICK_PX / deps.zoom());
  }

  function move(world: SketchPoint) {
    target.value = targetAt(world);
  }

  function click(world: SketchPoint) {
    const found = targetAt(world);
    if (!found) return;
    sketch.applyEdit(applyExtend(found, sketch.entities.value, sketch.constraints.value, sketch.nextConstraintId));
    target.value = targetAt(world);
  }

  function reset() {
    target.value = null;
  }

  return { active, preview, hint, move, click, reset };
}

export type ExtendToolApi = ReturnType<typeof useExtendTool>;
