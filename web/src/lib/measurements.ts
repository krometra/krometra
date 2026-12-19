export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export interface BoundingBox3D {
  min: Point3D;
  max: Point3D;
  size: Point3D;
}

export interface MeshMeasurement {
  volumeMm3: number;
  surfaceAreaMm2: number;
  bbox: BoundingBox3D;
  centerOfMass: Point3D | null;
  triangleCount: number;
}

export const MATERIAL_DENSITIES_G_CM3 = {
  pla: 1.24,
  petg: 1.27,
  abs: 1.04,
  aluminum: 2.7,
  steel: 7.85,
  brass: 8.5,
  copper: 8.96,
} as const;

export type MaterialKey = keyof typeof MATERIAL_DENSITIES_G_CM3;

const ZERO_VOLUME_EPSILON = 1e-12;

export function distanceBetweenPoints(a: Point3D, b: Point3D): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

export function angleBetweenVectorsDeg(a: Point3D, b: Point3D): number | null {
  const lenA = Math.hypot(a.x, a.y, a.z);
  const lenB = Math.hypot(b.x, b.y, b.z);
  if (lenA === 0 || lenB === 0) return null;
  const dot = a.x * b.x + a.y * b.y + a.z * b.z;
  const cosTheta = Math.max(-1, Math.min(1, dot / (lenA * lenB)));
  return (Math.acos(cosTheta) * 180) / Math.PI;
}

export function computeMassGrams(volumeMm3: number, densityGPerCm3: number): number {
  return (volumeMm3 / 1000) * densityGPerCm3;
}

function emptyMeasurement(): MeshMeasurement {
  return {
    volumeMm3: 0,
    surfaceAreaMm2: 0,
    bbox: {
      min: { x: 0, y: 0, z: 0 },
      max: { x: 0, y: 0, z: 0 },
      size: { x: 0, y: 0, z: 0 },
    },
    centerOfMass: null,
    triangleCount: 0,
  };
}

export function measureMesh(
  positions: ArrayLike<number>,
  indices?: ArrayLike<number>,
): MeshMeasurement {
  const rawTriangleCount = indices
    ? Math.floor(indices.length / 3)
    : Math.floor(positions.length / 9);

  if (rawTriangleCount === 0 || positions.length < 9) {
    return emptyMeasurement();
  }

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  let surfaceAreaMm2 = 0;
  let signedVolume6 = 0;
  let weightedX = 0;
  let weightedY = 0;
  let weightedZ = 0;
  let triangleCount = 0;

  for (let t = 0; t < rawTriangleCount; t++) {
    const i0 = (indices ? indices[t * 3] : t * 3) * 3;
    const i1 = (indices ? indices[t * 3 + 1] : t * 3 + 1) * 3;
    const i2 = (indices ? indices[t * 3 + 2] : t * 3 + 2) * 3;

    if (
      i0 < 0 || i1 < 0 || i2 < 0 ||
      i0 + 2 >= positions.length ||
      i1 + 2 >= positions.length ||
      i2 + 2 >= positions.length
    ) {
      continue;
    }

    const x0 = positions[i0];
    const y0 = positions[i0 + 1];
    const z0 = positions[i0 + 2];

    const x1 = positions[i1];
    const y1 = positions[i1 + 1];
    const z1 = positions[i1 + 2];

    const x2 = positions[i2];
    const y2 = positions[i2 + 1];
    const z2 = positions[i2 + 2];

    if (x0 < minX) minX = x0;
    if (y0 < minY) minY = y0;
    if (z0 < minZ) minZ = z0;
    if (x0 > maxX) maxX = x0;
    if (y0 > maxY) maxY = y0;
    if (z0 > maxZ) maxZ = z0;

    if (x1 < minX) minX = x1;
    if (y1 < minY) minY = y1;
    if (z1 < minZ) minZ = z1;
    if (x1 > maxX) maxX = x1;
    if (y1 > maxY) maxY = y1;
    if (z1 > maxZ) maxZ = z1;

    if (x2 < minX) minX = x2;
    if (y2 < minY) minY = y2;
    if (z2 < minZ) minZ = z2;
    if (x2 > maxX) maxX = x2;
    if (y2 > maxY) maxY = y2;
    if (z2 > maxZ) maxZ = z2;

    const e1x = x1 - x0;
    const e1y = y1 - y0;
    const e1z = z1 - z0;
    const e2x = x2 - x0;
    const e2y = y2 - y0;
    const e2z = z2 - z0;

    const cx = e1y * e2z - e1z * e2y;
    const cy = e1z * e2x - e1x * e2z;
    const cz = e1x * e2y - e1y * e2x;
    surfaceAreaMm2 += 0.5 * Math.hypot(cx, cy, cz);

    const v6 =
      x0 * (y1 * z2 - z1 * y2) -
      y0 * (x1 * z2 - z1 * x2) +
      z0 * (x1 * y2 - y1 * x2);
    signedVolume6 += v6;
    weightedX += v6 * (x0 + x1 + x2);
    weightedY += v6 * (y0 + y1 + y2);
    weightedZ += v6 * (z0 + z1 + z2);
    triangleCount++;
  }

  if (triangleCount === 0) {
    return emptyMeasurement();
  }

  const volumeMm3 = Math.abs(signedVolume6) / 6;
  const centerOfMass =
    Math.abs(signedVolume6) < ZERO_VOLUME_EPSILON
      ? null
      : {
          x: weightedX / (4 * signedVolume6),
          y: weightedY / (4 * signedVolume6),
          z: weightedZ / (4 * signedVolume6),
        };

  return {
    volumeMm3,
    surfaceAreaMm2,
    bbox: {
      min: { x: minX, y: minY, z: minZ },
      max: { x: maxX, y: maxY, z: maxZ },
      size: { x: maxX - minX, y: maxY - minY, z: maxZ - minZ },
    },
    centerOfMass,
    triangleCount,
  };
}
