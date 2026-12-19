import { describe, expect, it } from "vitest";
import type { SketchArc, SketchConstraint, SketchEntity, SketchLine } from "@/types/api";
import { arcEndpoints } from "./arcGeometry";
import { findFilletCorner, filletLines, suggestFilletRadius, type FilletIds } from "./sketchFillet";
import { solveSketch } from "./solver/solveSketch";
import type { SketchEntity as SolverEntity } from "./solver/types";

const line = (id: string, x1: number, y1: number, x2: number, y2: number): SketchLine => ({
  id,
  type: "line",
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
});

const arc = (id: string, cx: number, cy: number, radius: number, startAngle: number, endAngle: number): SketchArc => ({
  id,
  type: "arc",
  center: { x: cx, y: cy },
  radius,
  startAngle,
  endAngle,
});

function rectangle(): { entities: SketchEntity[]; constraints: SketchConstraint[] } {
  const entities = [line("b", 0, 0, 20, 0), line("r", 20, 0, 20, 10), line("t", 20, 10, 0, 10), line("l", 0, 10, 0, 0)];
  const ids = ["b", "r", "t", "l"];
  const constraints: SketchConstraint[] = [
    ...ids.map((id, i) => ({
      id: `c${i}`,
      type: "coincident" as const,
      anchors: [{ entity_id: id, sub_index: 1 }, { entity_id: ids[(i + 1) % 4], sub_index: 0 }],
      value: null,
    })),
    { id: "hb", type: "horizontal", anchors: [{ entity_id: "b", sub_index: 0 }], value: null },
    { id: "ht", type: "horizontal", anchors: [{ entity_id: "t", sub_index: 0 }], value: null },
    { id: "vr", type: "vertical", anchors: [{ entity_id: "r", sub_index: 0 }], value: null },
    { id: "vl", type: "vertical", anchors: [{ entity_id: "l", sub_index: 0 }], value: null },
    { id: "lb", type: "length", anchors: [{ entity_id: "b", sub_index: 0 }], value: 20 },
  ];
  return { entities, constraints };
}

function ids(): FilletIds {
  let n = 0;
  return { arcId: "arc", constraintId: () => `f${n++}` };
}

const byId = <T extends { id: string }>(list: T[], id: string) => list.find((e) => e.id === id)!;

describe("скругление угла эскиза", () => {
  it("находит угол прямоугольника под курсором", () => {
    const corner = findFilletCorner({ x: 19.8, y: 0.1 }, rectangle().entities, 1);
    expect(corner?.at).toEqual({ x: 20, y: 0 });
    expect(corner?.sides.map((s) => s.lineId).sort()).toEqual(["b", "r"]);
  });

  it("не находит угол вдали от вершин", () => {
    expect(findFilletCorner({ x: 10, y: 0 }, rectangle().entities, 1)).toBeNull();
  });

  it("укорачивает отрезки и вставляет касательную дугу", () => {
    const { entities, constraints } = rectangle();
    const corner = findFilletCorner({ x: 20, y: 0 }, entities, 1)!;
    const result = filletLines(entities, constraints, corner.sides, 3, ids());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const out = result.edit.entities;
    expect(byId(out, "b")).toMatchObject({ start: { x: 0, y: 0 }, end: { x: 17, y: 0 } });
    expect((byId(out, "r") as SketchLine).start.y).toBeCloseTo(3, 9);
    const arc = byId(out, "arc") as SketchArc;
    expect(arc.center.x).toBeCloseTo(17, 9);
    expect(arc.center.y).toBeCloseTo(3, 9);
    expect(arc.endAngle - arc.startAngle).toBeCloseTo(Math.PI / 2, 9);
  });

  it("убирает ограничения старого угла и длину укороченного отрезка", () => {
    const { entities, constraints } = rectangle();
    const corner = findFilletCorner({ x: 20, y: 0 }, entities, 1)!;
    const result = filletLines(entities, constraints, corner.sides, 3, ids());
    if (!result.ok) throw new Error(result.error);
    const keptIds = result.edit.constraints.map((c) => c.id);
    expect(keptIds).not.toContain("c0");
    expect(keptIds).not.toContain("lb");
    expect(keptIds).toEqual(expect.arrayContaining(["c1", "c2", "c3", "hb", "vr"]));
    const types = result.edit.constraints.filter((c) => c.id.startsWith("f")).map((c) => c.type);
    expect(types.sort()).toEqual(["coincident", "coincident", "radius", "tangent", "tangent"]);
  });

  it("решатель держит скругление на месте", () => {
    const { entities, constraints } = rectangle();
    const corner = findFilletCorner({ x: 20, y: 0 }, entities, 1)!;
    const result = filletLines(entities, constraints, corner.sides, 3, ids());
    if (!result.ok) throw new Error(result.error);
    const out = solveSketch(result.edit.entities as SolverEntity[], result.edit.constraints);
    expect(out.residual).toBeLessThan(1e-3);
    expect(byId(out.entities, "arc").center!.x).toBeCloseTo(17, 3);
  });

  it("скругление едет за сдвинутой стороной и сохраняет радиус", () => {
    const { entities, constraints } = rectangle();
    const corner = findFilletCorner({ x: 20, y: 0 }, entities, 1)!;
    const result = filletLines(entities, constraints, corner.sides, 3, ids());
    if (!result.ok) throw new Error(result.error);
    const moved = result.edit.entities.map((e) =>
      e.id === "r" && e.type === "line" ? { ...e, start: { x: 25, y: e.start.y }, end: { x: 25, y: e.end.y } } : e,
    );
    const out = solveSketch(moved as SolverEntity[], result.edit.constraints);
    const arc = byId(out.entities, "arc");
    const right = byId(out.entities, "r");
    const bottom = byId(out.entities, "b");
    expect(out.residual).toBeLessThan(1e-2);
    expect(arc.radius).toBeCloseTo(3, 2);
    expect(arc.center!.x - right.start!.x).toBeCloseTo(-3, 2);
    expect(arc.center!.y - bottom.end!.y).toBeCloseTo(3, 2);
    expect(bottom.end!.x).toBeCloseTo(arc.center!.x, 2);
  });

  it("смена радиуса сдвигает точки касания", () => {
    const { entities, constraints } = rectangle();
    const corner = findFilletCorner({ x: 20, y: 0 }, entities, 1)!;
    const result = filletLines(entities, constraints.filter((c) => c.id !== "lb"), corner.sides, 3, ids());
    if (!result.ok) throw new Error(result.error);
    const resized = result.edit.constraints.map((c) => (c.type === "radius" ? { ...c, value: 5 } : c));
    const out = solveSketch(result.edit.entities as SolverEntity[], resized);
    expect(out.residual).toBeLessThan(1e-2);
    expect(byId(out.entities, "arc").radius).toBeCloseTo(5, 2);
    expect(byId(out.entities, "b").end!.x).toBeCloseTo(byId(out.entities, "arc").center!.x, 2);
    expect(byId(out.entities, "b").start!.y).toBeCloseTo(0, 2);
    expect(byId(out.entities, "r").start!.x).toBeCloseTo(20, 2);
    expect(byId(out.entities, "arc").center!.x).toBeCloseTo(15, 2);
  });

  it("без ограничений на стороны смена радиуса их тоже не двигает", () => {
    const entities = [line("b", 0, 0, 20, 0), line("r", 20, 0, 20, 10)];
    const result = filletLines(entities, [], [{ lineId: "b", keep: { x: 5, y: 0 } }, { lineId: "r", keep: { x: 20, y: 5 } }], 2, ids());
    if (!result.ok) throw new Error(result.error);
    const resized = result.edit.constraints.map((c) => (c.type === "radius" ? { ...c, value: 4 } : c));
    const out = solveSketch(result.edit.entities as SolverEntity[], resized);
    expect(out.residual).toBeLessThan(1e-2);
    expect(byId(out.entities, "b").start).toEqual({ x: 0, y: 0 });
    expect(byId(out.entities, "b").end!.y).toBeCloseTo(0, 2);
    expect(byId(out.entities, "r").end).toEqual({ x: 20, y: 10 });
    expect(byId(out.entities, "r").start!.x).toBeCloseTo(20, 2);
    expect(byId(out.entities, "arc").center!.x).toBeCloseTo(16, 2);
  });

  it("слишком большой радиус — ошибка без правки", () => {
    const { entities, constraints } = rectangle();
    const corner = findFilletCorner({ x: 20, y: 0 }, entities, 1)!;
    const result = filletLines(entities, constraints, corner.sides, 11, ids());
    expect(result).toEqual({ ok: false, error: "Радиус слишком большой для этих отрезков" });
  });

  it("скругляет пересекающиеся отрезки со стороны кликов", () => {
    const entities = [line("h", -10, 0, 10, 0), line("v", 0, -10, 0, 10)];
    const result = filletLines(entities, [], [{ lineId: "h", keep: { x: 5, y: 0 } }, { lineId: "v", keep: { x: 0, y: 5 } }], 2, ids());
    if (!result.ok) throw new Error(result.error);
    const h = byId(result.edit.entities, "h") as SketchLine;
    const v = byId(result.edit.entities, "v") as SketchLine;
    expect(h.start.x).toBeCloseTo(2, 9);
    expect(h.end).toEqual({ x: 10, y: 0 });
    expect(v.start.y).toBeCloseTo(2, 9);
    expect(v.end).toEqual({ x: 0, y: 10 });
    const arc = byId(result.edit.entities, "arc") as SketchArc;
    expect(arc.center.x).toBeCloseTo(2, 9);
    expect(arc.center.y).toBeCloseTo(2, 9);
  });

  it("параллельные отрезки не скругляются", () => {
    const entities = [line("a", 0, 0, 10, 0), line("b", 0, 5, 10, 5)];
    const result = filletLines(entities, [], [{ lineId: "a", keep: { x: 5, y: 0 } }, { lineId: "b", keep: { x: 5, y: 5 } }], 1, ids());
    expect(result.ok).toBe(false);
  });
});

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

function expectTangentLineArc(
  trimmedLine: SketchLine,
  trimmedArc: SketchArc,
  filletArc: SketchArc,
  expectedRadius: number,
  expectedCenterDist: number,
) {
  expect(filletArc.radius).toBeCloseTo(expectedRadius, 9);
  expect(dist(filletArc.center, trimmedArc.center)).toBeCloseTo(expectedCenterDist, 9);
  const [fStart, fEnd] = arcEndpoints(filletArc);
  const lineEnds = [trimmedLine.start, trimmedLine.end];
  const arcEnds = arcEndpoints(trimmedArc);
  const pairA = Math.min(...lineEnds.map((p) => dist(p, fStart))) + Math.min(...arcEnds.map((p) => dist(p, fEnd)));
  const pairB = Math.min(...lineEnds.map((p) => dist(p, fEnd))) + Math.min(...arcEnds.map((p) => dist(p, fStart)));
  const touchLine = pairA <= pairB ? fStart : fEnd;
  const touchArc = pairA <= pairB ? fEnd : fStart;
  expect(Math.min(...lineEnds.map((p) => dist(p, touchLine)))).toBeLessThan(1e-7);
  expect(Math.min(...arcEnds.map((p) => dist(p, touchArc)))).toBeLessThan(1e-7);
  expect(dist(touchArc, trimmedArc.center)).toBeCloseTo(trimmedArc.radius, 9);
  const dx = trimmedLine.end.x - trimmedLine.start.x;
  const dy = trimmedLine.end.y - trimmedLine.start.y;
  const len = Math.hypot(dx, dy);
  const dot = ((filletArc.center.x - touchLine.x) * dx + (filletArc.center.y - touchLine.y) * dy) / len;
  expect(dot).toBeCloseTo(0, 7);
  expect(dist(filletArc.center, touchLine)).toBeCloseTo(expectedRadius, 9);
  expect(dist(filletArc.center, touchArc)).toBeCloseTo(expectedRadius, 9);
}

describe("скругление отрезка и дуги", () => {
  it("находит угол между отрезком и дугой", () => {
    const entities = [line("l", 10, 0, 20, 0), arc("a", 0, 0, 10, 0, Math.PI / 2)];
    const corner = findFilletCorner({ x: 10.1, y: 0.1 }, entities, 1);
    expect(corner?.at.x).toBeCloseTo(10, 9);
    expect(corner?.at.y).toBeCloseTo(0, 9);
    expect(corner?.sides.map((s) => s.lineId).sort()).toEqual(["a", "l"]);
  });

  it("внешнее касание для пары [line, arc]", () => {
    const entities = [line("l", 10, 0, 20, 0), arc("a", 0, 0, 10, 0, Math.PI / 2)];
    const corner = findFilletCorner({ x: 10, y: 0 }, entities, 1)!;
    const sides = corner.sides[0].lineId === "l" ? corner.sides : [corner.sides[1], corner.sides[0]] as [typeof corner.sides[0], typeof corner.sides[0]];
    const result = filletLines(entities, [], sides, 2, ids());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expectTangentLineArc(
      byId(result.edit.entities, "l") as SketchLine,
      byId(result.edit.entities, "a") as SketchArc,
      result.arc,
      2,
      12,
    );
    expect(result.arc.center.x).toBeCloseTo(Math.sqrt(140), 9);
    expect(result.arc.center.y).toBeCloseTo(2, 9);
  });

  it("внешнее касание для обратного порядка [arc, line] совпадает", () => {
    const entities = [line("l", 10, 0, 20, 0), arc("a", 0, 0, 10, 0, Math.PI / 2)];
    const sideLine = { lineId: "l", keep: { x: 15, y: 0 } };
    const sideArc = { lineId: "a", keep: { x: 10 * Math.cos(Math.PI / 4), y: 10 * Math.sin(Math.PI / 4) } };
    const resLA = filletLines(entities, [], [sideLine, sideArc], 2, ids());
    const resAL = filletLines(entities, [], [sideArc, sideLine], 2, ids());
    expect(resLA.ok).toBe(true);
    expect(resAL.ok).toBe(true);
    if (!resLA.ok || !resAL.ok) return;
    expect(resAL.arc.center.x).toBeCloseTo(resLA.arc.center.x, 9);
    expect(resAL.arc.center.y).toBeCloseTo(resLA.arc.center.y, 9);
    expect(resAL.arc.radius).toBeCloseTo(resLA.arc.radius, 9);
    expect(resAL.arc.startAngle).toBeCloseTo(resLA.arc.startAngle, 9);
    expect(resAL.arc.endAngle).toBeCloseTo(resLA.arc.endAngle, 9);
  });

  it("внутреннее касание когда отрезок внутри дуги", () => {
    const entities = [line("l", 0, 0, 10, 0), arc("a", 0, 0, 10, 0, Math.PI / 2)];
    const sides: [{ lineId: string; keep: { x: number; y: number } }, { lineId: string; keep: { x: number; y: number } }] = [
      { lineId: "l", keep: { x: 5, y: 0 } },
      { lineId: "a", keep: { x: 10 * Math.cos(Math.PI / 4), y: 10 * Math.sin(Math.PI / 4) } },
    ];
    const result = filletLines(entities, [], sides, 2, ids());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expectTangentLineArc(
      byId(result.edit.entities, "l") as SketchLine,
      byId(result.edit.entities, "a") as SketchArc,
      result.arc,
      2,
      8,
    );
    expect(result.arc.center.x).toBeCloseTo(Math.sqrt(60), 9);
    expect(result.arc.center.y).toBeCloseTo(2, 9);
  });

  it("выбирает ветку по стороне кликов на пересечении отрезка и дуги", () => {
    const entities = [line("l", 0, 5, 15, 5), arc("a", 0, 0, 10, 0, Math.PI / 2)];
    const keepArc = { lineId: "a", keep: { x: 10 * Math.cos(Math.PI / 3), y: 10 * Math.sin(Math.PI / 3) } };
    const outside = filletLines(entities, [], [{ lineId: "l", keep: { x: 12, y: 5 } }, keepArc], 2, ids());
    const inside = filletLines(entities, [], [{ lineId: "l", keep: { x: 2, y: 5 } }, keepArc], 2, ids());
    expect(outside.ok).toBe(true);
    expect(inside.ok).toBe(true);
    if (!outside.ok || !inside.ok) return;
    expectTangentLineArc(byId(outside.edit.entities, "l") as SketchLine, byId(outside.edit.entities, "a") as SketchArc, outside.arc, 2, 12);
    expectTangentLineArc(byId(inside.edit.entities, "l") as SketchLine, byId(inside.edit.entities, "a") as SketchArc, inside.arc, 2, 8);
  });

  it("обновляет ограничения и снимает устаревшие для пары line + arc", () => {
    const entities = [line("l", 10, 0, 20, 0), arc("a", 0, 0, 10, 0, Math.PI / 2)];
    const constraints: SketchConstraint[] = [
      { id: "c_corner", type: "coincident", anchors: [{ entity_id: "l", sub_index: 0 }, { entity_id: "a", sub_index: 1 }], value: null },
      { id: "c_other", type: "coincident", anchors: [{ entity_id: "a", sub_index: 2 }, { entity_id: "l", sub_index: 1 }], value: null },
      { id: "len_l", type: "length", anchors: [{ entity_id: "l", sub_index: 0 }], value: 10 },
      { id: "h_l", type: "horizontal", anchors: [{ entity_id: "l", sub_index: 0 }], value: null },
    ];
    const corner = findFilletCorner({ x: 10, y: 0 }, entities, 1)!;
    const result = filletLines(entities, constraints, corner.sides, 2, ids());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const keptIds = result.edit.constraints.map((c) => c.id);
    expect(keptIds).not.toContain("c_corner");
    expect(keptIds).not.toContain("len_l");
    expect(keptIds).toEqual(expect.arrayContaining(["c_other", "h_l"]));
    const addedTypes = result.edit.constraints.filter((c) => c.id.startsWith("f")).map((c) => c.type).sort();
    expect(addedTypes).toEqual(["coincident", "coincident", "radius", "tangent", "tangent"]);
  });

  it("отклоняет слишком большой или неположительный радиус", () => {
    const entities = [line("l", 10, 0, 20, 0), arc("a", 0, 0, 10, 0, Math.PI / 2)];
    const corner = findFilletCorner({ x: 10, y: 0 }, entities, 1)!;
    expect(filletLines(entities, [], corner.sides, 0, ids()).ok).toBe(false);
    expect(filletLines(entities, [], corner.sides, -2, ids()).ok).toBe(false);
    expect(filletLines(entities, [], corner.sides, 50, ids()).ok).toBe(false);
  });

  it("отклоняет непересекающиеся отрезок и дугу", () => {
    const disjointSegment = [line("l", 15, 0, 25, 0), arc("a", 0, 0, 10, 0, Math.PI / 2)];
    const disjointLine = [line("l", 0, 15, 10, 15), arc("a", 0, 0, 10, 0, Math.PI / 2)];
    expect(filletLines(disjointSegment, [], [{ lineId: "l", keep: { x: 20, y: 0 } }, { lineId: "a", keep: { x: 7, y: 7 } }], 2, ids()).ok).toBe(false);
    expect(filletLines(disjointLine, [], [{ lineId: "l", keep: { x: 5, y: 15 } }, { lineId: "a", keep: { x: 7, y: 7 } }], 2, ids()).ok).toBe(false);
  });

  it("строит клиновое скругление для касательной прямой и дуги при подходящем радиусе", () => {
    const tangent = [line("l", 0, 10, 10, 10), arc("a", 0, 0, 10, 0, Math.PI / 2)];
    const result = filletLines(tangent, [], [{ lineId: "l", keep: { x: 5, y: 10 } }, { lineId: "a", keep: { x: 7, y: 7 } }], 2, ids());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expectTangentLineArc(byId(result.edit.entities, "l") as SketchLine, byId(result.edit.entities, "a") as SketchArc, result.arc, 2, 12);
    expect(filletLines(tangent, [], [{ lineId: "l", keep: { x: 5, y: 10 } }, { lineId: "a", keep: { x: 7, y: 7 } }], 10, ids()).ok).toBe(false);
  });

  it("suggestFilletRadius учитывает длину дуги", () => {
    const entities = [line("l", 10, 0, 30, 0), arc("a", 0, 0, 10, 0, Math.PI / 2)];
    const suggested = suggestFilletRadius(entities, [{ lineId: "l", keep: { x: 20, y: 0 } }, { lineId: "a", keep: { x: 7, y: 7 } }]);
    expect(suggested).toBeGreaterThan(0);
    expect(suggested).toBe(3);
  });
});

function expectTangentArcArc(
  trimmedA: SketchArc,
  trimmedB: SketchArc,
  filletArc: SketchArc,
  expectedRadius: number,
  expectedDistA: number,
  expectedDistB: number,
) {
  expect(filletArc.radius).toBeCloseTo(expectedRadius, 9);
  expect(dist(filletArc.center, trimmedA.center)).toBeCloseTo(expectedDistA, 9);
  expect(dist(filletArc.center, trimmedB.center)).toBeCloseTo(expectedDistB, 9);
  const [fStart, fEnd] = arcEndpoints(filletArc);
  const endsA = arcEndpoints(trimmedA);
  const endsB = arcEndpoints(trimmedB);
  const pairA = Math.min(...endsA.map((p) => dist(p, fStart))) + Math.min(...endsB.map((p) => dist(p, fEnd)));
  const pairB = Math.min(...endsA.map((p) => dist(p, fEnd))) + Math.min(...endsB.map((p) => dist(p, fStart)));
  const touchA = pairA <= pairB ? fStart : fEnd;
  const touchB = pairA <= pairB ? fEnd : fStart;
  expect(Math.min(...endsA.map((p) => dist(p, touchA)))).toBeLessThan(1e-7);
  expect(Math.min(...endsB.map((p) => dist(p, touchB)))).toBeLessThan(1e-7);
  expect(dist(touchA, trimmedA.center)).toBeCloseTo(trimmedA.radius, 9);
  expect(dist(touchB, trimmedB.center)).toBeCloseTo(trimmedB.radius, 9);
  expect(dist(filletArc.center, touchA)).toBeCloseTo(expectedRadius, 9);
  expect(dist(filletArc.center, touchB)).toBeCloseTo(expectedRadius, 9);
}

describe("скругление двух дуг", () => {
  it("находит угол между двумя дугами", () => {
    const entities = [arc("a", 0, 0, 10, 0, Math.PI / 2), arc("b", 20, 0, 10, Math.PI / 2, Math.PI)];
    const corner = findFilletCorner({ x: 10.1, y: 0.1 }, entities, 1);
    expect(corner?.at.x).toBeCloseTo(10, 9);
    expect(corner?.at.y).toBeCloseTo(0, 9);
    expect(corner?.sides.map((s) => s.lineId).sort()).toEqual(["a", "b"]);
  });

  it("внешнее касание для пары дуг", () => {
    const entities = [arc("a", 0, 0, 10, 0, Math.PI / 2), arc("b", 20, 0, 10, Math.PI / 2, Math.PI)];
    const corner = findFilletCorner({ x: 10, y: 0 }, entities, 1)!;
    const result = filletLines(entities, [], corner.sides, 2, ids());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expectTangentArcArc(
      byId(result.edit.entities, "a") as SketchArc,
      byId(result.edit.entities, "b") as SketchArc,
      result.arc,
      2,
      12,
      12,
    );
    expect(result.arc.center.x).toBeCloseTo(10, 9);
    expect(result.arc.center.y).toBeCloseTo(Math.sqrt(44), 9);
  });

  it("выбирает ветку по стороне кликов на пересечении дуг", () => {
    const entities = [arc("a", 0, 0, 10, 0, Math.PI), arc("b", 10, 0, 10, 0, Math.PI)];
    const outer = filletLines(
      entities,
      [],
      [
        { lineId: "a", keep: { x: 10 * Math.cos((2 * Math.PI) / 3), y: 10 * Math.sin((2 * Math.PI) / 3) } },
        { lineId: "b", keep: { x: 10 + 10 * Math.cos(Math.PI / 3), y: 10 * Math.sin(Math.PI / 3) } },
      ],
      2,
      ids(),
    );
    const inner = filletLines(
      entities,
      [],
      [
        { lineId: "a", keep: { x: 10 * Math.cos(Math.PI / 6), y: 10 * Math.sin(Math.PI / 6) } },
        { lineId: "b", keep: { x: 10 + 10 * Math.cos((5 * Math.PI) / 6), y: 10 * Math.sin((5 * Math.PI) / 6) } },
      ],
      2,
      ids(),
    );
    expect(outer.ok).toBe(true);
    expect(inner.ok).toBe(true);
    if (!outer.ok || !inner.ok) return;
    expectTangentArcArc(byId(outer.edit.entities, "a") as SketchArc, byId(outer.edit.entities, "b") as SketchArc, outer.arc, 2, 12, 12);
    expect(outer.arc.center.x).toBeCloseTo(5, 9);
    expect(outer.arc.center.y).toBeCloseTo(Math.sqrt(119), 9);
    expectTangentArcArc(byId(inner.edit.entities, "a") as SketchArc, byId(inner.edit.entities, "b") as SketchArc, inner.arc, 2, 8, 8);
    expect(inner.arc.center.x).toBeCloseTo(5, 9);
    expect(inner.arc.center.y).toBeCloseTo(Math.sqrt(39), 9);
  });

  it("обновляет ограничения и снимает устаревшие для пары arc + arc", () => {
    const entities = [arc("a", 0, 0, 10, 0, Math.PI / 2), arc("b", 20, 0, 10, Math.PI / 2, Math.PI)];
    const constraints: SketchConstraint[] = [
      { id: "c_corner", type: "coincident", anchors: [{ entity_id: "a", sub_index: 1 }, { entity_id: "b", sub_index: 2 }], value: null },
      { id: "c_other", type: "coincident", anchors: [{ entity_id: "a", sub_index: 2 }, { entity_id: "b", sub_index: 1 }], value: null },
    ];
    const corner = findFilletCorner({ x: 10, y: 0 }, entities, 1)!;
    const result = filletLines(entities, constraints, corner.sides, 2, ids());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const keptIds = result.edit.constraints.map((c) => c.id);
    expect(keptIds).not.toContain("c_corner");
    expect(keptIds).toContain("c_other");
    const addedTypes = result.edit.constraints.filter((c) => c.id.startsWith("f")).map((c) => c.type).sort();
    expect(addedTypes).toEqual(["coincident", "coincident", "radius", "tangent", "tangent"]);
  });

  it("отклоняет неположительный и слишком большой радиус", () => {
    const entities = [arc("a", 0, 0, 10, 0, Math.PI / 4), arc("b", 20, 0, 10, (3 * Math.PI) / 4, Math.PI)];
    const corner = findFilletCorner({ x: 10, y: 0 }, entities, 1)!;
    expect(filletLines(entities, [], corner.sides, 0, ids()).ok).toBe(false);
    expect(filletLines(entities, [], corner.sides, -2, ids()).ok).toBe(false);
    expect(filletLines(entities, [], corner.sides, 50, ids()).ok).toBe(false);
  });

  it("отклоняет непересекающиеся и концентричные дуги", () => {
    const disjoint = [arc("a", 0, 0, 10, 0, Math.PI / 2), arc("b", 30, 0, 10, Math.PI / 2, Math.PI)];
    const concentric = [arc("a", 0, 0, 10, 0, Math.PI / 2), arc("b", 0, 0, 15, 0, Math.PI / 2)];
    const sides = [
      { lineId: "a", keep: { x: 7, y: 7 } },
      { lineId: "b", keep: { x: 23, y: 7 } },
    ] as [{ lineId: string; keep: { x: number; y: number } }, { lineId: string; keep: { x: number; y: number } }];
    expect(filletLines(disjoint, [], sides, 2, ids()).ok).toBe(false);
    expect(filletLines(concentric, [], sides, 2, ids()).ok).toBe(false);
  });
});
