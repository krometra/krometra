import { describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import type { SketchArc, SketchConstraint, SketchEntity, SketchLine } from "@/types/api";
import { createControlDispatcher } from "@/lib/control/dispatcher";
import type { EditorControlContext } from "./controlContext";
import { sketchModifyOps } from "./controlSketchModifyOps";

const line = (id: string, x1: number, y1: number, x2: number, y2: number): SketchLine => ({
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
): SketchArc => ({
  id,
  type: "arc",
  center: { x: cx, y: cy },
  radius,
  startAngle,
  endAngle,
});

function createContext(initial: SketchEntity[]) {
  const entities = ref<SketchEntity[]>(initial);
  const constraints = ref<SketchConstraint[]>([]);
  const solveResidual = ref(0);
  const sketch = {
    entities,
    constraints,
    solveResidual,
    applyCanvasEdit: vi.fn((nextEntities: SketchEntity[], nextConstraints: SketchConstraint[]) => {
      entities.value = nextEntities;
      constraints.value = nextConstraints;
    }),
    solve: vi.fn(async () => {}),
  };
  const context = {
    sketch,
    requireSketchMode: vi.fn(),
  } as unknown as EditorControlContext;
  return { context, entities, constraints, sketch };
}

function createDispatcher(context: EditorControlContext) {
  const dispatcher = createControlDispatcher();
  dispatcher.register(sketchModifyOps(context));
  dispatcher.markReady();
  return dispatcher;
}

describe("controlSketchModifyOps sketch.extend", () => {
  it("продлевает отрезок через канал управления и возвращает результат", async () => {
    const { context, entities, constraints, sketch } = createContext([
      line("a", 0, 0, 5, 0),
      line("w", 10, -5, 10, 5),
    ]);
    const dispatcher = createDispatcher(context);

    const reply = await dispatcher.request({ op: "sketch.extend", params: { at: [4.5, 0] } });

    expect(reply.ok).toBe(true);
    if (!reply.ok) return;
    expect(reply.result).toMatchObject({
      entityId: "a",
      end: "end",
      point: { x: 10, y: 0 },
      boundaryId: "w",
      residual: 0,
    });
    expect(sketch.applyCanvasEdit).toHaveBeenCalledOnce();
    expect(sketch.solve).toHaveBeenCalledOnce();
    expect(entities.value[0]).toMatchObject({ start: { x: 0, y: 0 }, end: { x: 10, y: 0 } });
    expect(constraints.value).toHaveLength(1);
    expect(constraints.value[0]?.type).toBe("point_on_curve");
  });

  it("возвращает not_found, если рядом нет отрезка или пересечения", async () => {
    const { context } = createContext([line("a", 0, 0, 5, 0)]);
    const dispatcher = createDispatcher(context);

    const reply = await dispatcher.request({ op: "sketch.extend", params: { at: [4.5, 0] } });

    expect(reply.ok).toBe(false);
    if (reply.ok) return;
    expect(reply.error.code).toBe("not_found");
  });
});

describe("controlSketchModifyOps sketch.split", () => {
  it("делит отрезок через канал управления и возвращает результат", async () => {
    const { context, entities, constraints, sketch } = createContext([line("a", 0, 0, 10, 0)]);
    const dispatcher = createDispatcher(context);

    const reply = await dispatcher.request({ op: "sketch.split", params: { at: [4, 0.2], tolerance: 0.5 } });

    expect(reply.ok).toBe(true);
    if (!reply.ok) return;
    expect(reply.result).toMatchObject({
      entityId: "a",
      point: { x: 4, y: 0 },
      t: 0.4,
      residual: 0,
    });
    expect(sketch.applyCanvasEdit).toHaveBeenCalledOnce();
    expect(sketch.solve).toHaveBeenCalledOnce();
    expect(entities.value).toHaveLength(2);
    expect(entities.value[0]).toMatchObject({ id: "a", start: { x: 0, y: 0 }, end: { x: 4, y: 0 } });
    expect(entities.value[1]).toMatchObject({ type: "line", start: { x: 4, y: 0 }, end: { x: 10, y: 0 } });
    expect(constraints.value.map((c) => c.type)).toEqual(["coincident", "collinear"]);
  });

  it("возвращает not_found вне tolerance и operation_failed на конце отрезка", async () => {
    const { context } = createContext([line("a", 0, 0, 10, 0)]);
    const dispatcher = createDispatcher(context);

    const miss = await dispatcher.request({ op: "sketch.split", params: { at: [5, 3], tolerance: 0.5 } });
    expect(miss.ok).toBe(false);
    if (!miss.ok) expect(miss.error.code).toBe("not_found");

    const end = await dispatcher.request({ op: "sketch.split", params: { at: [0, 0], tolerance: 0.5 } });
    expect(end.ok).toBe(false);
    if (!end.ok) expect(end.error.code).toBe("operation_failed");
  });
});

describe("controlSketchModifyOps sketch.fillet", () => {
  it("скругляет пары line+arc и arc+line одинаково", async () => {
    const la = createContext([line("l", 10, 0, 20, 0), arc("a", 0, 0, 10, 0, Math.PI / 2)]);
    const al = createContext([line("l", 10, 0, 20, 0), arc("a", 0, 0, 10, 0, Math.PI / 2)]);
    const resLA = await createDispatcher(la.context).request({
      op: "sketch.fillet",
      params: { lines: ["l", "a"], radius: 2 },
    });
    const resAL = await createDispatcher(al.context).request({
      op: "sketch.fillet",
      params: { lines: ["a", "l"], radius: 2 },
    });

    expect(resLA.ok).toBe(true);
    expect(resAL.ok).toBe(true);
    if (!resLA.ok || !resAL.ok) return;
    const arcLA = la.entities.value.find((e) => e.id === (resLA.result as { arcId: string }).arcId) as SketchArc;
    const arcAL = al.entities.value.find((e) => e.id === (resAL.result as { arcId: string }).arcId) as SketchArc;
    expect(arcLA.radius).toBeCloseTo(2, 9);
    expect(arcLA.center.x).toBeCloseTo(Math.sqrt(140), 9);
    expect(arcLA.center.y).toBeCloseTo(2, 9);
    expect(arcAL.center.x).toBeCloseTo(arcLA.center.x, 9);
    expect(arcAL.center.y).toBeCloseTo(arcLA.center.y, 9);
    expect(la.sketch.applyCanvasEdit).toHaveBeenCalledOnce();
    expect(la.sketch.solve).toHaveBeenCalledOnce();
  });

  it("скругляет пару arc+arc", async () => {
    const { context, entities, sketch } = createContext([
      arc("a", 0, 0, 10, 0, Math.PI / 2),
      arc("b", 20, 0, 10, Math.PI / 2, Math.PI),
    ]);
    const reply = await createDispatcher(context).request({
      op: "sketch.fillet",
      params: { lines: ["a", "b"], radius: 2 },
    });

    expect(reply.ok).toBe(true);
    if (!reply.ok) return;
    const created = entities.value.find((e) => e.id === (reply.result as { arcId: string }).arcId) as SketchArc;
    expect(created.radius).toBeCloseTo(2, 9);
    expect(created.center.x).toBeCloseTo(10, 9);
    expect(created.center.y).toBeCloseTo(Math.sqrt(44), 9);
    expect(sketch.applyCanvasEdit).toHaveBeenCalledOnce();
    expect(sketch.solve).toHaveBeenCalledOnce();
  });

  it("sketch.fillet отклоняет неизвестную сущность, а sketch.chamfer отклоняет дугу", async () => {
    const { context } = createContext([line("l", 10, 0, 20, 0), arc("a", 0, 0, 10, 0, Math.PI / 2)]);
    const dispatcher = createDispatcher(context);

    const missing = await dispatcher.request({ op: "sketch.fillet", params: { lines: ["l", "missing"], radius: 2 } });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error.code).toBe("not_found");

    const chamferArc = await dispatcher.request({ op: "sketch.chamfer", params: { lines: ["l", "a"], distance: 2 } });
    expect(chamferArc.ok).toBe(false);
    if (!chamferArc.ok) expect(chamferArc.error.code).toBe("not_found");
  });
});

describe("controlSketchModifyOps sketch.chamfer", () => {
  it("строит асимметричную фаску при передаче distance2", async () => {
    const { context, entities, constraints, sketch } = createContext([
      line("a", 0, 0, 20, 0),
      line("b", 20, 0, 20, 20),
    ]);
    const dispatcher = createDispatcher(context);

    const reply = await dispatcher.request({
      op: "sketch.chamfer",
      params: { lines: ["a", "b"], distance: 3, distance2: 4 },
    });

    expect(reply.ok).toBe(true);
    if (!reply.ok) return;
    const { lineId } = reply.result as { lineId: string };
    const created = entities.value.find((e) => e.id === lineId) as SketchLine;
    expect(created).toMatchObject({ type: "line", start: { x: 17, y: 0 }, end: { x: 20, y: 4 } });
    expect(entities.value[0]).toMatchObject({ id: "a", start: { x: 0, y: 0 }, end: { x: 17, y: 0 } });
    expect(entities.value[1]).toMatchObject({ id: "b", start: { x: 20, y: 4 }, end: { x: 20, y: 20 } });
    expect(constraints.value.some((c) => c.type === "length" && c.value === 5)).toBe(true);
    expect(constraints.value.some((c) => c.type === "chamfer")).toBe(false);
    expect(sketch.applyCanvasEdit).toHaveBeenCalledOnce();
    expect(sketch.solve).toHaveBeenCalledOnce();
  });

  it("сохраняет симметричную фаску без distance2", async () => {
    const { context, entities, constraints } = createContext([
      line("a", 0, 0, 20, 0),
      line("b", 20, 0, 20, 20),
    ]);
    const dispatcher = createDispatcher(context);

    const reply = await dispatcher.request({
      op: "sketch.chamfer",
      params: { lines: ["a", "b"], distance: 3 },
    });

    expect(reply.ok).toBe(true);
    if (!reply.ok) return;
    const { lineId } = reply.result as { lineId: string };
    const created = entities.value.find((e) => e.id === lineId) as SketchLine;
    expect(created).toMatchObject({ type: "line", start: { x: 17, y: 0 }, end: { x: 20, y: 3 } });
    expect(constraints.value.some((c) => c.type === "chamfer" && c.value === 3)).toBe(true);
  });
});
