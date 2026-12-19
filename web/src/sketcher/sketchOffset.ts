import type { SketchEntity, SketchPoint } from "@/types/api";

const MIN_SIZE = 1e-6;

function isValidPoint(point: SketchPoint): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}

function isValidSide(side: SketchPoint | number): boolean {
  return typeof side === "number" ? Number.isFinite(side) : isValidPoint(side);
}

function offsetRadius(center: SketchPoint, radius: number, distance: number, side: SketchPoint | number): number | null {
  if (!Number.isFinite(radius) || radius <= MIN_SIZE) return null;
  const outward = typeof side === "number"
    ? side >= 0
    : Math.hypot(side.x - center.x, side.y - center.y) >= radius;
  const nextRadius = outward ? radius + distance : radius - distance;
  return nextRadius > MIN_SIZE ? nextRadius : null;
}

function offsetLine(
  entity: Extract<SketchEntity, { type: "line" }>,
  distance: number,
  side: SketchPoint | number,
  nextId: () => string,
): SketchEntity | null {
  const dx = entity.end.x - entity.start.x;
  const dy = entity.end.y - entity.start.y;
  const len = Math.hypot(dx, dy);
  if (len <= MIN_SIZE) return null;
  const nx = -dy / len;
  const ny = dx / len;
  const sign = typeof side === "number"
    ? (side >= 0 ? 1 : -1)
    : (((side.x - entity.start.x) * nx + (side.y - entity.start.y) * ny) >= 0 ? 1 : -1);
  const ox = nx * distance * sign;
  const oy = ny * distance * sign;
  return {
    id: nextId(),
    type: "line",
    start: { x: entity.start.x + ox, y: entity.start.y + oy },
    end: { x: entity.end.x + ox, y: entity.end.y + oy },
    ...(entity.construction ? { construction: true } : {}),
  };
}

function offsetRectangle(
  entity: Extract<SketchEntity, { type: "rectangle" }>,
  distance: number,
  side: SketchPoint | number,
  nextId: () => string,
): SketchEntity | null {
  const minX = Math.min(entity.corner1.x, entity.corner2.x);
  const maxX = Math.max(entity.corner1.x, entity.corner2.x);
  const minY = Math.min(entity.corner1.y, entity.corner2.y);
  const maxY = Math.max(entity.corner1.y, entity.corner2.y);
  const outward = typeof side === "number"
    ? side >= 0
    : !(side.x > minX && side.x < maxX && side.y > minY && side.y < maxY);
  const delta = outward ? distance : -distance;
  const nextMinX = minX - delta;
  const nextMaxX = maxX + delta;
  const nextMinY = minY - delta;
  const nextMaxY = maxY + delta;
  if (nextMaxX - nextMinX <= MIN_SIZE || nextMaxY - nextMinY <= MIN_SIZE) return null;
  return {
    id: nextId(),
    type: "rectangle",
    corner1: { x: nextMinX, y: nextMinY },
    corner2: { x: nextMaxX, y: nextMaxY },
    ...(entity.construction ? { construction: true } : {}),
  };
}

export function offsetEntity(
  entity: SketchEntity,
  distance: number,
  side: SketchPoint | number,
  nextId: () => string,
): SketchEntity | null {
  if (!Number.isFinite(distance) || distance <= 0 || !isValidSide(side)) return null;
  switch (entity.type) {
    case "line":
      return offsetLine(entity, distance, side, nextId);
    case "circle": {
      const radius = offsetRadius(entity.center, entity.radius, distance, side);
      if (radius === null) return null;
      return {
        id: nextId(),
        type: "circle",
        center: { x: entity.center.x, y: entity.center.y },
        radius,
        ...(entity.construction ? { construction: true } : {}),
      };
    }
    case "arc": {
      const radius = offsetRadius(entity.center, entity.radius, distance, side);
      if (radius === null) return null;
      return {
        id: nextId(),
        type: "arc",
        center: { x: entity.center.x, y: entity.center.y },
        radius,
        startAngle: entity.startAngle,
        endAngle: entity.endAngle,
        ...(entity.construction ? { construction: true } : {}),
      };
    }
    case "rectangle":
      return offsetRectangle(entity, distance, side, nextId);
    default:
      return null;
  }
}

export function offsetEntities(
  entities: readonly SketchEntity[],
  distance: number,
  side: SketchPoint | number,
  nextId: () => string,
): SketchEntity[] {
  const result: SketchEntity[] = [];
  for (const entity of entities) {
    const offset = offsetEntity(entity, distance, side, nextId);
    if (offset) result.push(offset);
  }
  return result;
}
