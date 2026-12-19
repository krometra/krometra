import { describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import type { SketchConstraint, SketchEntity } from "@/types/api";
import type { SketchTool } from "@/composables/shared/useSketch";
import { useFilletTool } from "./useFilletTool";
import { useChamferTool } from "./useChamferTool";
import { useTrimTool } from "./useTrimTool";
import { useExtendTool } from "./useExtendTool";
import { useSplitTool } from "./useSplitTool";

const line = (id: string, x1: number, y1: number, x2: number, y2: number): SketchEntity => ({
  id,
  type: "line",
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
});

const arc = (
  id: string,
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number,
): SketchEntity => ({
  id,
  type: "arc",
  center: { x: cx, y: cy },
  radius,
  startAngle,
  endAngle,
});

function sketchStub(entities: SketchEntity[]) {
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
  return sketch;
}

const corner = () => [line("a", 0, 0, 20, 0), line("b", 20, 0, 20, 20)];

function fillet(entities: SketchEntity[], zoom = 1) {
  const sketch = sketchStub(entities);
  const tool = useFilletTool({ tool: ref<SketchTool>("fillet"), sketch, zoom: () => zoom, canvasRect: () => undefined });
  return { sketch, tool };
}

describe("инструмент скругления", () => {
  it("наведение на угол показывает маркер", () => {
    const { tool } = fillet(corner());
    tool.move({ x: 19, y: 1 });
    expect(tool.marker.value?.at).toEqual({ x: 20, y: 0 });
  });

  it("клик по углу открывает радиус с подсказкой и превью дуги", () => {
    const { tool } = fillet(corner());
    tool.click({ x: 20, y: 0 }, { x: 100, y: 100 });
    expect(tool.prompt.value?.field.value.value).toBe(4);
    expect(tool.preview.value).toMatchObject({ type: "arc", radius: 4 });
  });

  it("подтверждение применяет скругление, следующий угол предлагает тот же радиус", () => {
    const { tool, sketch } = fillet([...corner(), line("c", 20, 20, 0, 20)]);
    tool.click({ x: 20, y: 0 }, { x: 0, y: 0 });
    tool.type("3");
    tool.confirm();
    expect(sketch.applyEdit).toHaveBeenCalledOnce();
    expect(sketch.entities.value.filter((e) => e.type === "arc")).toHaveLength(1);
    expect(tool.prompt.value).toBeNull();
    tool.click({ x: 20, y: 20 }, { x: 0, y: 0 });
    expect(tool.prompt.value?.field.value.value).toBe(3);
  });

  it("слишком большой радиус оставляет поле открытым с ошибкой", () => {
    const { tool, sketch } = fillet(corner());
    tool.click({ x: 20, y: 0 }, { x: 0, y: 0 });
    tool.type("50");
    tool.confirm();
    expect(sketch.applyEdit).not.toHaveBeenCalled();
    expect(tool.prompt.value?.field.error.value).toBe("Радиус слишком большой для этих отрезков");
  });

  it("два отрезка по очереди, Esc сбрасывает первый", () => {
    const { tool } = fillet([line("h", -10, 0, 10, 0), line("v", 0, -10, 0, 10)]);
    tool.click({ x: 5, y: 0 }, { x: 0, y: 0 });
    expect(tool.highlightedIds.value).toEqual(["h"]);
    expect(tool.cancelStep()).toBe(true);
    expect(tool.highlightedIds.value).toEqual([]);
    tool.click({ x: 5, y: 0 }, { x: 0, y: 0 });
    tool.click({ x: 0, y: 5 }, { x: 0, y: 0 });
    expect(tool.prompt.value?.sides.map((s) => s.lineId)).toEqual(["h", "v"]);
    expect(tool.cancelStep()).toBe(true);
    expect(tool.cancelStep()).toBe(false);
  });

  it("скругляет угол line + arc по клику на угол и по очереди", () => {
    const { tool, sketch } = fillet([line("l", 10, 0, 20, 0), arc("a", 0, 0, 10, 0, Math.PI / 2)], 5);
    const arcMid = { x: 10 * Math.cos(Math.PI / 4), y: 10 * Math.sin(Math.PI / 4) };
    tool.move(arcMid);
    expect(tool.highlightedIds.value).toEqual(["a"]);
    tool.move({ x: 10.1, y: 0.1 });
    expect(tool.marker.value?.at.x).toBeCloseTo(10, 9);
    expect(tool.marker.value?.at.y).toBeCloseTo(0, 9);
    tool.click({ x: 10, y: 0 }, { x: 0, y: 0 });
    tool.type("2");
    expect(tool.preview.value).toMatchObject({ type: "arc", radius: 2 });
    tool.confirm();
    expect(sketch.applyEdit).toHaveBeenCalledOnce();
    expect(sketch.entities.value.filter((e) => e.type === "arc")).toHaveLength(2);

    const seq = fillet([line("l", 0, 5, 15, 5), arc("a", 0, 0, 10, 0, Math.PI / 2)], 5);
    seq.tool.click({ x: 10 * Math.cos(Math.PI / 3), y: 10 * Math.sin(Math.PI / 3) }, { x: 0, y: 0 });
    expect(seq.tool.highlightedIds.value).toEqual(["a"]);
    seq.tool.click({ x: 12, y: 5 }, { x: 0, y: 0 });
    expect(seq.tool.prompt.value?.sides.map((s) => s.lineId)).toEqual(["a", "l"]);
    seq.tool.type("2");
    seq.tool.confirm();
    expect(seq.sketch.applyEdit).toHaveBeenCalledOnce();
    expect(seq.sketch.entities.value.filter((e) => e.type === "arc")).toHaveLength(2);
  });

  it("скругляет угол arc + arc по клику на угол и по очереди", () => {
    const { tool, sketch } = fillet([
      arc("a", 0, 0, 10, 0, Math.PI / 2),
      arc("b", 20, 0, 10, Math.PI / 2, Math.PI),
    ], 5);
    tool.click({ x: 10, y: 0 }, { x: 0, y: 0 });
    tool.type("2");
    expect(tool.preview.value).toMatchObject({ type: "arc", radius: 2 });
    tool.confirm();
    expect(sketch.applyEdit).toHaveBeenCalledOnce();
    expect(sketch.entities.value.filter((e) => e.type === "arc")).toHaveLength(3);

    const seq = fillet([
      arc("a", 0, 0, 10, 0, Math.PI),
      arc("b", 10, 0, 10, 0, Math.PI),
    ], 5);
    seq.tool.click({ x: 10 * Math.cos((2 * Math.PI) / 3), y: 10 * Math.sin((2 * Math.PI) / 3) }, { x: 0, y: 0 });
    expect(seq.tool.highlightedIds.value).toEqual(["a"]);
    seq.tool.click({ x: 10 + 10 * Math.cos(Math.PI / 3), y: 10 * Math.sin(Math.PI / 3) }, { x: 0, y: 0 });
    expect(seq.tool.prompt.value?.sides.map((s) => s.lineId)).toEqual(["a", "b"]);
    seq.tool.type("2");
    seq.tool.confirm();
    expect(seq.sketch.applyEdit).toHaveBeenCalledOnce();
    expect(seq.sketch.entities.value.filter((e) => e.type === "arc")).toHaveLength(3);
  });

  it("фаска по-прежнему принимает только отрезки и игнорирует дуги", () => {
    const sketch = sketchStub([line("l", 10, 0, 20, 0), arc("a", 0, 0, 10, 0, Math.PI / 2)]);
    const tool = useChamferTool({ tool: ref<SketchTool>("chamfer"), sketch, zoom: () => 5, canvasRect: () => undefined });
    const arcMid = { x: 10 * Math.cos(Math.PI / 4), y: 10 * Math.sin(Math.PI / 4) };
    tool.move(arcMid);
    expect(tool.highlightedIds.value).toEqual([]);
    tool.move({ x: 10.1, y: 0.1 });
    expect(tool.marker.value).toBeNull();
    tool.click({ x: 10, y: 0 }, { x: 0, y: 0 });
    expect(tool.prompt.value).toBeNull();
    tool.click({ x: 15, y: 0 }, { x: 0, y: 0 });
    expect(tool.highlightedIds.value).toContain("l");
    tool.move(arcMid);
    expect(tool.highlightedIds.value).toEqual(["l"]);
    tool.click(arcMid, { x: 0, y: 0 });
    expect(tool.prompt.value).toBeNull();
    expect(tool.highlightedIds.value).toEqual([]);
  });

  it("асимметричная фаска использует второе поле, а пустое оставляет симметричную", () => {
    const sketch = sketchStub([...corner(), line("c", 20, 20, 0, 20)]);
    const tool = useChamferTool({ tool: ref<SketchTool>("chamfer"), sketch, zoom: () => 1, canvasRect: () => undefined });
    tool.click({ x: 20, y: 0 }, { x: 0, y: 0 });
    expect(tool.prompt.value?.field2?.text.value).toBe("");
    tool.type("3");
    expect(tool.preview.value).toMatchObject({ type: "line", start: { x: 17, y: 0 }, end: { x: 20, y: 3 } });
    tool.type2("4");
    expect(tool.preview.value).toMatchObject({ type: "line", start: { x: 17, y: 0 }, end: { x: 20, y: 4 } });
    tool.confirm();
    expect(sketch.applyEdit).toHaveBeenCalledOnce();
    expect(sketch.constraints.value.some((c) => c.type === "length" && c.value === 5)).toBe(true);
    expect(sketch.constraints.value.some((c) => c.type === "chamfer")).toBe(false);

    tool.click({ x: 20, y: 20 }, { x: 0, y: 0 });
    expect(tool.prompt.value?.field.value.value).toBe(3);
    expect(tool.prompt.value?.field2?.value.value).toBe(4);
    tool.type2("-1");
    expect(tool.preview.value).toBeNull();
    tool.confirm();
    expect(sketch.applyEdit).toHaveBeenCalledOnce();
    expect(tool.prompt.value?.field2?.error.value).not.toBeNull();

    tool.type2("");
    expect(tool.preview.value).toMatchObject({ type: "line", start: { x: 20, y: 17 }, end: { x: 17, y: 20 } });
    tool.confirm();
    expect(sketch.applyEdit).toHaveBeenCalledTimes(2);
    expect(sketch.constraints.value.some((c) => c.type === "chamfer" && c.value === 3)).toBe(true);
  });
});

describe("инструмент усечения", () => {
  it("подсвечивает удаляемый участок и удаляет его кликом", () => {
    const sketch = sketchStub([line("a", 0, 0, 10, 0), line("v", 6, -5, 6, 5)]);
    const tool = useTrimTool({ tool: ref<SketchTool>("trim"), sketch, zoom: () => 10 });
    tool.move({ x: 8, y: 0 });
    expect(tool.removal.value).toMatchObject({ start: { x: 6, y: 0 }, end: { x: 10, y: 0 } });
    tool.click({ x: 8, y: 0 });
    expect(sketch.entities.value[0]).toMatchObject({ start: { x: 0, y: 0 }, end: { x: 6, y: 0 } });
    expect(tool.removal.value).toBeNull();
  });

  it("протягивание через 2 пересекаемых отрезка усекает оба за один шаг истории", () => {
    const sketch = sketchStub([
      line("a", 0, 0, 10, 0),
      line("b", 0, 4, 10, 4),
      line("v", 6, -2, 6, 6),
    ]);
    const tool = useTrimTool({ tool: ref<SketchTool>("trim"), sketch, zoom: () => 10 });
    tool.startDrag({ x: 8, y: 0 });
    tool.move({ x: 8, y: 2 });
    tool.move({ x: 8, y: 4 });
    expect(sketch.applyEdit).not.toHaveBeenCalled();
    tool.endDrag();
    expect(sketch.applyEdit).toHaveBeenCalledOnce();
    expect(sketch.entities.value[0]).toMatchObject({ start: { x: 0, y: 0 }, end: { x: 6, y: 0 } });
    expect(sketch.entities.value[1]).toMatchObject({ start: { x: 0, y: 4 }, end: { x: 6, y: 4 } });
    expect(tool.removal.value).toBeNull();
  });

  it("не усекает повторно оставшийся фрагмент, пока курсор не ушёл с кривой", () => {
    const sketch = sketchStub([line("a", 0, 0, 10, 0), line("v", 5, -5, 5, 5)]);
    const tool = useTrimTool({ tool: ref<SketchTool>("trim"), sketch, zoom: () => 10 });
    tool.startDrag({ x: 5.5, y: 0 });
    tool.move({ x: 4.5, y: 0.1 });
    tool.endDrag();
    expect(sketch.entities.value).toHaveLength(2);
    expect(sketch.entities.value[0]).toMatchObject({ id: "a", start: { x: 0, y: 0 }, end: { x: 5, y: 0 } });
    expect(sketch.applyEdit).toHaveBeenCalledOnce();
  });

  it("если при протягивании ничего не задето, история не пополняется", () => {
    const sketch = sketchStub([line("a", 0, 0, 10, 0)]);
    const tool = useTrimTool({ tool: ref<SketchTool>("trim"), sketch, zoom: () => 10 });
    tool.startDrag({ x: 5, y: 5 });
    tool.move({ x: 8, y: 8 });
    tool.endDrag();
    expect(sketch.applyEdit).not.toHaveBeenCalled();
    expect(sketch.entities.value).toHaveLength(1);
  });

  it("reset и endDrag сбрасывают состояние протягивания", () => {
    const sketch = sketchStub([line("a", 0, 0, 10, 0), line("b", 0, 4, 10, 4), line("v", 6, -2, 6, 6)]);
    const tool = useTrimTool({ tool: ref<SketchTool>("trim"), sketch, zoom: () => 10 });
    tool.startDrag({ x: 8, y: 0 });
    tool.reset();
    expect(sketch.applyEdit).toHaveBeenCalledOnce();
    expect(tool.removal.value).toBeNull();
    tool.move({ x: 8, y: 4 });
    expect(sketch.applyEdit).toHaveBeenCalledOnce();
    expect(sketch.entities.value[1]).toMatchObject({ start: { x: 0, y: 4 }, end: { x: 10, y: 4 } });
    expect(tool.removal.value).toMatchObject({ start: { x: 6, y: 4 }, end: { x: 10, y: 4 } });
    tool.endDrag();
    expect(sketch.applyEdit).toHaveBeenCalledOnce();
  });
});

describe("инструмент продления", () => {
  it("показывает превью продления и применяет его кликом", () => {
    const sketch = sketchStub([line("a", 0, 0, 5, 0), line("w", 10, -5, 10, 5)]);
    const tool = useExtendTool({ tool: ref<SketchTool>("extend"), sketch, zoom: () => 10 });
    tool.move({ x: 4.5, y: 0 });
    expect(tool.preview.value).toMatchObject({ type: "line", start: { x: 5, y: 0 }, end: { x: 10, y: 0 } });
    tool.click({ x: 4.5, y: 0 });
    expect(sketch.applyEdit).toHaveBeenCalledOnce();
    expect(sketch.entities.value[0]).toMatchObject({ start: { x: 0, y: 0 }, end: { x: 10, y: 0 } });
    expect(sketch.constraints.value).toHaveLength(1);
    expect(sketch.constraints.value[0]).toMatchObject({
      type: "point_on_curve",
      anchors: [
        { entity_id: "a", sub_index: 1 },
        { entity_id: "w", sub_index: 0 },
      ],
    });
    expect(tool.preview.value).toBeNull();
  });
});

describe("инструмент разделения", () => {
  it("подсвечивает кривую и точку деления, затем делит её кликом", () => {
    const sketch = sketchStub([line("a", 0, 0, 10, 0)]);
    const tool = useSplitTool({ tool: ref<SketchTool>("split"), sketch, zoom: () => 10 });
    tool.move({ x: 4, y: 0.2 });
    expect(tool.highlightedIds.value).toEqual(["a"]);
    expect(tool.marker.value?.at.x).toBeCloseTo(4, 6);
    expect(tool.marker.value?.at.y).toBeCloseTo(0, 6);
    tool.click({ x: 4, y: 0.2 });
    expect(sketch.applyEdit).toHaveBeenCalledOnce();
    expect(sketch.entities.value).toHaveLength(2);
    expect(sketch.entities.value[0]).toMatchObject({ id: "a", start: { x: 0, y: 0 }, end: { x: 4, y: 0 } });
    expect(sketch.entities.value[1]).toMatchObject({ type: "line", start: { x: 4, y: 0 }, end: { x: 10, y: 0 } });
    expect(sketch.constraints.value.map((c) => c.type)).toEqual(["coincident", "collinear"]);
    expect(tool.marker.value).toBeNull();
    expect(tool.highlightedIds.value).toEqual([]);
  });

  it("не применяет разделение в конце отрезка и сбрасывает подсветку через reset", () => {
    const sketch = sketchStub([line("a", 0, 0, 10, 0)]);
    const tool = useSplitTool({ tool: ref<SketchTool>("split"), sketch, zoom: () => 10 });
    tool.click({ x: 0, y: 0 });
    expect(sketch.applyEdit).not.toHaveBeenCalled();
    tool.move({ x: 5, y: 0 });
    expect(tool.highlightedIds.value).toEqual(["a"]);
    tool.reset();
    expect(tool.marker.value).toBeNull();
    expect(tool.highlightedIds.value).toEqual([]);
  });
});
