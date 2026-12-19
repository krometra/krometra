export interface EdgeVisibilityOptions {
  bias?: number;
}

export const DEFAULT_MIN_DEPTH_BIAS = 0.05;
export const DEFAULT_DEPTH_BIAS_FACTOR = 0.005;

export function relativeDepthBias(
  distance: number,
  minBias = DEFAULT_MIN_DEPTH_BIAS,
  factor = DEFAULT_DEPTH_BIAS_FACTOR,
): number {
  const safeMinBias = Number.isFinite(minBias) && minBias >= 0 ? minBias : DEFAULT_MIN_DEPTH_BIAS;
  const safeFactor = Number.isFinite(factor) && factor >= 0 ? factor : DEFAULT_DEPTH_BIAS_FACTOR;
  if (!Number.isFinite(distance) || distance < 0) return safeMinBias;
  return Math.max(safeMinBias, distance * safeFactor);
}

export function isEdgeOccluded(
  edgeDistance: number,
  faceDistance: number | null,
  options?: EdgeVisibilityOptions,
): boolean {
  if (faceDistance === null) return false;
  if (!Number.isFinite(edgeDistance) || edgeDistance < 0) return false;
  if (!Number.isFinite(faceDistance) || faceDistance < 0) return false;
  const bias =
    options?.bias !== undefined && Number.isFinite(options.bias) && options.bias >= 0
      ? options.bias
      : relativeDepthBias(edgeDistance);
  return faceDistance < edgeDistance - bias;
}

export function filterVisibleEdgeHits<T extends { distance: number }>(
  edgeHits: readonly T[],
  nearestFaceDistance: number | null,
  options?: EdgeVisibilityOptions,
): T[] {
  return edgeHits.filter((hit) => {
    if (!Number.isFinite(hit.distance) || hit.distance < 0) return false;
    return !isEdgeOccluded(hit.distance, nearestFaceDistance, options);
  });
}

export function preferVisibleEdgeOverFace<T extends { distance: number }>(
  edgeHits: readonly T[],
  nearestFaceDistance: number | null,
  options?: EdgeVisibilityOptions,
): T | null {
  const visible = filterVisibleEdgeHits(edgeHits, nearestFaceDistance, options);
  if (visible.length === 0) return null;
  let nearest = visible[0];
  for (let i = 1; i < visible.length; i += 1) {
    if (visible[i].distance < nearest.distance) {
      nearest = visible[i];
    }
  }
  return nearest;
}
