import { describe, expect, it } from "vitest";
import type { SketchConstraint, SketchEntity, SketchLine } from "@/types/api";
import { applyExtend, findExtendTarget } from "./sketchExtend";

const line = (id: string, x1: number, y1: number, x2: number, y2: number): SketchLine => ({
  id,
  type: "line",
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
});

describe("sketchExtend", () => {
  it("продлевает отрезок с ближнего конца до ближайшего пересечения", () => {
    const seg = line("a", 0, 0, 5, 0);
    const wallNear = line("w1", 10, -5, 10, 5);
    const wallFar = line("w2", 20, -5, 20, 5);
    const target = findExtendTarget({ x: 4.5, y: 0.2 }, [seg, wallNear, wallFar], 1);
    expect(target).not.toBeNull();
    expect(target?.end).toBe("end");
    expect(target?.boundaryId).toBe("w1");
    expect(target?.point.x).toBeCloseTo(10, 6);
    expect(target?.point.y).toBeCloseTo(0, 6);

    const constraints: SketchConstraint[] = [
      { id: "len", type: "length", anchors: [{ entity_id: "a", sub_index: 0 }], value: 5 },
    ];
    let counter = 0;
    const result = applyExtend(target!, [seg, wallNear, wallFar], constraints, () => `c${++counter}`);
    const extended = result.entities.find((e) => e.id === "a") as SketchLine;
    expect(extended.end.x).toBeCloseTo(10, 6);
    expect(result.constraints.find((c) => c.id === "len")).toBeUndefined();
    expect(result.constraints).toContainEqual({
      id: "c1",
      type: "point_on_curve",
      anchors: [
        { entity_id: "a", sub_index: 1 },
        { entity_id: "w1", sub_index: 0 },
      ],
      value: null,
    });
  });

  it("продлевает начальный конец к окружности и возвращает null без цели", () => {
    const seg = line("a", 5, 0, 12, 0);
    const circle: SketchEntity = { id: "c", type: "circle", center: { x: 0, y: 0 }, radius: 2 };
    const target = findExtendTarget({ x: 5.2, y: 0 }, [seg, circle], 1);
    expect(target?.end).toBe("start");
    expect(target?.point.x).toBeCloseTo(2, 6);
    expect(target?.boundaryId).toBe("c");

    expect(findExtendTarget({ x: 11.8, y: 0 }, [seg, circle], 1)).toBeNull();
  });

  it("продлевает до стороны прямоугольника без ссылки на границу", () => {
    const seg = line("a", 0, 5, 4, 5);
    const rect: SketchEntity = { id: "r", type: "rectangle", corner1: { x: 10, y: 0 }, corner2: { x: 20, y: 10 } };
    const target = findExtendTarget({ x: 3.9, y: 5 }, [seg, rect], 1);
    expect(target?.point.x).toBeCloseTo(10, 6);
    expect(target?.boundaryId).toBeNull();
  });
});
