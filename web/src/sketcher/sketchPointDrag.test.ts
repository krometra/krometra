import { describe, expect, it } from "vitest";
import type { SketchArc, SketchCircle, SketchConstraint, SketchEntity, SketchLine } from "@/types/api";
import { applyPointDrag, moveEntityPoint } from "./sketchPointDrag";

const makeLine = (id: string, x1: number, y1: number, x2: number, y2: number): SketchLine => ({
  id,
  type: "line",
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
});

const makeCircle = (id: string, cx: number, cy: number, radius: number): SketchCircle => ({
  id,
  type: "circle",
  center: { x: cx, y: cy },
  radius,
});

const makeArc = (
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

describe("moveEntityPoint", () => {
  it("moves line start and end without mutating original", () => {
    const line = makeLine("l1", 0, 0, 10, 0);
    const movedStart = moveEntityPoint(line, 0, { x: 2, y: 3 }) as SketchLine;
    expect(movedStart.start).toEqual({ x: 2, y: 3 });
    expect(movedStart.end).toEqual({ x: 10, y: 0 });
    expect(line.start).toEqual({ x: 0, y: 0 });
    expect(movedStart).not.toBe(line);
    expect(movedStart.end).not.toBe(line.end);

    const movedEnd = moveEntityPoint(line, 1, { x: 12, y: -4 }) as SketchLine;
    expect(movedEnd.start).toEqual({ x: 0, y: 0 });
    expect(movedEnd.end).toEqual({ x: 12, y: -4 });
    expect(line.end).toEqual({ x: 10, y: 0 });
    expect(movedEnd.start).not.toBe(line.start);
  });

  it("moves circle center and updates radius with positive minimum", () => {
    const circle = makeCircle("c1", 5, 5, 10);
    const movedCenter = moveEntityPoint(circle, 0, { x: 8, y: 9 }) as SketchCircle;
    expect(movedCenter.center).toEqual({ x: 8, y: 9 });
    expect(movedCenter.radius).toBe(10);
    expect(circle.center).toEqual({ x: 5, y: 5 });

    const resized = moveEntityPoint(circle, 1, { x: 8, y: 9 }) as SketchCircle;
    expect(resized.center).toEqual({ x: 5, y: 5 });
    expect(resized.radius).toBeCloseTo(5, 6);
    expect(circle.radius).toBe(10);

    const clamped = moveEntityPoint(circle, 1, { x: 5, y: 5 }) as SketchCircle;
    expect(clamped.radius).toBe(1e-4);
  });

  it("moves arc center and updates startAngle and endAngle preserving positive radius", () => {
    const arc = makeArc("a1", 0, 0, 10, 0, Math.PI / 2);
    const movedCenter = moveEntityPoint(arc, 0, { x: 3, y: 4 }) as SketchArc;
    expect(movedCenter.center).toEqual({ x: 3, y: 4 });
    expect(movedCenter.radius).toBe(10);
    expect(movedCenter.startAngle).toBe(0);
    expect(movedCenter.endAngle).toBe(Math.PI / 2);
    expect(arc.center).toEqual({ x: 0, y: 0 });

    const movedStart = moveEntityPoint(arc, 1, { x: 0, y: 10 }) as SketchArc;
    expect(movedStart.startAngle).toBeCloseTo(Math.PI / 2, 6);
    expect(movedStart.endAngle).toBe(Math.PI / 2);
    expect(movedStart.radius).toBe(10);
    expect(arc.startAngle).toBe(0);

    const movedEnd = moveEntityPoint(arc, 2, { x: -10, y: 0 }) as SketchArc;
    expect(movedEnd.startAngle).toBe(0);
    expect(movedEnd.endAngle).toBeCloseTo(Math.PI, 6);
    expect(movedEnd.radius).toBe(10);
    expect(arc.endAngle).toBe(Math.PI / 2);

    const zeroRadiusArc = makeArc("a2", 0, 0, 0, 0, 1);
    const keptPositive = moveEntityPoint(zeroRadiusArc, 1, { x: 1, y: 1 }) as SketchArc;
    expect(keptPositive.radius).toBe(1e-4);
    expect(keptPositive.startAngle).toBeCloseTo(Math.PI / 4, 6);
  });
});

describe("applyPointDrag", () => {
  it("moves coincident vertices together and keeps constraints satisfied with solve: true", () => {
    const l1 = makeLine("l1", 0, 0, 10, 0);
    const l2 = makeLine("l2", 10, 0, 20, 10);
    const constraints: SketchConstraint[] = [
      {
        id: "c1",
        type: "coincident",
        anchors: [
          { entity_id: "l1", sub_index: 1 },
          { entity_id: "l2", sub_index: 0 },
        ],
        value: null,
      },
      {
        id: "c2",
        type: "horizontal",
        anchors: [{ entity_id: "l1", sub_index: 0 }],
        value: null,
      },
    ];

    const result = applyPointDrag([l1, l2], constraints, "l1", 1, { x: 15, y: 6 }, { solve: true });
    expect(result.moved).toBe(true);
    const nextL1 = result.entities[0] as SketchLine;
    const nextL2 = result.entities[1] as SketchLine;
    expect(nextL1.end.x).toBeCloseTo(15, 2);
    expect(nextL2.start.x).toBeCloseTo(nextL1.end.x, 2);
    expect(nextL2.start.y).toBeCloseTo(nextL1.end.y, 2);
    expect(nextL1.start.y).toBeCloseTo(nextL1.end.y, 2);
    expect(l1.end).toEqual({ x: 10, y: 0 });
    expect(l2.start).toEqual({ x: 10, y: 0 });
  });

  it("moves coincident vertices without solving when solve: false", () => {
    const l1 = makeLine("l1", 0, 0, 10, 0);
    const l2 = makeLine("l2", 10, 0, 20, 10);
    const constraints: SketchConstraint[] = [
      {
        id: "c1",
        type: "coincident",
        anchors: [
          { entity_id: "l1", sub_index: 1 },
          { entity_id: "l2", sub_index: 0 },
        ],
        value: null,
      },
      {
        id: "c2",
        type: "horizontal",
        anchors: [{ entity_id: "l1", sub_index: 0 }],
        value: null,
      },
    ];

    const result = applyPointDrag([l1, l2], constraints, "l1", 1, { x: 15, y: 6 }, { solve: false });
    expect(result.moved).toBe(true);
    const nextL1 = result.entities[0] as SketchLine;
    const nextL2 = result.entities[1] as SketchLine;
    expect(nextL1.start).toEqual({ x: 0, y: 0 });
    expect(nextL1.end).toEqual({ x: 15, y: 6 });
    expect(nextL2.start).toEqual({ x: 15, y: 6 });
    expect(nextL2.end).toEqual({ x: 20, y: 10 });
  });

  it("returns cloned copies and moved: false when entityId is missing", () => {
    const entities: SketchEntity[] = [makeLine("l1", 1, 2, 3, 4)];
    const constraints: SketchConstraint[] = [
      {
        id: "c1",
        type: "horizontal",
        anchors: [{ entity_id: "l1", sub_index: 0 }],
        value: null,
      },
    ];

    const result = applyPointDrag(entities, constraints, "missing", 0, { x: 10, y: 20 });
    expect(result.moved).toBe(false);
    expect(result.entities).toEqual(entities);
    expect(result.constraints).toEqual(constraints);
    expect(result.entities[0]).not.toBe(entities[0]);
    expect((result.entities[0] as SketchLine).start).not.toBe((entities[0] as SketchLine).start);
    expect(result.constraints[0]).not.toBe(constraints[0]);
    expect(result.constraints[0].anchors[0]).not.toBe(constraints[0].anchors[0]);
  });

  it("returns moved: false for unsupported subIndex", () => {
    const entities: SketchEntity[] = [makeCircle("c1", 0, 0, 5)];
    const result = applyPointDrag(entities, [], "c1", 2, { x: 10, y: 0 });
    expect(result.moved).toBe(false);
    expect(result.entities).toEqual(entities);
    expect(result.entities[0]).not.toBe(entities[0]);
  });
});
