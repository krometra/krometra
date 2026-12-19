import type { SketchArc, SketchConstraint, SketchEntity, SketchLine, SketchPoint } from "@/types/api";
import { arcEndpoints, ccwSweep, isAngleOnArc } from "./arcGeometry";
import { isConstruction } from "./geometry";
import { dropStaleConstraints } from "./staleConstraints";

export interface FilletSide {
  lineId: string;
  keep: SketchPoint;
}

export interface FilletCorner {
  at: SketchPoint;
  sides: [FilletSide, FilletSide];
}

export interface FilletIds {
  arcId: string;
  constraintId: () => string;
}

export interface SketchEdit {
  entities: SketchEntity[];
  constraints: SketchConstraint[];
}

export type FilletResult = { ok: true; edit: SketchEdit; arc: SketchArc } | { ok: false; error: string };

const SAME_POINT = 1e-6;
const SUGGESTED_SHARE = 0.2;
const MIN_TURN = 1e-3;

const sub = (a: SketchPoint, b: SketchPoint) => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: SketchPoint, b: SketchPoint) => a.x * b.x + a.y * b.y;
const along = (p: SketchPoint, d: SketchPoint, k: number) => ({ x: p.x + d.x * k, y: p.y + d.y * k });
const distance = (a: SketchPoint, b: SketchPoint) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (l: SketchLine) => ({ x: (l.start.x + l.end.x) / 2, y: (l.start.y + l.end.y) / 2 });

function unit(v: SketchPoint): SketchPoint | null {
  const length = Math.hypot(v.x, v.y);
  return length < 1e-12 ? null : { x: v.x / length, y: v.y / length };
}

function filletableEntities(entities: SketchEntity[]): (SketchLine | SketchArc)[] {
  return entities.filter((e): e is SketchLine | SketchArc => (e.type === "line" || e.type === "arc") && !isConstruction(e));
}

function entityEnds(entity: SketchLine | SketchArc): [SketchPoint, SketchPoint] {
  return entity.type === "line" ? [entity.start, entity.end] : arcEndpoints(entity);
}

function arcPoint(center: SketchPoint, radius: number, angle: number): SketchPoint {
  return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) };
}

function arcMidpoint(arc: SketchArc): SketchPoint {
  return arcPoint(arc.center, arc.radius, arc.startAngle + ccwSweep(arc.startAngle, arc.endAngle) / 2);
}

function entityKeep(entity: SketchLine | SketchArc): SketchPoint {
  return entity.type === "line" ? midpoint(entity) : arcMidpoint(entity);
}

export function findFilletCorner(world: SketchPoint, entities: SketchEntity[], threshold: number): FilletCorner | null {
  const candidates = filletableEntities(entities);
  let best: { corner: FilletCorner; gap: number } | null = null;
  for (const entity of candidates) {
    for (const at of entityEnds(entity)) {
      const gap = distance(at, world);
      if (gap >= threshold || (best && gap >= best.gap)) continue;
      const meeting = candidates.filter((e) => {
        const [s, end] = entityEnds(e);
        return distance(s, at) < SAME_POINT || distance(end, at) < SAME_POINT;
      });
      if (meeting.length !== 2) continue;
      if (meeting[0].type === "arc" && meeting[1].type === "arc") continue;
      const sides = meeting.map((e) => ({ lineId: e.id, keep: entityKeep(e) })) as [FilletSide, FilletSide];
      best = { corner: { at: { ...at }, sides }, gap };
    }
  }
  return best?.corner ?? null;
}

export function suggestFilletRadius(entities: SketchEntity[], sides: FilletSide[]): number {
  const lengths = sides.flatMap((s) => {
    const entity = entities.find((e) => e.id === s.lineId);
    if (entity?.type === "line") return [distance(entity.start, entity.end)];
    if (entity?.type === "arc") return [entity.radius * ccwSweep(entity.startAngle, entity.endAngle)];
    return [];
  });
  const shortest = lengths.length > 0 ? Math.min(...lengths) : 1;
  return Number((shortest * SUGGESTED_SHARE).toPrecision(1));
}

export function intersection(a: SketchLine, b: SketchLine): SketchPoint | null {
  const d1 = sub(a.end, a.start);
  const d2 = sub(b.end, b.start);
  const cross = d1.x * d2.y - d1.y * d2.x;
  if (Math.abs(cross) < 1e-12 * Math.hypot(d1.x, d1.y) * Math.hypot(d2.x, d2.y)) return null;
  const s = ((b.start.x - a.start.x) * d2.y - (b.start.y - a.start.y) * d2.x) / cross;
  return along(a.start, d1, s);
}

export interface Leg {
  line: SketchLine;
  dir: SketchPoint;
  cutIndex: 0 | 1;
  reach: number;
}

export function legOf(line: SketchLine, keep: SketchPoint, corner: SketchPoint): Leg | null {
  const axis = unit(sub(line.end, line.start));
  if (!axis) return null;
  const side = dot(sub(keep, corner), axis);
  const dir = side < 0 ? { x: -axis.x, y: -axis.y } : axis;
  const reachStart = dot(sub(line.start, corner), dir);
  const reachEnd = dot(sub(line.end, corner), dir);
  return reachStart >= reachEnd
    ? { line, dir, cutIndex: 1, reach: reachStart }
    : { line, dir, cutIndex: 0, reach: reachEnd };
}

export function cutLine(leg: Leg, at: SketchPoint): SketchLine {
  return leg.cutIndex === 0 ? { ...leg.line, start: at } : { ...leg.line, end: at };
}

const ref = (entity_id: string, sub_index: number) => ({ entity_id, sub_index });

function makeConstraint(ids: FilletIds, type: SketchConstraint["type"], anchors: SketchConstraint["anchors"], value: number | null = null): SketchConstraint {
  return { id: ids.constraintId(), type, anchors, value };
}

function filletConstraints(legs: [Leg, Leg], arcSubs: [number, number], arc: SketchArc, radius: number, ids: FilletIds): SketchConstraint[] {
  return [
    ...legs.map((leg, i) => makeConstraint(ids, "coincident", [ref(leg.line.id, leg.cutIndex), ref(arc.id, arcSubs[i])])),
    ...legs.map((leg, i) => makeConstraint(ids, "tangent", [ref(arc.id, arcSubs[i]), ref(leg.line.id, 0)])),
    makeConstraint(ids, "radius", [ref(arc.id, 0)], radius),
  ];
}

function lineArcConstraints(
  leg: Leg,
  baseArc: SketchArc,
  baseCutSub: 1 | 2,
  filletArc: SketchArc,
  lineSub: 1 | 2,
  arcSub: 1 | 2,
  radius: number,
  ids: FilletIds,
): SketchConstraint[] {
  return [
    makeConstraint(ids, "coincident", [ref(leg.line.id, leg.cutIndex), ref(filletArc.id, lineSub)]),
    makeConstraint(ids, "coincident", [ref(baseArc.id, baseCutSub), ref(filletArc.id, arcSub)]),
    makeConstraint(ids, "tangent", [ref(filletArc.id, lineSub), ref(leg.line.id, 0)]),
    makeConstraint(ids, "tangent", [ref(filletArc.id, arcSub), ref(baseArc.id, baseCutSub)]),
    makeConstraint(ids, "radius", [ref(filletArc.id, 0)], radius),
  ];
}

function lineArcIntersections(line: SketchLine, arc: SketchArc): SketchPoint[] {
  const axis = unit(sub(line.end, line.start));
  if (!axis) return [];
  const normal = { x: -axis.y, y: axis.x };
  const centerDist = dot(sub(arc.center, line.start), normal);
  if (Math.abs(centerDist) > arc.radius + SAME_POINT) return [];
  const proj = dot(sub(arc.center, line.start), axis);
  const halfChord = Math.sqrt(Math.max(0, arc.radius * arc.radius - centerDist * centerDist));
  if (halfChord <= SAME_POINT) return [along(line.start, axis, proj)];
  return [along(line.start, axis, proj - halfChord), along(line.start, axis, proj + halfChord)];
}

function pickLineArcCorner(line: SketchLine, arc: SketchArc, keepLine: SketchPoint, keepArc: SketchPoint): SketchPoint | null {
  const all = lineArcIntersections(line, arc);
  if (all.length === 0) return null;
  const lineLen = distance(line.start, line.end);
  const axis = unit(sub(line.end, line.start))!;
  const angleTol = SAME_POINT / Math.max(arc.radius, 1);
  const onBoth = all.filter((p) => {
    const t = dot(sub(p, line.start), axis);
    const angle = Math.atan2(p.y - arc.center.y, p.x - arc.center.x);
    return t >= -SAME_POINT && t <= lineLen + SAME_POINT && isAngleOnArc(angle, arc.startAngle, arc.endAngle, angleTol);
  });
  const pool = onBoth.length > 0 ? onBoth : all;
  const target = { x: (keepLine.x + keepArc.x) / 2, y: (keepLine.y + keepArc.y) / 2 };
  return pool.reduce((best, p) => (distance(p, target) < distance(best, target) ? p : best));
}

interface LineArcCandidate {
  center: SketchPoint;
  touchLine: SketchPoint;
  touchArc: SketchPoint;
  touchArcAngle: number;
  baseCutSub: 1 | 2;
  newArc: SketchArc;
  score: number;
}

function trimArc(arc: SketchArc, touchAngle: number, cutSub: 1 | 2): SketchArc {
  if (cutSub === 1) {
    return { ...arc, startAngle: touchAngle, endAngle: touchAngle + ccwSweep(touchAngle, arc.endAngle) };
  }
  return { ...arc, endAngle: arc.startAngle + ccwSweep(arc.startAngle, touchAngle) };
}

function clampSweepPosition(angle: number, startAngle: number, sweep: number): number {
  const raw = ccwSweep(startAngle, angle);
  if (raw <= sweep) return raw;
  const distToEnd = raw - sweep;
  const distToStart = Math.PI * 2 - raw;
  return distToEnd <= distToStart ? sweep : 0;
}

function chooseArcCut(arc: SketchArc, touchAngle: number, keepAngle: number, cornerAngle: number): 1 | 2 | null {
  const sweep = ccwSweep(arc.startAngle, arc.endAngle);
  const angleTol = SAME_POINT / Math.max(arc.radius, 1);
  const t = ccwSweep(arc.startAngle, touchAngle);
  if (t <= angleTol || t >= sweep - angleTol) return null;
  const k = clampSweepPosition(keepAngle, arc.startAngle, sweep);
  const v = clampSweepPosition(cornerAngle, arc.startAngle, sweep);
  if (v > angleTol && v < sweep - angleTol) {
    if ((t - v) * (k - v) <= 0) return null;
  }
  return k >= t ? 1 : 2;
}

function lineArcCandidates(
  line: SketchLine,
  arc: SketchArc,
  leg: Leg,
  corner: SketchPoint,
  keepArc: SketchPoint,
  radius: number,
): LineArcCandidate[] {
  const axis = unit(sub(line.end, line.start));
  if (!axis) return [];
  const lineLen = distance(line.start, line.end);
  const normal = { x: -axis.y, y: axis.x };
  const centerOffset = dot(sub(arc.center, line.start), normal);
  const keepAngle = Math.atan2(keepArc.y - arc.center.y, keepArc.x - arc.center.x);
  const cornerAngle = Math.atan2(corner.y - arc.center.y, corner.x - arc.center.x);
  const candidates: LineArcCandidate[] = [];
  const targets: { dist: number; sign: 1 | -1 }[] = [{ dist: arc.radius + radius, sign: 1 }];
  if (Math.abs(arc.radius - radius) > SAME_POINT) {
    targets.push({ dist: Math.abs(arc.radius - radius), sign: arc.radius > radius ? 1 : -1 });
  }
  for (const side of [-1, 1] as const) {
    const h = side * radius - centerOffset;
    const base = along(arc.center, normal, h);
    for (const target of targets) {
      if (Math.abs(h) > target.dist + 1e-9) continue;
      const slide = Math.sqrt(Math.max(0, target.dist * target.dist - h * h));
      const centers = slide > 1e-9 ? [along(base, axis, slide), along(base, axis, -slide)] : [base];
      for (const center of centers) {
        const touchLine = along(center, normal, -side * radius);
        const lineT = dot(sub(touchLine, line.start), axis);
        if (lineT <= SAME_POINT || lineT >= lineLen - SAME_POINT) continue;
        const reach = dot(sub(touchLine, corner), leg.dir);
        if (reach <= SAME_POINT || reach >= leg.reach - SAME_POINT) continue;
        const radial = unit(sub(center, arc.center));
        if (!radial) continue;
        const touchArc = along(arc.center, radial, target.sign * arc.radius);
        if (distance(touchLine, touchArc) <= MIN_TURN * radius) continue;
        const touchArcAngle = Math.atan2(touchArc.y - arc.center.y, touchArc.x - arc.center.x);
        const baseCutSub = chooseArcCut(arc, touchArcAngle, keepAngle, cornerAngle);
        if (!baseCutSub) continue;
        const score = distance(touchLine, corner) + distance(touchArc, corner);
        candidates.push({
          center,
          touchLine,
          touchArc,
          touchArcAngle,
          baseCutSub,
          newArc: trimArc(arc, touchArcAngle, baseCutSub),
          score,
        });
      }
    }
  }
  return candidates;
}

function filletLineArc(
  entities: SketchEntity[],
  constraints: SketchConstraint[],
  line: SketchLine,
  keepLine: SketchPoint,
  arc: SketchArc,
  keepArc: SketchPoint,
  radius: number,
  ids: FilletIds,
): FilletResult {
  if (!(arc.radius > 0)) return { ok: false, error: "Дуга нулевого радиуса" };
  const legCheck = unit(sub(line.end, line.start));
  if (!legCheck) return { ok: false, error: "Отрезок нулевой длины" };
  const corner = pickLineArcCorner(line, arc, keepLine, keepArc);
  if (!corner) return { ok: false, error: "Отрезок и дуга не пересекаются" };
  const leg = legOf(line, keepLine, corner);
  if (!leg) return { ok: false, error: "Отрезок нулевой длины" };
  const candidates = lineArcCandidates(line, arc, leg, corner, keepArc, radius);
  if (candidates.length === 0) return { ok: false, error: "Радиус слишком большой для этого угла" };
  const chosen = candidates.reduce((best, c) => (c.score < best.score ? c : best));
  const angleLine = Math.atan2(chosen.touchLine.y - chosen.center.y, chosen.touchLine.x - chosen.center.x);
  const angleArc = Math.atan2(chosen.touchArc.y - chosen.center.y, chosen.touchArc.x - chosen.center.x);
  const fromLine = ccwSweep(angleLine, angleArc) < Math.PI;
  const startAngle = fromLine ? angleLine : angleArc;
  const filletArc: SketchArc = {
    id: ids.arcId,
    type: "arc",
    center: chosen.center,
    radius,
    startAngle,
    endAngle: startAngle + ccwSweep(startAngle, fromLine ? angleArc : angleLine),
  };
  const trimmed = new Map<string, SketchEntity>([
    [line.id, cutLine(leg, chosen.touchLine)],
    [arc.id, chosen.newArc],
  ]);
  const kept = dropStaleConstraints(
    constraints,
    [
      { entityId: line.id, movedSubs: [leg.cutIndex], lengthChanged: true },
      { entityId: arc.id, movedSubs: [chosen.baseCutSub], lengthChanged: true },
    ],
    entities,
  );
  return {
    ok: true,
    arc: filletArc,
    edit: {
      entities: [...entities.map((e) => trimmed.get(e.id) ?? e), filletArc],
      constraints: [
        ...kept,
        ...lineArcConstraints(leg, arc, chosen.baseCutSub, filletArc, fromLine ? 1 : 2, fromLine ? 2 : 1, radius, ids),
      ],
    },
  };
}

export function filletLines(
  entities: SketchEntity[],
  constraints: SketchConstraint[],
  sides: [FilletSide, FilletSide],
  radius: number,
  ids: FilletIds,
): FilletResult {
  const [entityA, entityB] = sides.map((s) => entities.find((e) => e.id === s.lineId));
  if (!entityA || !entityB || entityA.id === entityB.id) return { ok: false, error: "Нужны два разных отрезка или отрезок и дуга" };
  if (!(radius > 0)) return { ok: false, error: "Радиус должен быть больше нуля" };
  if (entityA.type === "line" && entityB.type === "arc") {
    return filletLineArc(entities, constraints, entityA, sides[0].keep, entityB, sides[1].keep, radius, ids);
  }
  if (entityA.type === "arc" && entityB.type === "line") {
    return filletLineArc(entities, constraints, entityB, sides[1].keep, entityA, sides[0].keep, radius, ids);
  }
  if (entityA.type !== "line" || entityB.type !== "line") return { ok: false, error: "Нужны два разных отрезка или отрезок и дуга" };
  const lineA = entityA;
  const lineB = entityB;
  const corner = intersection(lineA, lineB);
  if (!corner) return { ok: false, error: "Отрезки параллельны" };
  const legA = legOf(lineA, sides[0].keep, corner);
  const legB = legOf(lineB, sides[1].keep, corner);
  if (!legA || !legB) return { ok: false, error: "Отрезок нулевой длины" };

  const turn = Math.acos(Math.min(Math.max(dot(legA.dir, legB.dir), -1), 1));
  if (turn < MIN_TURN || Math.PI - turn < MIN_TURN) return { ok: false, error: "Отрезки лежат на одной прямой" };
  const setback = radius / Math.tan(turn / 2);
  if (setback >= Math.min(legA.reach, legB.reach) - SAME_POINT) return { ok: false, error: "Радиус слишком большой для этих отрезков" };

  const bisector = unit({ x: legA.dir.x + legB.dir.x, y: legA.dir.y + legB.dir.y })!;
  const center = along(corner, bisector, radius / Math.sin(turn / 2));
  const touchA = along(corner, legA.dir, setback);
  const touchB = along(corner, legB.dir, setback);
  const angleA = Math.atan2(touchA.y - center.y, touchA.x - center.x);
  const angleB = Math.atan2(touchB.y - center.y, touchB.x - center.x);
  const fromA = ccwSweep(angleA, angleB) < Math.PI;
  const startAngle = fromA ? angleA : angleB;
  const arc: SketchArc = {
    id: ids.arcId,
    type: "arc",
    center,
    radius,
    startAngle,
    endAngle: startAngle + ccwSweep(startAngle, fromA ? angleB : angleA),
  };

  const trimmed = new Map([[legA.line.id, cutLine(legA, touchA)], [legB.line.id, cutLine(legB, touchB)]]);
  const kept = dropStaleConstraints(
    constraints,
    [legA, legB].map((leg) => ({ entityId: leg.line.id, movedSubs: [leg.cutIndex], lengthChanged: true })),
    entities,
  );
  return {
    ok: true,
    arc,
    edit: {
      entities: [...entities.map((e) => trimmed.get(e.id) ?? e), arc],
      constraints: [...kept, ...filletConstraints([legA, legB], fromA ? [1, 2] : [2, 1], arc, radius, ids)],
    },
  };
}
