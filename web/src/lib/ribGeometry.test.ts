import { describe, expect, it } from "vitest";
import {
  buildRibStripQuads,
  estimateRibVolumeMm3,
  resolveRibOffsets,
  validateRibSpec,
  type Point2D,
  type RibAlignment,
  type RibQuad2D,
  type RibSpec,
} from "./ribGeometry";

function signedArea(quad: RibQuad2D): number {
  let sum = 0;
  for (let i = 0; i < quad.length; i += 1) {
    const current = quad[i];
    const next = quad[(i + 1) % quad.length];
    sum += current.x * next.y - next.x * current.y;
  }
  return sum / 2;
}

function expectPoint(actual: Point2D, expected: Point2D) {
  expect(actual.x).toBeCloseTo(expected.x, 9);
  expect(actual.y).toBeCloseTo(expected.y, 9);
}

const segment: readonly Point2D[] = [{ x: 0, y: 0 }, { x: 10, y: 0 }];
const polyline: readonly Point2D[] = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 20 }];

describe("resolveRibOffsets", () => {
  it("вычисляет смещения по умолчанию по центру", () => {
    expect(resolveRibOffsets(4)).toEqual({ left: -2, right: 2 });
    expect(resolveRibOffsets(4, "center")).toEqual({ left: -2, right: 2 });
  });

  it("вычисляет смещения для left и right", () => {
    expect(resolveRibOffsets(4, "left")).toEqual({ left: 0, right: 4 });
    expect(resolveRibOffsets(4, "right")).toEqual({ left: -4, right: 0 });
  });
});

describe("validateRibSpec", () => {
  it("принимает корректную спецификацию с отрезком и ломаной", () => {
    expect(validateRibSpec({ profile: segment, thickness: 2, depth: 8 })).toEqual({ ok: true });
    expect(validateRibSpec({ profile: polyline, thickness: 3, depth: 12, alignment: "left" })).toEqual({ ok: true });
  });

  it.each<[string, RibSpec]>([
    ["пустой профиль", { profile: [], thickness: 2, depth: 5 }],
    ["одна точка в профиле", { profile: [{ x: 0, y: 0 }], thickness: 2, depth: 5 }],
    ["нулевой сегмент", { profile: [{ x: 1, y: 1 }, { x: 1, y: 1 }], thickness: 2, depth: 5 }],
    ["нулевой сегмент в ломаной", { profile: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 0 }], thickness: 2, depth: 5 }],
    ["нулевая толщина", { profile: segment, thickness: 0, depth: 5 }],
    ["отрицательная толщина", { profile: segment, thickness: -2, depth: 5 }],
    ["NaN толщина", { profile: segment, thickness: Number.NaN, depth: 5 }],
    ["бесконечная толщина", { profile: segment, thickness: Number.POSITIVE_INFINITY, depth: 5 }],
    ["нулевая глубина", { profile: segment, thickness: 2, depth: 0 }],
    ["отрицательная глубина", { profile: segment, thickness: 2, depth: -4 }],
    ["NaN глубина", { profile: segment, thickness: 2, depth: Number.NaN }],
    ["NaN в координате профиля", { profile: [{ x: 0, y: Number.NaN }, { x: 10, y: 0 }], thickness: 2, depth: 5 }],
    ["бесконечность в координате профиля", { profile: [{ x: 0, y: 0 }, { x: Number.POSITIVE_INFINITY, y: 0 }], thickness: 2, depth: 5 }],
    ["неизвестное выравнивание", { profile: segment, thickness: 2, depth: 5, alignment: "middle" as RibAlignment }],
  ])("отклоняет: %s", (_name, spec) => {
    const result = validateRibSpec(spec);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.length).toBeGreaterThan(0);
    }
  });
});

describe("buildRibStripQuads", () => {
  it("строит CCW-квад по центру горизонтального сегмента", () => {
    const [quad] = buildRibStripQuads(segment, 2);

    expectPoint(quad[0], { x: 0, y: -1 });
    expectPoint(quad[1], { x: 10, y: -1 });
    expectPoint(quad[2], { x: 10, y: 1 });
    expectPoint(quad[3], { x: 0, y: 1 });
    expect(signedArea(quad)).toBeCloseTo(20, 9);
  });

  it("учитывает выравнивание left и right", () => {
    const [leftQuad] = buildRibStripQuads(segment, 2, "left");
    expectPoint(leftQuad[0], { x: 0, y: 0 });
    expectPoint(leftQuad[1], { x: 10, y: 0 });
    expectPoint(leftQuad[2], { x: 10, y: 2 });
    expectPoint(leftQuad[3], { x: 0, y: 2 });
    expect(signedArea(leftQuad)).toBeCloseTo(20, 9);

    const [rightQuad] = buildRibStripQuads(segment, 2, "right");
    expectPoint(rightQuad[0], { x: 0, y: -2 });
    expectPoint(rightQuad[1], { x: 10, y: -2 });
    expectPoint(rightQuad[2], { x: 10, y: 0 });
    expectPoint(rightQuad[3], { x: 0, y: 0 });
    expect(signedArea(rightQuad)).toBeCloseTo(20, 9);
  });

  it("строит CCW-квады для наклонного сегмента и ломаной", () => {
    const diagonal: readonly Point2D[] = [{ x: 0, y: 0 }, { x: 3, y: 4 }];
    const [diagQuad] = buildRibStripQuads(diagonal, 2, "center");
    expect(signedArea(diagQuad)).toBeCloseTo(10, 9);
    expectPoint(diagQuad[0], { x: 0.8, y: -0.6 });
    expectPoint(diagQuad[3], { x: -0.8, y: 0.6 });

    const quads = buildRibStripQuads(polyline, 3, "center");
    expect(quads).toHaveLength(2);
    expect(signedArea(quads[0])).toBeCloseTo(30, 9);
    expect(signedArea(quads[1])).toBeCloseTo(60, 9);
  });

  it("пропускает вырожденные сегменты и возвращает пустой массив для некорректного ввода", () => {
    const withDuplicate: readonly Point2D[] = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 5, y: 0 }];
    expect(buildRibStripQuads(withDuplicate, 2)).toHaveLength(1);
    expect(buildRibStripQuads(segment, 0)).toEqual([]);
    expect(buildRibStripQuads(segment, Number.NaN)).toEqual([]);
    expect(buildRibStripQuads([{ x: 0, y: 0 }], 2)).toEqual([]);
  });
});

describe("estimateRibVolumeMm3", () => {
  it("оценивает объём одиночного отрезка и ломаной", () => {
    expect(estimateRibVolumeMm3(segment, 2, 5)).toBeCloseTo(100, 9);
    expect(estimateRibVolumeMm3(polyline, 3, 4)).toBeCloseTo(360, 9);
  });

  it("возвращает 0 для некорректных параметров", () => {
    expect(estimateRibVolumeMm3([], 2, 5)).toBe(0);
    expect(estimateRibVolumeMm3([{ x: 0, y: 0 }], 2, 5)).toBe(0);
    expect(estimateRibVolumeMm3(segment, 0, 5)).toBe(0);
    expect(estimateRibVolumeMm3(segment, 2, -1)).toBe(0);
    expect(estimateRibVolumeMm3(segment, Number.NaN, 5)).toBe(0);
    expect(estimateRibVolumeMm3([{ x: 0, y: 0 }, { x: Number.NaN, y: 0 }], 2, 5)).toBe(0);
  });
});
