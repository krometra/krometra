import { lineIntersection, unitDirection } from "../dimensionMeasure";
import { LEARNING_RATE, anchorSegment, getPoint, shiftPoints, type PointMap, type Segment } from "./pointMap";
import type { SketchConstraint, SketchPoint } from "./types";

interface ChamferLeg {
  touch: SketchPoint;
  target: SketchPoint;
}

function leg(segment: Segment, touch: SketchPoint, corner: SketchPoint, distance: number): ChamferLeg | null {
  const dir = unitDirection({ start: corner, end: touch });
  return dir ? { touch, target: { x: corner.x + dir.x * distance, y: corner.y + dir.y * distance } } : null;
}

function legs(constraint: SketchConstraint, points: PointMap): [ChamferLeg, ChamferLeg] | null {
  const [refA, refB] = constraint.anchors;
  if (!refA || !refB || constraint.value === null) return null;
  const segmentA = anchorSegment(points, refA);
  const segmentB = anchorSegment(points, refB);
  const touchA = getPoint(points, refA);
  const touchB = getPoint(points, refB);
  const corner = segmentA && segmentB ? lineIntersection(segmentA, segmentB) : null;
  if (!segmentA || !segmentB || !touchA || !touchB || !corner) return null;
  const a = leg(segmentA, touchA, corner, constraint.value);
  const b = leg(segmentB, touchB, corner, constraint.value);
  return a && b ? [a, b] : null;
}

const error = (leg: ChamferLeg) => Math.hypot(leg.target.x - leg.touch.x, leg.target.y - leg.touch.y);

export function applyChamfer(constraint: SketchConstraint, points: PointMap): number {
  const current = legs(constraint, points);
  if (!current) return 0;
  for (const leg of current) {
    shiftPoints([leg.touch], (leg.target.x - leg.touch.x) * LEARNING_RATE, (leg.target.y - leg.touch.y) * LEARNING_RATE);
  }
  return Math.max(...current.map(error));
}

export function chamferResidual(constraint: SketchConstraint, points: PointMap): number {
  if (constraint.type !== "chamfer") return 0;
  const current = legs(constraint, points);
  return current ? Math.max(...current.map(error)) : 0;
}
