export type DepthHitKind = "body" | "face" | "edge" | "plane";

export interface DepthHit {
  kind: DepthHitKind;
  id: string;
  distance: number;
  bodyId?: string;
  label?: string;
  point?: [number, number, number];
}

export interface DepthHitKey {
  kind: DepthHitKind;
  id: string;
  bodyId?: string;
}

export interface CollectDepthHitsOptions {
  dedupe?: boolean;
  maxDistance?: number;
  maxItems?: number;
}

export interface DepthMenuConfig {
  holdMs?: number;
  maxMovePx?: number;
}

export const DEFAULT_DEPTH_HOLD_MS = 400;
export const DEFAULT_DEPTH_MAX_MOVE_PX = 6;

const KIND_PRIORITY: Record<DepthHitKind, number> = {
  edge: 0,
  face: 1,
  body: 2,
  plane: 3,
};

function hitKey(hit: DepthHitKey): string {
  return `${hit.kind}\0${hit.bodyId ?? ""}\0${hit.id}`;
}

function compareHits(a: DepthHit, b: DepthHit): number {
  if (a.distance !== b.distance) return a.distance - b.distance;
  const kindDiff = KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind];
  if (kindDiff !== 0) return kindDiff;
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  const bodyA = a.bodyId ?? "";
  const bodyB = b.bodyId ?? "";
  if (bodyA < bodyB) return -1;
  if (bodyA > bodyB) return 1;
  return 0;
}

export function collectDepthHits(
  hits: readonly DepthHit[],
  options?: CollectDepthHitsOptions,
): DepthHit[] {
  const dedupe = options?.dedupe !== false;
  const maxDistance = options?.maxDistance;
  const maxItems = options?.maxItems;

  const sorted = hits
    .filter((hit) => {
      if (!Number.isFinite(hit.distance) || hit.distance < 0) return false;
      if (maxDistance !== undefined && hit.distance > maxDistance) return false;
      return true;
    })
    .sort(compareHits);

  let result: DepthHit[];
  if (dedupe) {
    const seen = new Set<string>();
    result = [];
    for (const hit of sorted) {
      const key = hitKey(hit);
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(hit);
    }
  } else {
    result = sorted;
  }

  if (maxItems !== undefined && maxItems > 0) {
    return result.slice(0, maxItems);
  }
  return result;
}

export function nextDepthHit(
  hits: readonly DepthHit[],
  current?: DepthHitKey,
): DepthHit | null {
  if (hits.length === 0) return null;
  if (!current) return hits[0];
  const currentKey = hitKey(current);
  const index = hits.findIndex((hit) => hitKey(hit) === currentKey);
  if (index === -1) return hits[0];
  return hits[(index + 1) % hits.length];
}

export function shouldOpenDepthMenu(
  durationMs: number,
  movedPx: number,
  config?: DepthMenuConfig,
): boolean {
  const holdMs = config?.holdMs ?? DEFAULT_DEPTH_HOLD_MS;
  const maxMovePx = config?.maxMovePx ?? DEFAULT_DEPTH_MAX_MOVE_PX;
  if (!Number.isFinite(durationMs) || !Number.isFinite(movedPx)) return false;
  return durationMs >= holdMs && movedPx >= 0 && movedPx <= maxMovePx;
}
