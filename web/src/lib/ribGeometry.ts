export interface Point2D {
  x: number;
  y: number;
}

export type RibAlignment = "center" | "left" | "right";

export interface RibSpec {
  profile: readonly Point2D[];
  thickness: number;
  depth: number;
  alignment?: RibAlignment;
}

export interface RibOffsets {
  left: number;
  right: number;
}

export type RibValidationResult = { ok: true } | { ok: false; error: string };

export type RibQuad2D = [Point2D, Point2D, Point2D, Point2D];

const RIB_ALIGNMENTS: readonly RibAlignment[] = ["center", "left", "right"];
const MIN_SEGMENT_LENGTH = 1e-9;

function isPositiveFinite(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function isFinitePoint(point: Point2D): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}

function segmentLength(start: Point2D, end: Point2D): number {
  return Math.hypot(end.x - start.x, end.y - start.y);
}

export function resolveRibOffsets(thickness: number, alignment: RibAlignment = "center"): RibOffsets {
  if (alignment === "left") return { left: 0, right: thickness };
  if (alignment === "right") return { left: -thickness, right: 0 };
  const half = thickness / 2;
  return { left: -half, right: half };
}

export function validateRibSpec(spec: RibSpec): RibValidationResult {
  if (!isPositiveFinite(spec.thickness)) {
    return { ok: false, error: "Толщина ребра должна быть конечным числом больше нуля." };
  }
  if (!isPositiveFinite(spec.depth)) {
    return { ok: false, error: "Глубина ребра должна быть конечным числом больше нуля." };
  }
  if (spec.alignment !== undefined && !RIB_ALIGNMENTS.includes(spec.alignment)) {
    return { ok: false, error: "Неизвестное выравнивание ребра." };
  }
  if (spec.profile.length < 2) {
    return { ok: false, error: "Профиль ребра должен содержать минимум 2 точки." };
  }
  for (let i = 0; i < spec.profile.length; i += 1) {
    if (!isFinitePoint(spec.profile[i])) {
      return { ok: false, error: `Точка профиля №${i + 1} содержит некорректные координаты.` };
    }
  }
  for (let i = 0; i < spec.profile.length - 1; i += 1) {
    const length = segmentLength(spec.profile[i], spec.profile[i + 1]);
    if (!Number.isFinite(length) || length <= MIN_SEGMENT_LENGTH) {
      return { ok: false, error: `Сегмент профиля №${i + 1} имеет нулевую длину.` };
    }
  }
  return { ok: true };
}

export function buildRibStripQuads(
  profile: readonly Point2D[],
  thickness: number,
  alignment: RibAlignment = "center",
): RibQuad2D[] {
  if (!isPositiveFinite(thickness) || profile.length < 2) return [];
  const offsets = resolveRibOffsets(thickness, alignment);
  const quads: RibQuad2D[] = [];
  for (let i = 0; i < profile.length - 1; i += 1) {
    const start = profile[i];
    const end = profile[i + 1];
    if (!isFinitePoint(start) || !isFinitePoint(end)) continue;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    if (!Number.isFinite(length) || length <= MIN_SEGMENT_LENGTH) continue;
    const nx = -dy / length;
    const ny = dx / length;
    quads.push([
      { x: start.x + nx * offsets.left, y: start.y + ny * offsets.left },
      { x: end.x + nx * offsets.left, y: end.y + ny * offsets.left },
      { x: end.x + nx * offsets.right, y: end.y + ny * offsets.right },
      { x: start.x + nx * offsets.right, y: start.y + ny * offsets.right },
    ]);
  }
  return quads;
}

export function estimateRibVolumeMm3(
  profile: readonly Point2D[],
  thickness: number,
  depth: number,
): number {
  if (!isPositiveFinite(thickness) || !isPositiveFinite(depth) || profile.length < 2) return 0;
  let totalLength = 0;
  for (let i = 0; i < profile.length - 1; i += 1) {
    const start = profile[i];
    const end = profile[i + 1];
    if (!isFinitePoint(start) || !isFinitePoint(end)) return 0;
    const length = segmentLength(start, end);
    if (!Number.isFinite(length)) return 0;
    totalLength += length;
  }
  return totalLength * thickness * depth;
}
