import { describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import type { SketchConstraint, SketchEntity, SketchLine } from "@/types/api";
import { createControlDispatcher } from "@/lib/control/dispatcher";
import type { EditorControlContext } from "./controlContext";
import { sketchModifyOps } from "./controlSketchModifyOps";

const line = (id: string, x1: number, y1: number, x2: number, y2: number): SketchLine => ({
  id,
  type: "line",
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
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
