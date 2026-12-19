import { describe, expect, it } from "vitest";
import type { SketchArc, SketchCircle, SketchConstraint, SketchEntity, SketchLine } from "@/types/api";
import { applySplit, findSplitTarget } from "./sketchSplit";

const line = (id: string, x1: number, y1: number, x2: number, y2: number, construction?: boolean): SketchLine => ({
  id,
  type: "line",
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
  ...(construction ? { construction: true } : {}),
});

function idCounter() {
  let n = 0;
  return () => `s${n++}`;
}

const byId = <T extends { id: string }>(list: T[], id: string) => list.find((item) => item.id === id)!;

describe("findSplitTarget", () => {
  it("проецирует точку на ближайший поддерживаемый отрезок", () => {
    const a = line("a", 0, 0, 10, 0);
    const b = line("b", 0, 2, 10, 2);
    const target = findSplitTarget([a, b], { x: 4, y: 0.2 }, 0.5);
    expect(target).not.toBeNull();
    expect(target?.entity.id).toBe("a");
    expect(target?.point.x).toBeCloseTo(4, 6);
    expect(target?.point.y).toBeCloseTo(0, 6);
    expect(target?.t).toBeCloseTo(0.4, 6);
  });

  it("проецирует точку на дугу и окружность", () => {
    const arc: SketchArc = { id: "arc", type: "arc", center: { x: 0, y: 0 }, radius: 5, startAngle: 0, endAngle: Math.PI };
    const arcTarget = findSplitTarget([arc], { x: 0, y: 5.2 }, 0.5);
    expect(arcTarget?.entity.id).toBe("arc");
    expect(arcTarget?.t).toBeCloseTo(0.5, 6);
    expect(arcTarget?.point.x).toBeCloseTo(0, 6);
    expect(arcTarget?.point.y).toBeCloseTo(5, 6);

    const circle: SketchCircle = { id: "c", type: "circle", center: { x: 0, y: 0 }, radius: 5 };
    const circleTarget = findSplitTarget([circle], { x: 5.1, y: 0 }, 0.5);
    expect(circleTarget?.entity.id).toBe("c");
    expect(circleTarget?.t).toBeCloseTo(0, 6);
    expect(circleTarget?.point.x).toBeCloseTo(5, 6);
    expect(circleTarget?.point.y).toBeCloseTo(0, 6);
  });

  it("игнорирует неподдерживаемые сущности и точки вне tolerance", () => {
    const entities: SketchEntity[] = [
      { id: "i", type: "infline", point: { x: 0, y: 0 }, angle: 0 },
      { id: "r", type: "rectangle", corner1: { x: 0, y: 0 }, corner2: { x: 10, y: 10 } },
      line("a", 0, 5, 10, 5),
    ];
    expect(findSplitTarget(entities, { x: 5, y: 0 }, 0.5)).toBeNull();
    expect(findSplitTarget([line("d", 0, 0, 0, 0)], { x: 0, y: 0 }, 0.5)).toBeNull();
  });
});

describe("applySplit", () => {
  it("делит отрезок на два, переносит конец, снимает длину и добавляет coincident/collinear", () => {
    const seg = line("a", 0, 0, 10, 0, true);
    const target = findSplitTarget([seg], { x: 4, y: 0.1 }, 0.5)!;
    const constraints: SketchConstraint[] = [
      { id: "h", type: "horizontal", anchors: [{ entity_id: "a", sub_index: 0 }], value: null },
      { id: "len", type: "length", anchors: [{ entity_id: "a", sub_index: 0 }], value: 10 },
      {
        id: "end",
        type: "coincident",
        anchors: [{ entity_id: "a", sub_index: 1 }, { entity_id: "x", sub_index: 0 }],
        value: null,
      },
    ];
    const edit = applySplit([seg], constraints, target, idCounter());
    expect(edit).not.toBeNull();
    const first = byId(edit!.entities, "a") as SketchLine;
    const second = byId(edit!.entities, "s0") as SketchLine;
    expect(first).toMatchObject({ start: { x: 0, y: 0 }, end: { x: 4, y: 0 }, construction: true });
    expect(second).toMatchObject({ start: { x: 4, y: 0 }, end: { x: 10, y: 0 }, construction: true });

    const byConstraint = new Map(edit!.constraints.map((c) => [c.id, c]));
    expect(byConstraint.has("len")).toBe(false);
    expect(byConstraint.get("h")?.anchors).toEqual([{ entity_id: "a", sub_index: 0 }]);
    expect(byConstraint.get("end")?.anchors[0]).toEqual({ entity_id: "s0", sub_index: 1 });
    expect(edit!.constraints).toContainEqual({
      id: "s1",
      type: "coincident",
      anchors: [{ entity_id: "a", sub_index: 1 }, { entity_id: "s0", sub_index: 0 }],
      value: null,
    });
    expect(edit!.constraints).toContainEqual({
      id: "s2",
      type: "collinear",
      anchors: [{ entity_id: "a", sub_index: 0 }, { entity_id: "s0", sub_index: 0 }],
      value: null,
    });
  });

  it("не делит отрезок в концах или при отсутствующей сущности", () => {
    const seg = line("a", 0, 0, 10, 0);
    expect(applySplit([seg], [], { entity: seg, point: seg.start, t: 0 }, idCounter())).toBeNull();
    expect(applySplit([seg], [], { entity: seg, point: seg.end, t: 1 }, idCounter())).toBeNull();
    expect(applySplit([], [], { entity: seg, point: { x: 5, y: 0 }, t: 0.5 }, idCounter())).toBeNull();
  });

  it("делит дугу на две с общим центром, радиусом и точкой стыка", () => {
    const arc: SketchArc = { id: "a", type: "arc", center: { x: 1, y: 2 }, radius: 5, startAngle: 0, endAngle: Math.PI };
    const target = findSplitTarget([arc], { x: 1, y: 7 }, 0.5)!;
    const constraints: SketchConstraint[] = [
      {
        id: "end",
        type: "coincident",
        anchors: [{ entity_id: "a", sub_index: 2 }, { entity_id: "x", sub_index: 0 }],
        value: null,
      },
    ];
    const edit = applySplit([arc], constraints, target, idCounter());
    expect(edit).not.toBeNull();
    const first = byId(edit!.entities, "a") as SketchArc;
    const second = byId(edit!.entities, "s0") as SketchArc;
    expect(first.startAngle).toBeCloseTo(0, 6);
    expect(first.endAngle).toBeCloseTo(Math.PI / 2, 6);
    expect(second.startAngle).toBeCloseTo(Math.PI / 2, 6);
    expect(second.endAngle).toBeCloseTo(Math.PI, 6);
    expect(second.center).toEqual(arc.center);
    expect(second.radius).toBe(arc.radius);

    expect(edit!.constraints.find((c) => c.id === "end")?.anchors[0]).toEqual({ entity_id: "s0", sub_index: 2 });
    expect(edit!.constraints).toContainEqual({
      id: "s1",
      type: "coincident",
      anchors: [{ entity_id: "a", sub_index: 2 }, { entity_id: "s0", sub_index: 1 }],
      value: null,
    });
    expect(edit!.constraints).toContainEqual({
      id: "s2",
      type: "coincident",
      anchors: [{ entity_id: "a", sub_index: 0 }, { entity_id: "s0", sub_index: 0 }],
      value: null,
    });
    expect(edit!.constraints).toContainEqual({
      id: "s3",
      type: "equal",
      anchors: [{ entity_id: "a", sub_index: 0 }, { entity_id: "s0", sub_index: 0 }],
      value: null,
    });
  });

  it("не делит дугу в крайних точках", () => {
    const arc: SketchArc = { id: "a", type: "arc", center: { x: 0, y: 0 }, radius: 5, startAngle: 0, endAngle: Math.PI };
    expect(applySplit([arc], [], { entity: arc, point: { x: 5, y: 0 }, t: 0 }, idCounter())).toBeNull();
    expect(applySplit([arc], [], { entity: arc, point: { x: -5, y: 0 }, t: 1 }, idCounter())).toBeNull();
  });

  it("делит окружность на две полуокружности с согласованными ограничениями", () => {
    const circle: SketchCircle = { id: "c", type: "circle", center: { x: 2, y: 3 }, radius: 4, construction: true };
    const target = findSplitTarget([circle], { x: 2, y: 7 }, 0.5)!;
    const edit = applySplit([circle], [], target, idCounter());
    expect(edit).not.toBeNull();
    const first = byId(edit!.entities, "c") as SketchArc;
    const second = byId(edit!.entities, "s0") as SketchArc;
    expect(first.type).toBe("arc");
    expect(second.type).toBe("arc");
    expect(first.construction).toBe(true);
    expect(second.construction).toBe(true);
    expect(first.startAngle).toBeCloseTo(Math.PI / 2, 6);
    expect(first.endAngle).toBeCloseTo((3 * Math.PI) / 2, 6);
    expect(second.startAngle).toBeCloseTo((3 * Math.PI) / 2, 6);
    expect(second.endAngle).toBeCloseTo((5 * Math.PI) / 2, 6);

    expect(edit!.constraints).toEqual([
      { id: "s1", type: "coincident", anchors: [{ entity_id: "c", sub_index: 1 }, { entity_id: "s0", sub_index: 2 }], value: null },
      { id: "s2", type: "coincident", anchors: [{ entity_id: "c", sub_index: 2 }, { entity_id: "s0", sub_index: 1 }], value: null },
      { id: "s3", type: "coincident", anchors: [{ entity_id: "c", sub_index: 0 }, { entity_id: "s0", sub_index: 0 }], value: null },
      { id: "s4", type: "equal", anchors: [{ entity_id: "c", sub_index: 0 }, { entity_id: "s0", sub_index: 0 }], value: null },
    ]);
  });

  it("не делит вырожденную окружность", () => {
    const circle: SketchCircle = { id: "c", type: "circle", center: { x: 0, y: 0 }, radius: 0 };
    expect(applySplit([circle], [], { entity: circle, point: { x: 0, y: 0 }, t: 0 }, idCounter())).toBeNull();
  });
});
