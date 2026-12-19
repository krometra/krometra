import { signedPointLineDistance, unitDirection, unitNormal } from "../dimensionMeasure";
import { LEARNING_RATE, anchorSegment, getEntity, getPoint, shiftPoints, type PointMap, type Segment } from "./pointMap";
import type { SketchConstraint, SketchEntity, SketchPoint } from "./types";

const HALF_STEP = LEARNING_RATE * 0.5;
const MIN_LENGTH = 1e-9;

interface TangentParts {
  center: SketchPoint;
  touch: SketchPoint;
  line: Segment;
  radius: number;
}

interface ArcTangentParts {
  center1: SketchPoint;
  center2: SketchPoint;
  touch: SketchPoint | null;
  r1: number;
  r2: number;
}

function isRound(entity: SketchEntity | undefined): entity is SketchEntity & { radius: number } {
  return (entity?.type === "arc" || entity?.type === "circle") && entity.radius !== undefined;
}

function tangentParts(constraint: SketchConstraint, entities: SketchEntity[], points: PointMap): TangentParts | null {
  const [touchRef, lineRef] = constraint.anchors;
  if (!touchRef || !lineRef) return null;
  const arc = getEntity(entities, touchRef.entity_id);
  if (arc?.type !== "arc" || arc.radius === undefined) return null;
  const center = getPoint(points, { entity_id: arc.id, sub_index: 0 });
  const touch = getPoint(points, touchRef);
  const line = anchorSegment(points, lineRef);
  return center && touch && line ? { center, touch, line, radius: arc.radius } : null;
}

function arcTangentParts(constraint: SketchConstraint, entities: SketchEntity[], points: PointMap): ArcTangentParts | null {
  const [firstRef, secondRef] = constraint.anchors;
  if (!firstRef || !secondRef || firstRef.entity_id === secondRef.entity_id) return null;
  const first = getEntity(entities, firstRef.entity_id);
  const second = getEntity(entities, secondRef.entity_id);
  if (!isRound(first) || !isRound(second)) return null;
  const center1 = getPoint(points, { entity_id: first.id, sub_index: 0 });
  const center2 = getPoint(points, { entity_id: second.id, sub_index: 0 });
  if (!center1 || !center2) return null;
  const touch = first.type === "arc" && firstRef.sub_index > 0 ? getPoint(points, firstRef) : null;
  return { center1, center2, touch, r1: first.radius, r2: second.radius };
}

function errors({ center, touch, line, radius }: TangentParts) {
  const u = unitDirection(line);
  const offset = signedPointLineDistance(center, line);
  if (!u || offset === null) return null;
  const side = offset < 0 ? -1 : 1;
  return {
    u,
    normal: side * radius - offset,
    along: (center.x - touch.x) * u.x + (center.y - touch.y) * u.y,
  };
}

function arcTangentErrors({ center1, center2, touch, r1, r2 }: ArcTangentParts) {
  if (r1 <= MIN_LENGTH || r2 <= MIN_LENGTH) return null;
  const dx = center1.x - center2.x;
  const dy = center1.y - center2.y;
  const dist = Math.hypot(dx, dy);
  if (dist < MIN_LENGTH) return null;
  const ux = dx / dist;
  const uy = dy / dist;
  const extDist = r1 + r2;
  const intDist = Math.abs(r1 - r2);
  const external = Math.abs(dist - extDist) <= Math.abs(dist - intDist);
  const targetDist = external ? extDist : intDist;
  const sign = external || r2 >= r1 ? 1 : -1;
  const tx = touch ? center2.x + ux * r2 * sign - touch.x : 0;
  const ty = touch ? center2.y + uy * r2 * sign - touch.y : 0;
  return {
    ux,
    uy,
    radial: targetDist - dist,
    tx,
    ty,
    touch: Math.hypot(tx, ty),
  };
}

function applyArcTangent(parts: ArcTangentParts): number {
  const e = arcTangentErrors(parts);
  if (!e) return 0;
  shiftPoints([parts.center1], e.ux * e.radial * HALF_STEP, e.uy * e.radial * HALF_STEP);
  if (parts.touch) shiftPoints([parts.touch], e.tx * HALF_STEP, e.ty * HALF_STEP);
  return Math.max(Math.abs(e.radial), e.touch);
}

export function applyTangent(constraint: SketchConstraint, entities: SketchEntity[], points: PointMap): number {
  const arcParts = arcTangentParts(constraint, entities, points);
  if (arcParts) return applyArcTangent(arcParts);
  const parts = tangentParts(constraint, entities, points);
  const n = parts ? unitNormal(parts.line) : null;
  const e = parts ? errors(parts) : null;
  if (!parts || !n || !e) return 0;
  shiftPoints([parts.center], n.x * e.normal * HALF_STEP, n.y * e.normal * HALF_STEP);
  shiftPoints([parts.touch], e.u.x * e.along * HALF_STEP, e.u.y * e.along * HALF_STEP);
  return Math.max(Math.abs(e.normal), Math.abs(e.along));
}

export function tangentResidual(constraint: SketchConstraint, entities: SketchEntity[], points: PointMap): number {
  if (constraint.type !== "tangent") return 0;
  const arcParts = arcTangentParts(constraint, entities, points);
  if (arcParts) {
    const e = arcTangentErrors(arcParts);
    return e ? Math.max(Math.abs(e.radial), e.touch) : 0;
  }
  const parts = tangentParts(constraint, entities, points);
  const e = parts ? errors(parts) : null;
  return e ? Math.max(Math.abs(e.normal), Math.abs(e.along)) : 0;
}
