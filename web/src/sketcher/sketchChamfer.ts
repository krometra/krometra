import type { SketchConstraint, SketchEntity, SketchLine } from "@/types/api";
import { cutLine, intersection, legOf, type FilletSide, type SketchEdit } from "./sketchFillet";
import { dropStaleConstraints } from "./staleConstraints";

export interface ChamferIds {
  lineId: string;
  constraintId: () => string;
}

export type ChamferResult = { ok: true; edit: SketchEdit; line: SketchLine } | { ok: false; error: string };

const SAME_POINT = 1e-6;
const along = (p: { x: number; y: number }, d: { x: number; y: number }, k: number) => ({ x: p.x + d.x * k, y: p.y + d.y * k });
const ref = (entity_id: string, sub_index: number) => ({ entity_id, sub_index });

export function chamferLines(
  entities: SketchEntity[],
  constraints: SketchConstraint[],
  sides: [FilletSide, FilletSide],
  distance: number,
  ids: ChamferIds,
  distance2?: number,
): ChamferResult {
  const d2 = distance2 ?? distance;
  const [lineA, lineB] = sides.map((s) => entities.find((e) => e.id === s.lineId));
  if (lineA?.type !== "line" || lineB?.type !== "line" || lineA.id === lineB.id) return { ok: false, error: "Нужны два разных отрезка" };
  if (!(distance > 0) || !(d2 > 0)) return { ok: false, error: "Отступ должен быть больше нуля" };
  const corner = intersection(lineA, lineB);
  if (!corner) return { ok: false, error: "Отрезки параллельны" };
  const legA = legOf(lineA, sides[0].keep, corner);
  const legB = legOf(lineB, sides[1].keep, corner);
  if (!legA || !legB) return { ok: false, error: "Отрезок нулевой длины" };
  if (distance >= legA.reach - SAME_POINT || d2 >= legB.reach - SAME_POINT) return { ok: false, error: "Отступ слишком большой для этих отрезков" };

  const touchA = along(corner, legA.dir, distance);
  const touchB = along(corner, legB.dir, d2);
  const chamfer: SketchLine = { id: ids.lineId, type: "line", start: touchA, end: touchB };
  const trimmed = new Map([[legA.line.id, cutLine(legA, touchA)], [legB.line.id, cutLine(legB, touchB)]]);
  const kept = dropStaleConstraints(
    constraints,
    [legA, legB].map((leg) => ({ entityId: leg.line.id, movedSubs: [leg.cutIndex], lengthChanged: true })),
    entities,
  );
  const sizeConstraint: SketchConstraint = distance === d2
    ? {
      id: ids.constraintId(),
      type: "chamfer",
      anchors: [ref(legA.line.id, legA.cutIndex), ref(legB.line.id, legB.cutIndex)],
      value: distance,
    }
    : {
      id: ids.constraintId(),
      type: "length",
      anchors: [ref(chamfer.id, 0)],
      value: Math.hypot(touchB.x - touchA.x, touchB.y - touchA.y),
    };
  return {
    ok: true,
    line: chamfer,
    edit: {
      entities: [...entities.map((e) => trimmed.get(e.id) ?? e), chamfer],
      constraints: [
        ...kept,
        { id: ids.constraintId(), type: "coincident", anchors: [ref(legA.line.id, legA.cutIndex), ref(chamfer.id, 0)], value: null },
        { id: ids.constraintId(), type: "coincident", anchors: [ref(legB.line.id, legB.cutIndex), ref(chamfer.id, 1)], value: null },
        sizeConstraint,
      ],
    },
  };
}
