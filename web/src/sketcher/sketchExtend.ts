import type { SketchConstraint, SketchEntity, SketchLine, SketchPoint } from "@/types/api";
import { CURVE_TOL, curveIntersections, curvePoint, type Curve } from "@/lib/sketchCurves";
import { pickSketchEntity } from "./sketchPick";
import { cutterCurves } from "./sketchTrim";
import { dropStaleConstraints } from "./staleConstraints";
import type { SketchEdit } from "./sketchFillet";

const RAY_SPAN = 1e6;

export type LineEnd = "start" | "end";

export interface ExtendTarget {
  entity: SketchLine;
  end: LineEnd;
  point: SketchPoint;
  boundaryId: string | null;
}

const isLine = (entity: SketchEntity): entity is SketchLine => entity.type === "line";
const distance = (a: SketchPoint, b: SketchPoint) => Math.hypot(a.x - b.x, a.y - b.y);

function extensionRay(line: SketchLine, end: LineEnd): Curve | null {
  const from = end === "end" ? line.end : line.start;
  const opposite = end === "end" ? line.start : line.end;
  const len = distance(opposite, from);
  if (len <= CURVE_TOL) return null;
  const ux = (from.x - opposite.x) / len;
  const uy = (from.y - opposite.y) / len;
  return {
    kind: "line",
    a: from,
    b: { x: from.x + ux * RAY_SPAN, y: from.y + uy * RAY_SPAN },
  };
}

export function findExtendTarget(world: SketchPoint, entities: SketchEntity[], threshold: number): ExtendTarget | null {
  const picked = pickSketchEntity(world, entities.filter(isLine), threshold);
  if (!picked || !isLine(picked)) return null;
  const end: LineEnd = distance(world, picked.end) <= distance(world, picked.start) ? "end" : "start";
  const ray = extensionRay(picked, end);
  if (!ray) return null;

  const minParam = CURVE_TOL / RAY_SPAN;
  let best: { ta: number; point: SketchPoint; boundaryId: string | null } | null = null;
  for (const other of entities) {
    if (other.id === picked.id) continue;
    const boundaryId = other.type === "rectangle" ? null : other.id;
    for (const target of cutterCurves(other)) {
      for (const hit of curveIntersections(ray, target)) {
        if (hit.ta <= minParam) continue;
        if (!best || hit.ta < best.ta) {
          best = { ta: hit.ta, point: curvePoint(ray, hit.ta), boundaryId };
        }
      }
    }
  }
  return best ? { entity: picked, end, point: best.point, boundaryId: best.boundaryId } : null;
}

export function applyExtend(
  target: ExtendTarget,
  entities: SketchEntity[],
  constraints: SketchConstraint[],
  constraintId: () => string,
): SketchEdit {
  const { entity, end, point, boundaryId } = target;
  const subIndex = end === "start" ? 0 : 1;
  const moved: SketchLine = end === "start" ? { ...entity, start: point } : { ...entity, end: point };
  const nextEntities = entities.map((item) => (item.id === entity.id ? moved : item));
  const nextConstraints = dropStaleConstraints(
    constraints,
    [{ entityId: entity.id, movedSubs: [subIndex], lengthChanged: true }],
    entities,
  );
  if (boundaryId) {
    nextConstraints.push({
      id: constraintId(),
      type: "point_on_curve",
      anchors: [
        { entity_id: entity.id, sub_index: subIndex },
        { entity_id: boundaryId, sub_index: 0 },
      ],
      value: null,
    });
  }
  return { entities: nextEntities, constraints: nextConstraints };
}
