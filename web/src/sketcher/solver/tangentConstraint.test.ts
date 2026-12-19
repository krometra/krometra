import { describe, expect, it } from "vitest";
import { solveSketch, type SketchConstraint, type SketchEntity } from "./solveSketch";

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

const circle = (id: string, cx: number, cy: number, radius: number): SketchEntity => ({
  id,
  type: "circle",
  center: { x: cx, y: cy },
  radius,
});

const line = (id: string, x1: number, y1: number, x2: number, y2: number): SketchEntity => ({
  id,
  type: "line",
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
});

const c = (
  id: string,
  type: SketchConstraint["type"],
  anchors: { entity_id: string; sub_index: number }[],
  value: number | null = null,
): SketchConstraint => ({ id, type, anchors, value });

const pointAt = (entity: SketchEntity, subIndex: 1 | 2) => {
  const angle = subIndex === 1 ? entity.startAngle! : entity.endAngle!;
  return {
    x: entity.center!.x + entity.radius! * Math.cos(angle),
    y: entity.center!.y + entity.radius! * Math.sin(angle),
  };
};

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe("tangent constraint: arc + line", () => {
  it("сохраняет касательность дуги и прямой", () => {
    const out = solveSketch(
      [
        arc("a", 10, 12, 5, Math.PI, Math.PI * 1.5),
        line("l", 0, 0, 20, 0),
      ],
      [
        c("t1", "tangent", [
          { entity_id: "a", sub_index: 2 },
          { entity_id: "l", sub_index: 0 },
        ]),
        c("r1", "radius", [{ entity_id: "a", sub_index: 0 }], 5),
        c("f1", "fix", [{ entity_id: "l", sub_index: 0 }]),
        c("f2", "fix", [{ entity_id: "l", sub_index: 1 }]),
      ],
    );
    const solvedArc = out.entities[0];
    const touch = pointAt(solvedArc, 2);
    expect(Math.abs(solvedArc.center!.y)).toBeCloseTo(5, 2);
    expect(touch.x).toBeCloseTo(solvedArc.center!.x, 2);
    expect(out.residual).toBeLessThan(0.05);
  });
});

describe("tangent constraint: arc + arc", () => {
  it("внешнее касание при сдвиге базовой дуги", () => {
    const base = arc("base", 2, 0, 10, -Math.PI / 2, Math.PI / 2);
    const fillet = arc("fillet", 15, 0, 5, Math.PI / 2, Math.PI * 1.5);
    const out = solveSketch(
      [fillet, base],
      [
        c("co", "coincident", [
          { entity_id: "base", sub_index: 1 },
          { entity_id: "fillet", sub_index: 1 },
        ]),
        c("tan", "tangent", [
          { entity_id: "fillet", sub_index: 1 },
          { entity_id: "base", sub_index: 1 },
        ]),
        c("rf", "radius", [{ entity_id: "fillet", sub_index: 0 }], 5),
        c("rb", "radius", [{ entity_id: "base", sub_index: 0 }], 10),
        c("fb", "fix", [{ entity_id: "base", sub_index: 0 }]),
      ],
    );
    const [solvedFillet, solvedBase] = out.entities;
    const centerDist = dist(solvedFillet.center!, solvedBase.center!);
    const touch = pointAt(solvedFillet, 1);
    expect(centerDist).toBeCloseTo(15, 2);
    expect(dist(touch, solvedBase.center!)).toBeCloseTo(10, 2);
    expect(dist(touch, solvedFillet.center!)).toBeCloseTo(5, 2);
    expect(out.residual).toBeLessThan(0.05);
  });

  it("внешнее касание при смене радиуса базовой дуги", () => {
    const base = arc("base", 0, 0, 10, -Math.PI / 2, Math.PI / 2);
    const fillet = arc("fillet", 15, 0, 5, Math.PI / 2, Math.PI * 1.5);
    const out = solveSketch(
      [fillet, base],
      [
        c("co", "coincident", [
          { entity_id: "base", sub_index: 1 },
          { entity_id: "fillet", sub_index: 1 },
        ]),
        c("tan", "tangent", [
          { entity_id: "fillet", sub_index: 1 },
          { entity_id: "base", sub_index: 1 },
        ]),
        c("rf", "radius", [{ entity_id: "fillet", sub_index: 0 }], 5),
        c("rb", "radius", [{ entity_id: "base", sub_index: 0 }], 14),
        c("fb", "fix", [{ entity_id: "base", sub_index: 0 }]),
      ],
    );
    const [solvedFillet, solvedBase] = out.entities;
    const centerDist = dist(solvedFillet.center!, solvedBase.center!);
    const touch = pointAt(solvedFillet, 1);
    expect(centerDist).toBeCloseTo(19, 2);
    expect(dist(touch, solvedBase.center!)).toBeCloseTo(14, 2);
    expect(dist(touch, solvedFillet.center!)).toBeCloseTo(5, 2);
    expect(out.residual).toBeLessThan(0.05);
  });

  it("внешнее касание при смене радиуса ведомой дуги", () => {
    const base = arc("base", 0, 0, 10, -Math.PI / 2, Math.PI / 2);
    const fillet = arc("fillet", 15, 0, 5, Math.PI / 2, Math.PI * 1.5);
    const out = solveSketch(
      [fillet, base],
      [
        c("co", "coincident", [
          { entity_id: "base", sub_index: 1 },
          { entity_id: "fillet", sub_index: 1 },
        ]),
        c("tan", "tangent", [
          { entity_id: "fillet", sub_index: 1 },
          { entity_id: "base", sub_index: 1 },
        ]),
        c("rf", "radius", [{ entity_id: "fillet", sub_index: 0 }], 8),
        c("rb", "radius", [{ entity_id: "base", sub_index: 0 }], 10),
        c("fb", "fix", [{ entity_id: "base", sub_index: 0 }]),
      ],
    );
    const [solvedFillet, solvedBase] = out.entities;
    const centerDist = dist(solvedFillet.center!, solvedBase.center!);
    const touch = pointAt(solvedFillet, 1);
    expect(centerDist).toBeCloseTo(18, 2);
    expect(dist(touch, solvedBase.center!)).toBeCloseTo(10, 2);
    expect(dist(touch, solvedFillet.center!)).toBeCloseTo(8, 2);
    expect(out.residual).toBeLessThan(0.05);
  });

  it("внутреннее касание при сдвиге базовой дуги (ведомая внутри базовой)", () => {
    const base = arc("base", 1, 0, 20, -Math.PI / 2, Math.PI / 2);
    const inner = arc("inner", 14, 0, 6, -Math.PI / 2, Math.PI / 2);
    const out = solveSketch(
      [inner, base],
      [
        c("co", "coincident", [
          { entity_id: "base", sub_index: 1 },
          { entity_id: "inner", sub_index: 1 },
        ]),
        c("tan", "tangent", [
          { entity_id: "inner", sub_index: 1 },
          { entity_id: "base", sub_index: 1 },
        ]),
        c("ri", "radius", [{ entity_id: "inner", sub_index: 0 }], 6),
        c("rb", "radius", [{ entity_id: "base", sub_index: 0 }], 20),
        c("fb", "fix", [{ entity_id: "base", sub_index: 0 }]),
      ],
    );
    const [solvedInner, solvedBase] = out.entities;
    const centerDist = dist(solvedInner.center!, solvedBase.center!);
    const touch = pointAt(solvedInner, 1);
    expect(centerDist).toBeCloseTo(14, 2);
    expect(dist(touch, solvedBase.center!)).toBeCloseTo(20, 2);
    expect(dist(touch, solvedInner.center!)).toBeCloseTo(6, 2);
    expect(out.residual).toBeLessThan(0.05);
  });

  it("внутреннее касание при смене радиуса базовой дуги", () => {
    const base = arc("base", 0, 0, 20, -Math.PI / 2, Math.PI / 2);
    const inner = arc("inner", 14, 0, 6, -Math.PI / 2, Math.PI / 2);
    const out = solveSketch(
      [inner, base],
      [
        c("co", "coincident", [
          { entity_id: "base", sub_index: 1 },
          { entity_id: "inner", sub_index: 1 },
        ]),
        c("tan", "tangent", [
          { entity_id: "inner", sub_index: 1 },
          { entity_id: "base", sub_index: 1 },
        ]),
        c("ri", "radius", [{ entity_id: "inner", sub_index: 0 }], 6),
        c("rb", "radius", [{ entity_id: "base", sub_index: 0 }], 24),
        c("fb", "fix", [{ entity_id: "base", sub_index: 0 }]),
      ],
    );
    const [solvedInner, solvedBase] = out.entities;
    const centerDist = dist(solvedInner.center!, solvedBase.center!);
    const touch = pointAt(solvedInner, 1);
    expect(centerDist).toBeCloseTo(18, 2);
    expect(dist(touch, solvedBase.center!)).toBeCloseTo(24, 2);
    expect(dist(touch, solvedInner.center!)).toBeCloseTo(6, 2);
    expect(out.residual).toBeLessThan(0.05);
  });

  it("внутреннее касание когда ведомая дуга больше базовой", () => {
    const base = arc("base", 0, 0, 6, -Math.PI / 2, Math.PI / 2);
    const outer = arc("outer", -12, 0, 20, -Math.PI / 2, Math.PI / 2);
    const out = solveSketch(
      [outer, base],
      [
        c("tan", "tangent", [
          { entity_id: "outer", sub_index: 1 },
          { entity_id: "base", sub_index: 1 },
        ]),
        c("ro", "radius", [{ entity_id: "outer", sub_index: 0 }], 20),
        c("rb", "radius", [{ entity_id: "base", sub_index: 0 }], 6),
        c("fb", "fix", [{ entity_id: "base", sub_index: 0 }]),
      ],
    );
    const [solvedOuter, solvedBase] = out.entities;
    const centerDist = dist(solvedOuter.center!, solvedBase.center!);
    const touch = pointAt(solvedOuter, 1);
    expect(centerDist).toBeCloseTo(14, 2);
    expect(dist(touch, solvedBase.center!)).toBeCloseTo(6, 2);
    expect(dist(touch, solvedOuter.center!)).toBeCloseTo(20, 2);
    expect(out.residual).toBeLessThan(0.05);
  });

  it("поддерживает касательность двух окружностей", () => {
    const out = solveSketch(
      [circle("c1", 18, 0, 5), circle("c2", 0, 0, 10)],
      [
        c("tan", "tangent", [
          { entity_id: "c1", sub_index: 0 },
          { entity_id: "c2", sub_index: 0 },
        ]),
        c("r1", "radius", [{ entity_id: "c1", sub_index: 0 }], 5),
        c("r2", "radius", [{ entity_id: "c2", sub_index: 0 }], 10),
        c("f2", "fix", [{ entity_id: "c2", sub_index: 0 }]),
      ],
    );
    const [c1, c2] = out.entities;
    expect(dist(c1.center!, c2.center!)).toBeCloseTo(15, 2);
    expect(out.residual).toBeLessThan(0.05);
  });

  it("вырожденный случай: совпавшие центры и нулевой радиус не дают NaN", () => {
    const sameCenter = solveSketch(
      [
        arc("a1", 5, 5, 10, 0, Math.PI),
        arc("a2", 5, 5, 6, 0, Math.PI),
      ],
      [
        c("tan", "tangent", [
          { entity_id: "a1", sub_index: 1 },
          { entity_id: "a2", sub_index: 1 },
        ]),
      ],
    );
    expect(Number.isFinite(sameCenter.residual)).toBe(true);
    expect(Number.isFinite(sameCenter.entities[0].center!.x)).toBe(true);
    expect(sameCenter.residual).toBe(0);

    const zeroRadius = solveSketch(
      [
        arc("a1", 0, 0, 0, 0, Math.PI),
        arc("a2", 10, 0, 5, 0, Math.PI),
      ],
      [
        c("tan", "tangent", [
          { entity_id: "a1", sub_index: 1 },
          { entity_id: "a2", sub_index: 1 },
        ]),
      ],
    );
    expect(Number.isFinite(zeroRadius.residual)).toBe(true);
    expect(zeroRadius.residual).toBe(0);
  });
});
