import { describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import type { SketchConstraint, SketchEntity } from "@/types/api";
import type { SketchTool } from "@/composables/shared/useSketch";
import { useChamferTool } from "./useChamferTool";

const line = (id: string, x1: number, y1: number, x2: number, y2: number): SketchEntity => ({
  id,
  type: "line",
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
});

function setup(entities = [line("a", 0, 0, 20, 0), line("b", 20, 0, 20, 20)]) {
  let n = 0;
  const sketch = {
    entities: ref<SketchEntity[]>(entities),
    constraints: ref<SketchConstraint[]>([]),
    nextEntityId: () => `e${n++}`,
    nextConstraintId: () => `c${n++}`,
    applyEdit: vi.fn((edit: { entities: SketchEntity[]; constraints: SketchConstraint[] }) => {
      sketch.entities.value = edit.entities;
      sketch.constraints.value = edit.constraints;
    }),
  };
  const tool = useChamferTool({ tool: ref<SketchTool>("chamfer"), sketch, zoom: () => 1, canvasRect: () => undefined });
  return { sketch, tool };
}

describe("инструмент фаски", () => {
  it("клик по углу открывает отступ и предпросмотр нового отрезка", () => {
    const { tool } = setup();
    tool.click({ x: 20, y: 0 }, { x: 100, y: 100 });
    expect(tool.prompt.value?.field.value.value).toBe(4);
    expect(tool.preview.value).toMatchObject({ type: "line", start: { x: 16, y: 0 }, end: { x: 20, y: 4 } });
  });

  it("подтверждение применяет фаску одним шагом и запоминает отступ", () => {
    const { tool, sketch } = setup([line("a", 0, 0, 20, 0), line("b", 20, 0, 20, 20), line("c", 20, 20, 0, 20)]);
    tool.click({ x: 20, y: 0 }, { x: 0, y: 0 });
    tool.type("3");
    tool.confirm();
    expect(sketch.applyEdit).toHaveBeenCalledOnce();
    expect(sketch.entities.value.filter((e) => e.id.startsWith("e"))).toHaveLength(1);
    expect(sketch.constraints.value.some((c) => c.type === "chamfer" && c.value === 3)).toBe(true);
    tool.click({ x: 20, y: 20 }, { x: 0, y: 0 });
    expect(tool.prompt.value?.field.value.value).toBe(3);
  });

  it("слишком большой отступ оставляет поле открытым с ошибкой", () => {
    const { tool, sketch } = setup();
    tool.click({ x: 20, y: 0 }, { x: 0, y: 0 });
    tool.type("50");
    tool.confirm();
    expect(sketch.applyEdit).not.toHaveBeenCalled();
    expect(tool.prompt.value?.field.error.value).toBe("Отступ слишком большой для этих отрезков");
  });

  it("два отрезка по очереди и Esc работают как у скругления", () => {
    const { tool } = setup([line("h", -10, 0, 10, 0), line("v", 0, -10, 0, 10)]);
    tool.click({ x: 5, y: 0 }, { x: 0, y: 0 });
    expect(tool.highlightedIds.value).toEqual(["h"]);
    expect(tool.cancelStep()).toBe(true);
    tool.click({ x: 5, y: 0 }, { x: 0, y: 0 });
    tool.click({ x: 0, y: 5 }, { x: 0, y: 0 });
    expect(tool.prompt.value?.sides.map((s) => s.lineId)).toEqual(["h", "v"]);
    expect(tool.cancelStep()).toBe(true);
    expect(tool.cancelStep()).toBe(false);
  });
});
