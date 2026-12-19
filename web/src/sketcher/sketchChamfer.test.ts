import { describe, expect, it } from "vitest";
import type { SketchConstraint, SketchEntity, SketchLine } from "@/types/api";
import { chamferLines, type ChamferIds } from "./sketchChamfer";
import type { FilletSide } from "./sketchFillet";
import { solveSketch } from "./solver/solveSketch";
import type { SketchEntity as SolverEntity } from "./solver/types";

const line = (id: string, x1: number, y1: number, x2: number, y2: number): SketchLine => ({
  id,
  type: "line",
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
});

function rectangle(): { entities: SketchEntity[]; constraints: SketchConstraint[]; sides: [FilletSide, FilletSide] } {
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
  return { entities, constraints, sides: [{ lineId: "b", keep: { x: 5, y: 0 } }, { lineId: "r", keep: { x: 20, y: 5 } }] };
}

function ids(): ChamferIds {
  let n = 0;
  return { lineId: "chamfer", constraintId: () => `h${n++}` };
}

const byId = <T extends { id: string }>(list: T[], id: string) => list.find((e) => e.id === id)!;

describe("фаска угла эскиза", () => {
  it("укорачивает отрезки на одинаковый отступ и соединяет точки новым отрезком", () => {
    const { entities, constraints, sides } = rectangle();
    const result = chamferLines(entities, constraints, sides, 3, ids());
    if (!result.ok) throw new Error(result.error);
    expect(byId(result.edit.entities, "b")).toMatchObject({ start: { x: 0, y: 0 }, end: { x: 17, y: 0 } });
    expect(byId(result.edit.entities, "r")).toMatchObject({ start: { x: 20, y: 3 }, end: { x: 20, y: 10 } });
    expect(result.line).toMatchObject({ type: "line", start: { x: 17, y: 0 }, end: { x: 20, y: 3 } });
  });

  it("убирает ограничения старого угла и добавляет совпадения и размер фаски", () => {
    const { entities, constraints, sides } = rectangle();
    const result = chamferLines(entities, constraints, sides, 3, ids());
    if (!result.ok) throw new Error(result.error);
    const keptIds = result.edit.constraints.map((c) => c.id);
    expect(keptIds).not.toContain("c0");
    expect(keptIds).not.toContain("lb");
    expect(keptIds).toEqual(expect.arrayContaining(["c1", "c2", "c3", "hb", "vr"]));
    const added = result.edit.constraints.filter((c) => /^h\d/.test(c.id));
    expect(added.map((c) => c.type).sort()).toEqual(["chamfer", "coincident", "coincident"]);
    expect(added.find((c) => c.type === "chamfer")?.value).toBe(3);
  });

  it("решатель сохраняет отступ при сдвиге стороны", () => {
    const { entities, constraints, sides } = rectangle();
    const result = chamferLines(entities, constraints.filter((c) => c.id !== "lb"), sides, 3, ids());
    if (!result.ok) throw new Error(result.error);
    const moved = result.edit.entities.map((e) =>
      e.id === "r" && e.type === "line" ? { ...e, start: { x: 25, y: e.start.y }, end: { x: 25, y: e.end.y } } : e,
    );
    const out = solveSketch(moved as SolverEntity[], result.edit.constraints);
    expect(out.residual).toBeLessThan(1e-2);
    expect(byId(out.entities, "b").end!.x).toBeCloseTo(byId(out.entities, "r").start!.x - 3, 2);
    expect(byId(out.entities, "r").start!.y).toBeCloseTo(3, 2);
    expect(byId(out.entities, "chamfer").start).toEqual(byId(out.entities, "b").end);
  });

  it("смена размера передвигает обе точки фаски", () => {
    const { entities, constraints, sides } = rectangle();
    const result = chamferLines(entities, constraints.filter((c) => c.id !== "lb"), sides, 3, ids());
    if (!result.ok) throw new Error(result.error);
    const resized = result.edit.constraints.map((c) => (c.type === "chamfer" ? { ...c, value: 5 } : c));
    const out = solveSketch(result.edit.entities as SolverEntity[], resized);
    expect(out.residual).toBeLessThan(1e-2);
    expect(byId(out.entities, "b").end!.x).toBeCloseTo(15, 2);
    expect(byId(out.entities, "r").start!.y).toBeCloseTo(5, 2);
    expect(byId(out.entities, "chamfer").end!.y).toBeCloseTo(5, 2);
  });

  it("фаска строится между пересекающимися отрезками со стороны кликов", () => {
    const entities = [line("h", -10, 0, 10, 0), line("v", 0, -10, 0, 10)];
    const result = chamferLines(entities, [], [{ lineId: "h", keep: { x: 5, y: 0 } }, { lineId: "v", keep: { x: 0, y: 5 } }], 2, ids());
    if (!result.ok) throw new Error(result.error);
    expect(byId(result.edit.entities, "h")).toMatchObject({ start: { x: 2, y: 0 }, end: { x: 10, y: 0 } });
    expect(byId(result.edit.entities, "v")).toMatchObject({ start: { x: 0, y: 2 }, end: { x: 0, y: 10 } });
  });

  it("слишком большой отступ — ошибка без правки", () => {
    const { entities, constraints, sides } = rectangle();
    expect(chamferLines(entities, constraints, sides, 11, ids())).toEqual({ ok: false, error: "Отступ слишком большой для этих отрезков" });
  });

  it("параллельные отрезки не соединяются фаской", () => {
    const entities = [line("a", 0, 0, 10, 0), line("b", 0, 5, 10, 5)];
    const result = chamferLines(entities, [], [{ lineId: "a", keep: { x: 5, y: 0 } }, { lineId: "b", keep: { x: 5, y: 5 } }], 1, ids());
    expect(result).toEqual({ ok: false, error: "Отрезки параллельны" });
  });

  it("асимметричная фаска на прямом угле укорачивает стороны на разные отступы", () => {
    const { entities, constraints, sides } = rectangle();
    const result = chamferLines(entities, constraints, sides, 3, ids(), 4);
    if (!result.ok) throw new Error(result.error);
    expect(byId(result.edit.entities, "b")).toMatchObject({ start: { x: 0, y: 0 }, end: { x: 17, y: 0 } });
    expect(byId(result.edit.entities, "r")).toMatchObject({ start: { x: 20, y: 4 }, end: { x: 20, y: 10 } });
    expect(result.line).toMatchObject({ type: "line", start: { x: 17, y: 0 }, end: { x: 20, y: 4 } });
    const length = Math.hypot(result.line.end.x - result.line.start.x, result.line.end.y - result.line.start.y);
    expect(length).toBeCloseTo(5, 6);
    const keptIds = result.edit.constraints.map((c) => c.id);
    expect(keptIds).not.toContain("c0");
    expect(keptIds).not.toContain("lb");
    const added = result.edit.constraints.filter((c) => /^h\d/.test(c.id));
    expect(added.map((c) => c.type).sort()).toEqual(["coincident", "coincident", "length"]);
    const size = added.find((c) => c.type === "length");
    expect(size?.anchors).toEqual([{ entity_id: "chamfer", sub_index: 0 }]);
    expect(size?.value).toBeCloseTo(5, 6);
    const out = solveSketch(result.edit.entities as SolverEntity[], result.edit.constraints);
    expect(out.residual).toBeLessThan(1e-2);
  });

  it("асимметричная фаска проверяет каждый отступ против длины своего отрезка", () => {
    const { entities, constraints, sides } = rectangle();
    const valid = chamferLines(entities, constraints, sides, 12, ids(), 5);
    if (!valid.ok) throw new Error(valid.error);
    expect(byId(valid.edit.entities, "b")).toMatchObject({ start: { x: 0, y: 0 }, end: { x: 8, y: 0 } });
    expect(byId(valid.edit.entities, "r")).toMatchObject({ start: { x: 20, y: 5 }, end: { x: 20, y: 10 } });
    expect(chamferLines(entities, constraints, sides, 5, ids(), 11)).toEqual({
      ok: false,
      error: "Отступ слишком большой для этих отрезков",
    });
  });

  it("асимметричная фаска на остром угле 60° даёт точные координаты и длину", () => {
    const angle = Math.PI / 3;
    const entities = [line("a", 0, 0, 10, 0), line("b", 0, 0, 10 * Math.cos(angle), 10 * Math.sin(angle))];
    const sides: [FilletSide, FilletSide] = [
      { lineId: "a", keep: { x: 8, y: 0 } },
      { lineId: "b", keep: { x: 8 * Math.cos(angle), y: 8 * Math.sin(angle) } },
    ];
    const result = chamferLines(entities, [], sides, 2, ids(), 5);
    if (!result.ok) throw new Error(result.error);
    expect(result.line.start.x).toBeCloseTo(2, 6);
    expect(result.line.start.y).toBeCloseTo(0, 6);
    expect(result.line.end.x).toBeCloseTo(5 * Math.cos(angle), 6);
    expect(result.line.end.y).toBeCloseTo(5 * Math.sin(angle), 6);
    const length = Math.hypot(result.line.end.x - result.line.start.x, result.line.end.y - result.line.start.y);
    expect(length).toBeCloseTo(Math.sqrt(2 * 2 + 5 * 5 - 2 * 2 * 5 * Math.cos(angle)), 6);
  });

  it("асимметричная фаска на тупом угле 120° даёт точные координаты и длину", () => {
    const angle = (2 * Math.PI) / 3;
    const entities = [line("a", 0, 0, 10, 0), line("b", 0, 0, 10 * Math.cos(angle), 10 * Math.sin(angle))];
    const sides: [FilletSide, FilletSide] = [
      { lineId: "a", keep: { x: 8, y: 0 } },
      { lineId: "b", keep: { x: 8 * Math.cos(angle), y: 8 * Math.sin(angle) } },
    ];
    const result = chamferLines(entities, [], sides, 3, ids(), 6);
    if (!result.ok) throw new Error(result.error);
    expect(result.line.start.x).toBeCloseTo(3, 6);
    expect(result.line.start.y).toBeCloseTo(0, 6);
    expect(result.line.end.x).toBeCloseTo(6 * Math.cos(angle), 6);
    expect(result.line.end.y).toBeCloseTo(6 * Math.sin(angle), 6);
    const length = Math.hypot(result.line.end.x - result.line.start.x, result.line.end.y - result.line.start.y);
    expect(length).toBeCloseTo(Math.sqrt(3 * 3 + 6 * 6 - 2 * 3 * 6 * Math.cos(angle)), 6);
  });

  it("отклоняет невалидный второй отступ", () => {
    const { entities, constraints, sides } = rectangle();
    expect(chamferLines(entities, constraints, sides, 3, ids(), 0)).toEqual({
      ok: false,
      error: "Отступ должен быть больше нуля",
    });
    expect(chamferLines(entities, constraints, sides, 3, ids(), -2)).toEqual({
      ok: false,
      error: "Отступ должен быть больше нуля",
    });
    expect(chamferLines(entities, constraints, sides, 3, ids(), Number.NaN)).toEqual({
      ok: false,
      error: "Отступ должен быть больше нуля",
    });
  });

  it("явно равный distance2 сохраняет симметричное ограничение chamfer", () => {
    const { entities, constraints, sides } = rectangle();
    const result = chamferLines(entities, constraints, sides, 3, ids(), 3);
    if (!result.ok) throw new Error(result.error);
    const added = result.edit.constraints.filter((c) => /^h\d/.test(c.id));
    expect(added.map((c) => c.type).sort()).toEqual(["chamfer", "coincident", "coincident"]);
    expect(added.find((c) => c.type === "chamfer")?.value).toBe(3);
  });
});
