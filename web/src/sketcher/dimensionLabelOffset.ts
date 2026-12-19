import type { SketchPoint } from "@/types/api";

export type DimensionLabelOffset = {
  dx: number;
  dy: number;
};

export type DimensionLabelOffsetMap = Record<string, DimensionLabelOffset>;

export type DragLabelOffsetOptions = {
  snapStep?: number;
  maxDistance?: number;
};

export type UpdateLabelOffsetOptions = {
  epsilon?: number;
};

export type DimensionLabelBox = {
  id: string;
  center: SketchPoint;
  halfWidth: number;
  halfHeight: number;
};

const normalizeZero = (value: number): number => (value === 0 ? 0 : value);

export function resolveLabelPosition(
  anchor: SketchPoint,
  offset?: DimensionLabelOffset,
): SketchPoint {
  if (!offset) {
    return { x: anchor.x, y: anchor.y };
  }
  return {
    x: anchor.x + offset.dx,
    y: anchor.y + offset.dy,
  };
}

export function dragLabelOffset(
  anchor: SketchPoint,
  target: SketchPoint,
  options?: DragLabelOffsetOptions,
): DimensionLabelOffset {
  let dx = target.x - anchor.x;
  let dy = target.y - anchor.y;

  const snapStep = options?.snapStep;
  if (snapStep !== undefined && Number.isFinite(snapStep) && snapStep > 0) {
    dx = Math.round(dx / snapStep) * snapStep;
    dy = Math.round(dy / snapStep) * snapStep;
  }

  const maxDistance = options?.maxDistance;
  if (maxDistance !== undefined && Number.isFinite(maxDistance) && maxDistance >= 0) {
    const distance = Math.hypot(dx, dy);
    if (distance > maxDistance) {
      if (maxDistance === 0) {
        dx = 0;
        dy = 0;
      } else {
        const scale = maxDistance / distance;
        dx *= scale;
        dy *= scale;
      }
    }
  }

  return {
    dx: normalizeZero(dx),
    dy: normalizeZero(dy),
  };
}

export function updateLabelOffsetMap(
  map: DimensionLabelOffsetMap,
  constraintId: string,
  offset: DimensionLabelOffset,
  options?: UpdateLabelOffsetOptions,
): DimensionLabelOffsetMap {
  const epsilon = options?.epsilon ?? 0;
  const next: DimensionLabelOffsetMap = { ...map };

  if (Math.abs(offset.dx) <= epsilon && Math.abs(offset.dy) <= epsilon) {
    delete next[constraintId];
  } else {
    next[constraintId] = {
      dx: normalizeZero(offset.dx),
      dy: normalizeZero(offset.dy),
    };
  }

  return next;
}

export function pruneLabelOffsets(
  map: DimensionLabelOffsetMap,
  validIds: Iterable<string>,
): DimensionLabelOffsetMap {
  const valid = validIds instanceof Set ? validIds : new Set(validIds);
  const next: DimensionLabelOffsetMap = {};

  for (const [id, offset] of Object.entries(map)) {
    if (valid.has(id)) {
      next[id] = { dx: offset.dx, dy: offset.dy };
    }
  }

  return next;
}

export function hitTestDimensionLabel(
  point: SketchPoint,
  labels: readonly DimensionLabelBox[],
): string | null {
  for (let i = labels.length - 1; i >= 0; i--) {
    const label = labels[i];
    if (
      Math.abs(point.x - label.center.x) <= label.halfWidth &&
      Math.abs(point.y - label.center.y) <= label.halfHeight
    ) {
      return label.id;
    }
  }
  return null;
}
