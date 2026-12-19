import type { MeshEntry, SceneContext } from "./types";
import { findByMesh, visibleMeshes } from "./types";
import { visibleBodyHits } from "./clipRaycast";

export interface FaceHit {
  entry: MeshEntry;
  faceId: string | number;
  point: [number, number, number];
  distance: number;
}

export interface SurfaceHit {
  face: FaceHit | null;
  distance: number | null;
}

export function raycastSurface(context: SceneContext): SurfaceHit {
  const meshes = visibleMeshes(context.entries);
  if (meshes.length === 0) return { face: null, distance: null };
  context.raycaster().setFromCamera(context.pointer(), context.camera());
  const hits = visibleBodyHits(context, context.raycaster().intersectObjects(meshes, false));
  if (hits.length === 0) return { face: null, distance: null };
  const [first] = hits;
  if (first.faceIndex == null) return { face: null, distance: first.distance };
  const entry = findByMesh(context.entries, first.object);
  const faceId = entry?.faceTriangleMap[first.faceIndex];
  if (!entry || faceId === undefined) return { face: null, distance: first.distance };
  return {
    face: { entry, faceId, point: first.point.toArray(), distance: first.distance },
    distance: first.distance,
  };
}

export function raycastFace(context: SceneContext): FaceHit | null {
  return raycastSurface(context).face;
}
