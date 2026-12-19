import { describe, expect, it } from "vitest";
import type { SketchArc, SketchCircle, SketchEntity, SketchInfiniteLine, SketchLine, SketchRectangle } from "@/types/api";
import { offsetEntities, offsetEntity } from "./sketchOffset";

function makeIdGen() {
  let i = 0;
  return () => `off-${++i}`;
}

describe("offsetEntity", () => {
  it("offsets a line to both sides by sign", () => {
    const line: SketchLine = { id: "l1", type: "line", start: { x: 0, y: 0 }, end: { x: 10, y: 0 } };
    const left = offsetEntity(line, 2, 1, makeIdGen());
    const right = offsetEntity(line, 2, -1, makeIdGen());

    expect(left).toEqual({ id: "off-1", type: "line", start: { x: 0, y: 2 }, end: { x: 10, y: 2 } });
    expect(right).toEqual({ id: "off-1", type: "line", start: { x: 0, y: -2 }, end: { x: 10, y: -2 } });
  });

  it("offsets a line toward a side point", () => {
    const line: SketchLine = { id: "l1", type: "line", start: { x: 0, y: 0 }, end: { x: 0, y: 10 } };
    const left = offsetEntity(line, 3, { x: -5, y: 5 }, makeIdGen());
    const right = offsetEntity(line, 3, { x: 5, y: 5 }, makeIdGen());

    expect(left).toMatchObject({ type: "line", start: { x: -3, y: 0 }, end: { x: -3, y: 10 } });
    expect(right).toMatchObject({ type: "line", start: { x: 3, y: 0 }, end: { x: 3, y: 10 } });
  });

  it("treats zero sign as left side for a line", () => {
    const line: SketchLine = { id: "l1", type: "line", start: { x: 0, y: 0 }, end: { x: 10, y: 0 } };
    const res = offsetEntity(line, 1.5, 0, makeIdGen());

    expect(res).toEqual({ id: "off-1", type: "line", start: { x: 0, y: 1.5 }, end: { x: 10, y: 1.5 } });
  });

  it("returns null for a zero-length line", () => {
    const line: SketchLine = { id: "l1", type: "line", start: { x: 2, y: 3 }, end: { x: 2, y: 3 } };
    expect(offsetEntity(line, 1, 1, makeIdGen())).toBeNull();
  });

  it("offsets a circle outward and inward by point and sign", () => {
    const circle: SketchCircle = { id: "c1", type: "circle", center: { x: 5, y: 5 }, radius: 10 };

    expect(offsetEntity(circle, 2, 1, makeIdGen())).toEqual({
      id: "off-1",
      type: "circle",
      center: { x: 5, y: 5 },
      radius: 12,
    });
    expect(offsetEntity(circle, 2, -1, makeIdGen())).toEqual({
      id: "off-1",
      type: "circle",
      center: { x: 5, y: 5 },
      radius: 8,
    });
    expect(offsetEntity(circle, 3, { x: 20, y: 5 }, makeIdGen())).toMatchObject({ radius: 13 });
    expect(offsetEntity(circle, 3, { x: 6, y: 5 }, makeIdGen())).toMatchObject({ radius: 7 });
  });

  it("returns null when a circle collapses inward", () => {
    const circle: SketchCircle = { id: "c1", type: "circle", center: { x: 0, y: 0 }, radius: 5 };
    expect(offsetEntity(circle, 5, -1, makeIdGen())).toBeNull();
    expect(offsetEntity(circle, 6, { x: 0, y: 0 }, makeIdGen())).toBeNull();
  });

  it("offsets an arc outward and inward while preserving angles", () => {
    const arc: SketchArc = {
      id: "a1",
      type: "arc",
      center: { x: 1, y: 2 },
      radius: 10,
      startAngle: 0.2,
      endAngle: Math.PI,
    };

    expect(offsetEntity(arc, 2, 1, makeIdGen())).toEqual({
      id: "off-1",
      type: "arc",
      center: { x: 1, y: 2 },
      radius: 12,
      startAngle: 0.2,
      endAngle: Math.PI,
    });
    expect(offsetEntity(arc, 4, { x: 1, y: 3 }, makeIdGen())).toEqual({
      id: "off-1",
      type: "arc",
      center: { x: 1, y: 2 },
      radius: 6,
      startAngle: 0.2,
      endAngle: Math.PI,
    });
    expect(offsetEntity(arc, 10, -1, makeIdGen())).toBeNull();
  });

  it("offsets a rectangle outward, inward, and collapses to null", () => {
    const rect: SketchRectangle = { id: "r1", type: "rectangle", corner1: { x: 0, y: 0 }, corner2: { x: 10, y: 6 } };

    expect(offsetEntity(rect, 1, 1, makeIdGen())).toEqual({
      id: "off-1",
      type: "rectangle",
      corner1: { x: -1, y: -1 },
      corner2: { x: 11, y: 7 },
    });
    expect(offsetEntity(rect, 1, -1, makeIdGen())).toEqual({
      id: "off-1",
      type: "rectangle",
      corner1: { x: 1, y: 1 },
      corner2: { x: 9, y: 5 },
    });
    expect(offsetEntity(rect, 2, { x: 5, y: 3 }, makeIdGen())).toEqual({
      id: "off-1",
      type: "rectangle",
      corner1: { x: 2, y: 2 },
      corner2: { x: 8, y: 4 },
    });
    expect(offsetEntity(rect, 2, { x: 20, y: 3 }, makeIdGen())).toEqual({
      id: "off-1",
      type: "rectangle",
      corner1: { x: -2, y: -2 },
      corner2: { x: 12, y: 8 },
    });
    expect(offsetEntity(rect, 3, -1, makeIdGen())).toBeNull();
    expect(offsetEntity(rect, 4, { x: 5, y: 3 }, makeIdGen())).toBeNull();
  });

  it("normalizes reversed rectangle corners", () => {
    const rect: SketchRectangle = { id: "r1", type: "rectangle", corner1: { x: 10, y: 6 }, corner2: { x: 0, y: 0 } };
    expect(offsetEntity(rect, 1, -1, makeIdGen())).toEqual({
      id: "off-1",
      type: "rectangle",
      corner1: { x: 1, y: 1 },
      corner2: { x: 9, y: 5 },
    });
  });

  it("returns null for non-positive or invalid distances and invalid side", () => {
    const circle: SketchCircle = { id: "c1", type: "circle", center: { x: 0, y: 0 }, radius: 10 };
    expect(offsetEntity(circle, 0, 1, makeIdGen())).toBeNull();
    expect(offsetEntity(circle, -2, 1, makeIdGen())).toBeNull();
    expect(offsetEntity(circle, Number.NaN, 1, makeIdGen())).toBeNull();
    expect(offsetEntity(circle, Number.POSITIVE_INFINITY, 1, makeIdGen())).toBeNull();
    expect(offsetEntity(circle, 1, Number.NaN, makeIdGen())).toBeNull();
    expect(offsetEntity(circle, 1, { x: Number.NaN, y: 0 }, makeIdGen())).toBeNull();
  });

  it("returns null for unsupported entity types", () => {
    const infline: SketchInfiniteLine = { id: "i1", type: "infline", point: { x: 0, y: 0 }, angle: 0 };
    expect(offsetEntity(infline, 1, 1, makeIdGen())).toBeNull();
  });

  it("preserves the construction flag when set", () => {
    const line: SketchLine = { id: "l1", type: "line", start: { x: 0, y: 0 }, end: { x: 5, y: 0 }, construction: true };
    const circle: SketchCircle = { id: "c1", type: "circle", center: { x: 0, y: 0 }, radius: 5, construction: true };
    const arc: SketchArc = {
      id: "a1",
      type: "arc",
      center: { x: 0, y: 0 },
      radius: 5,
      startAngle: 0,
      endAngle: 1,
      construction: true,
    };
    const rect: SketchRectangle = {
      id: "r1",
      type: "rectangle",
      corner1: { x: 0, y: 0 },
      corner2: { x: 5, y: 5 },
      construction: true,
    };

    expect(offsetEntity(line, 1, 1, makeIdGen())).toMatchObject({ construction: true });
    expect(offsetEntity(circle, 1, 1, makeIdGen())).toMatchObject({ construction: true });
    expect(offsetEntity(arc, 1, 1, makeIdGen())).toMatchObject({ construction: true });
    expect(offsetEntity(rect, 1, 1, makeIdGen())).toMatchObject({ construction: true });
  });
});

describe("offsetEntities", () => {
  it("offsets supported entities and drops nulls without wasting ids", () => {
    const entities: SketchEntity[] = [
      { id: "l1", type: "line", start: { x: 0, y: 0 }, end: { x: 10, y: 0 } },
      { id: "i1", type: "infline", point: { x: 0, y: 0 }, angle: 0 },
      { id: "c1", type: "circle", center: { x: 0, y: 0 }, radius: 2 },
      { id: "r1", type: "rectangle", corner1: { x: 0, y: 0 }, corner2: { x: 10, y: 10 } },
    ];

    const result = offsetEntities(entities, 2, -1, makeIdGen());

    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({ id: "off-1", type: "line", start: { x: 0, y: -2 }, end: { x: 10, y: -2 } });
    expect(result[1]).toEqual({ id: "off-2", type: "rectangle", corner1: { x: 2, y: 2 }, corner2: { x: 8, y: 8 } });
  });
});
