import type { ConstraintRef, SketchConstraint, SketchEntity, SketchPoint } from "@/types/api";
import { solveSketch, type SketchEntity as SolverEntity } from "./solver/solveSketch";

const MIN_RADIUS = 1e-4;

function clonePoint(point: SketchPoint): SketchPoint {
  return { x: point.x, y: point.y };
}

function cloneEntity(entity: SketchEntity): SketchEntity {
  switch (entity.type) {
    case "line":
      return { ...entity, start: clonePoint(entity.start), end: clonePoint(entity.end) };
    case "circle":
      return { ...entity, center: clonePoint(entity.center) };
    case "arc":
      return { ...entity, center: clonePoint(entity.center) };
    case "rectangle":
      return { ...entity, corner1: clonePoint(entity.corner1), corner2: clonePoint(entity.corner2) };
    case "infline":
      return { ...entity, point: clonePoint(entity.point) };
  }
}

function cloneConstraint(constraint: SketchConstraint): SketchConstraint {
  return {
    ...constraint,
    anchors: constraint.anchors.map((a) => ({ ...a })),
  };
}

function refKey(ref: ConstraintRef): string {
  return `${ref.entity_id}:${ref.sub_index}`;
}

function canMoveSubIndex(entity: SketchEntity, subIndex: number): boolean {
  switch (entity.type) {
    case "line":
      return subIndex === 0 || subIndex === 1;
    case "circle":
      return subIndex === 0 || subIndex === 1;
    case "arc":
      return subIndex === 0 || subIndex === 1 || subIndex === 2;
    default:
      return false;
  }
}

export function moveEntityPoint(entity: SketchEntity, subIndex: number, target: SketchPoint): SketchEntity {
  const next = clonePoint(target);
  switch (entity.type) {
    case "line":
      if (subIndex === 0) return { ...entity, start: next, end: clonePoint(entity.end) };
      if (subIndex === 1) return { ...entity, start: clonePoint(entity.start), end: next };
      return cloneEntity(entity);
    case "circle":
      if (subIndex === 0) return { ...entity, center: next };
      if (subIndex === 1) {
        const radius = Math.max(Math.hypot(next.x - entity.center.x, next.y - entity.center.y), MIN_RADIUS);
        return { ...entity, center: clonePoint(entity.center), radius };
      }
      return cloneEntity(entity);
    case "arc":
      if (subIndex === 0) {
        return { ...entity, center: next, radius: Math.max(entity.radius, MIN_RADIUS) };
      }
      if (subIndex === 1) {
        const startAngle = Math.atan2(next.y - entity.center.y, next.x - entity.center.x);
        return {
          ...entity,
          center: clonePoint(entity.center),
          radius: Math.max(entity.radius, MIN_RADIUS),
          startAngle,
        };
      }
      if (subIndex === 2) {
        const endAngle = Math.atan2(next.y - entity.center.y, next.x - entity.center.x);
        return {
          ...entity,
          center: clonePoint(entity.center),
          radius: Math.max(entity.radius, MIN_RADIUS),
          endAngle,
        };
      }
      return cloneEntity(entity);
    default:
      return cloneEntity(entity);
  }
}

function collectCoincidentRefs(
  constraints: readonly SketchConstraint[],
  startRef: ConstraintRef,
): ConstraintRef[] {
  const visited = new Set<string>([refKey(startRef)]);
  const queue: ConstraintRef[] = [startRef];

  while (queue.length > 0) {
    const current = queue.shift()!;
    const currentKey = refKey(current);
    for (const constraint of constraints) {
      if (constraint.type !== "coincident" || constraint.anchors.length < 2) continue;
      if (!constraint.anchors.some((a) => refKey(a) === currentKey)) continue;
      for (const anchor of constraint.anchors) {
        const key = refKey(anchor);
        if (visited.has(key)) continue;
        visited.add(key);
        queue.push(anchor);
      }
    }
  }

  return Array.from(visited).map((key) => {
    const idx = key.lastIndexOf(":");
    return {
      entity_id: key.slice(0, idx),
      sub_index: Number(key.slice(idx + 1)),
    };
  });
}

export interface PointDragOptions {
  solve?: boolean;
}

export interface PointDragResult {
  entities: SketchEntity[];
  constraints: SketchConstraint[];
  moved: boolean;
}

export function applyPointDrag(
  entities: readonly SketchEntity[],
  constraints: readonly SketchConstraint[],
  entityId: string,
  subIndex: number,
  target: SketchPoint,
  options?: PointDragOptions,
): PointDragResult {
  const clonedConstraints = constraints.map(cloneConstraint);
  const sourceEntity = entities.find((e) => e.id === entityId);
  if (!sourceEntity || !canMoveSubIndex(sourceEntity, subIndex)) {
    return {
      entities: entities.map(cloneEntity),
      constraints: clonedConstraints,
      moved: false,
    };
  }

  const refs = collectCoincidentRefs(clonedConstraints, { entity_id: entityId, sub_index: subIndex });
  const refsByEntity = new Map<string, number[]>();
  for (const ref of refs) {
    const list = refsByEntity.get(ref.entity_id);
    if (list) list.push(ref.sub_index);
    else refsByEntity.set(ref.entity_id, [ref.sub_index]);
  }

  let nextEntities = entities.map((entity) => {
    const subIndices = refsByEntity.get(entity.id);
    if (!subIndices) return cloneEntity(entity);
    let updated = cloneEntity(entity);
    for (const index of subIndices) {
      updated = moveEntityPoint(updated, index, target);
    }
    return updated;
  });

  if (options?.solve !== false && clonedConstraints.length > 0) {
    const solved = solveSketch(nextEntities as SolverEntity[], clonedConstraints);
    nextEntities = solved.entities as SketchEntity[];
  }

  return {
    entities: nextEntities,
    constraints: clonedConstraints,
    moved: true,
  };
}
