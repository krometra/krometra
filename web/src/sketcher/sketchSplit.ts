import type { SketchArc, SketchCircle, SketchConstraint, SketchEntity, SketchLine, SketchPoint } from "@/types/api";
import { CURVE_TOL, curveLength, curvePoint, type Curve } from "@/lib/sketchCurves";
import { ccwSweep } from "./arcGeometry";
import { pickSketchEntity } from "./sketchPick";
import { dropStaleConstraints, movePointAnchors } from "./staleConstraints";
import type { SketchEdit } from "./sketchFillet";

export type SplittableEntity = SketchLine | SketchArc | SketchCircle;

export interface SplitTarget {
  entity: SplittableEntity;
  point: SketchPoint;
  t: number;
}

const TWO_PI = 2 * Math.PI;
const DEFAULT_TOLERANCE = 0.5;

const mod = (value: number, period: number) => ((value % period) + period) % period;

function isSplittable(entity: SketchEntity): entity is SplittableEntity {
  return entity.type === "line" || entity.type === "arc" || entity.type === "circle";
}

function angleOf(center: SketchPoint, point: SketchPoint): number {
  return Math.atan2(point.y - center.y, point.x - center.x);
}

function arcCurve(center: SketchPoint, radius: number, a0: number, sweep: number): Extract<Curve, { kind: "arc" }> {
  return { kind: "arc", c: center, r: radius, a0, sweep };
}

function makeConstraint(
  id: string,
  type: SketchConstraint["type"],
  anchors: SketchConstraint["anchors"],
): SketchConstraint {
  return { id, type, anchors, value: null };
}

function projectOntoLine(line: SketchLine, point: SketchPoint): { t: number; point: SketchPoint } | null {
  const dx = line.end.x - line.start.x;
  const dy = line.end.y - line.start.y;
  const len2 = dx * dx + dy * dy;
  if (len2 <= CURVE_TOL * CURVE_TOL) return null;
  const raw = ((point.x - line.start.x) * dx + (point.y - line.start.y) * dy) / len2;
  const t = Math.min(Math.max(raw, 0), 1);
  return { t, point: curvePoint({ kind: "line", a: line.start, b: line.end }, t) };
}

function projectOntoArc(arc: SketchArc, point: SketchPoint): { t: number; point: SketchPoint } | null {
  if (arc.radius <= CURVE_TOL) return null;
  const sweep = ccwSweep(arc.startAngle, arc.endAngle) || TWO_PI;
  const turned = ccwSweep(arc.startAngle, angleOf(arc.center, point));
  const t = turned <= sweep
    ? turned / sweep
    : turned - sweep < TWO_PI - turned
      ? 1
      : 0;
  return { t, point: curvePoint(arcCurve(arc.center, arc.radius, arc.startAngle, sweep), t) };
}

function projectOntoCircle(circle: SketchCircle, point: SketchPoint): { t: number; point: SketchPoint } | null {
  if (circle.radius <= CURVE_TOL) return null;
  const angle = mod(angleOf(circle.center, point), TWO_PI);
  const t = angle / TWO_PI;
  return { t, point: curvePoint(arcCurve(circle.center, circle.radius, 0, TWO_PI), t) };
}

function projectOntoEntity(entity: SplittableEntity, point: SketchPoint): { t: number; point: SketchPoint } | null {
  if (entity.type === "line") return projectOntoLine(entity, point);
  if (entity.type === "arc") return projectOntoArc(entity, point);
  return projectOntoCircle(entity, point);
}

export function findSplitTarget(
  entities: SketchEntity[],
  point: SketchPoint,
  tolerance = DEFAULT_TOLERANCE,
): SplitTarget | null {
  const picked = pickSketchEntity(point, entities.filter(isSplittable), tolerance);
  if (!picked || !isSplittable(picked)) return null;
  const projected = projectOntoEntity(picked, point);
  if (!projected) return null;
  return { entity: picked, point: projected.point, t: projected.t };
}

function splitLine(
  line: SketchLine,
  t: number,
  entities: SketchEntity[],
  constraints: SketchConstraint[],
  nextId: () => string,
): SketchEdit | null {
  const curve: Curve = { kind: "line", a: line.start, b: line.end };
  const length = curveLength(curve);
  if (length <= CURVE_TOL) return null;
  const margin = CURVE_TOL / length;
  if (t <= margin || t >= 1 - margin) return null;

  const at = curvePoint(curve, t);
  const secondId = nextId();
  const first: SketchLine = { ...line, end: at };
  const second: SketchLine = { ...line, id: secondId, start: at };

  const moved = movePointAnchors(
    constraints,
    { entity_id: line.id, sub_index: 1 },
    { entity_id: secondId, sub_index: 1 },
  );
  const kept = dropStaleConstraints(
    moved,
    [{ entityId: line.id, movedSubs: [1], lengthChanged: true }],
    entities,
  );
  const links = [
    makeConstraint(nextId(), "coincident", [
      { entity_id: line.id, sub_index: 1 },
      { entity_id: secondId, sub_index: 0 },
    ]),
    makeConstraint(nextId(), "collinear", [
      { entity_id: line.id, sub_index: 0 },
      { entity_id: secondId, sub_index: 0 },
    ]),
  ];

  return {
    entities: [...entities.map((item) => (item.id === line.id ? first : item)), second],
    constraints: [...kept, ...links],
  };
}

function splitArc(
  arc: SketchArc,
  t: number,
  entities: SketchEntity[],
  constraints: SketchConstraint[],
  nextId: () => string,
): SketchEdit | null {
  if (arc.radius <= CURVE_TOL) return null;
  const sweep = ccwSweep(arc.startAngle, arc.endAngle) || TWO_PI;
  const length = curveLength(arcCurve(arc.center, arc.radius, arc.startAngle, sweep));
  if (length <= CURVE_TOL) return null;
  const margin = CURVE_TOL / length;
  if (t <= margin || t >= 1 - margin) return null;

  const splitAngle = arc.startAngle + sweep * t;
  const secondId = nextId();
  const first: SketchArc = { ...arc, endAngle: splitAngle };
  const second: SketchArc = { ...arc, id: secondId, startAngle: splitAngle, endAngle: arc.startAngle + sweep };

  const moved = movePointAnchors(
    constraints,
    { entity_id: arc.id, sub_index: 2 },
    { entity_id: secondId, sub_index: 2 },
  );
  const kept = dropStaleConstraints(
    moved,
    [{ entityId: arc.id, movedSubs: [2], lengthChanged: true }],
    entities,
  );
  const links = [
    makeConstraint(nextId(), "coincident", [
      { entity_id: arc.id, sub_index: 2 },
      { entity_id: secondId, sub_index: 1 },
    ]),
    makeConstraint(nextId(), "coincident", [
      { entity_id: arc.id, sub_index: 0 },
      { entity_id: secondId, sub_index: 0 },
    ]),
    makeConstraint(nextId(), "equal", [
      { entity_id: arc.id, sub_index: 0 },
      { entity_id: secondId, sub_index: 0 },
    ]),
  ];

  return {
    entities: [...entities.map((item) => (item.id === arc.id ? first : item)), second],
    constraints: [...kept, ...links],
  };
}

function splitCircle(
  circle: SketchCircle,
  t: number,
  entities: SketchEntity[],
  constraints: SketchConstraint[],
  nextId: () => string,
): SketchEdit | null {
  if (circle.radius <= CURVE_TOL) return null;
  const startAngle = mod(t, 1) * TWO_PI;
  const midAngle = startAngle + Math.PI;
  const secondId = nextId();
  const construction = circle.construction ? { construction: true } : {};
  const first: SketchArc = {
    id: circle.id,
    type: "arc",
    center: circle.center,
    radius: circle.radius,
    startAngle,
    endAngle: midAngle,
    ...construction,
  };
  const second: SketchArc = {
    id: secondId,
    type: "arc",
    center: circle.center,
    radius: circle.radius,
    startAngle: midAngle,
    endAngle: startAngle + TWO_PI,
    ...construction,
  };

  const kept = dropStaleConstraints(
    constraints,
    [{ entityId: circle.id, movedSubs: [1, 2], lengthChanged: true }],
    entities,
  );
  const links = [
    makeConstraint(nextId(), "coincident", [
      { entity_id: circle.id, sub_index: 1 },
      { entity_id: secondId, sub_index: 2 },
    ]),
    makeConstraint(nextId(), "coincident", [
      { entity_id: circle.id, sub_index: 2 },
      { entity_id: secondId, sub_index: 1 },
    ]),
    makeConstraint(nextId(), "coincident", [
      { entity_id: circle.id, sub_index: 0 },
      { entity_id: secondId, sub_index: 0 },
    ]),
    makeConstraint(nextId(), "equal", [
      { entity_id: circle.id, sub_index: 0 },
      { entity_id: secondId, sub_index: 0 },
    ]),
  ];

  return {
    entities: [...entities.map((item) => (item.id === circle.id ? first : item)), second],
    constraints: [...kept, ...links],
  };
}

export function applySplit(
  entities: SketchEntity[],
  constraints: SketchConstraint[],
  target: SplitTarget,
  nextId: () => string,
): SketchEdit | null {
  const existing = entities.find((item) => item.id === target.entity.id);
  if (!existing || !isSplittable(existing)) return null;
  if (existing.type === "line") return splitLine(existing, target.t, entities, constraints, nextId);
  if (existing.type === "arc") return splitArc(existing, target.t, entities, constraints, nextId);
  return splitCircle(existing, target.t, entities, constraints, nextId);
}
