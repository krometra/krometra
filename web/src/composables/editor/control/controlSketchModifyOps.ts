import { defineOp, type ControlOp } from "@/lib/control/dispatcher";
import { param } from "@/lib/control/params";
import { fail } from "@/lib/control/protocol";
import { ccwSweep } from "@/sketcher/arcGeometry";
import { filletLines, type FilletSide, type SketchEdit } from "@/sketcher/sketchFillet";
import { chamferLines } from "@/sketcher/sketchChamfer";
import { applyTrim, findTrimTarget } from "@/sketcher/sketchTrim";
import { applyExtend, findExtendTarget } from "@/sketcher/sketchExtend";
import { applySplit, findSplitTarget } from "@/sketcher/sketchSplit";
import type { EditorControlContext } from "./controlContext";

const DEFAULT_TRIM_TOLERANCE = 1;

export function sketchModifyOps(context: EditorControlContext): ControlOp[] {
  const { sketch } = context;
  let counter = 0;
  const nextId = (prefix: string) => `${prefix}-${Date.now()}-${counter++}`;

  async function applied<T extends object>(edit: SketchEdit, extra: T) {
    sketch.applyCanvasEdit(edit.entities, edit.constraints);
    await sketch.solve();
    return { ...extra, residual: sketch.solveResidual.value, entities: sketch.entities.value };
  }

  function lineSide(lineId: string): FilletSide {
    const line = sketch.entities.value.find((e) => e.id === lineId);
    if (line?.type !== "line") throw fail("not_found", `В эскизе нет отрезка «${lineId}».`);
    return { lineId, keep: { x: (line.start.x + line.end.x) / 2, y: (line.start.y + line.end.y) / 2 } };
  }

  function filletSide(entityId: string): FilletSide {
    const entity = sketch.entities.value.find((e) => e.id === entityId);
    if (entity?.type === "line") {
      return { lineId: entityId, keep: { x: (entity.start.x + entity.end.x) / 2, y: (entity.start.y + entity.end.y) / 2 } };
    }
    if (entity?.type === "arc") {
      const midAngle = entity.startAngle + ccwSweep(entity.startAngle, entity.endAngle) / 2;
      return {
        lineId: entityId,
        keep: {
          x: entity.center.x + entity.radius * Math.cos(midAngle),
          y: entity.center.y + entity.radius * Math.sin(midAngle),
        },
      };
    }
    throw fail("not_found", `В эскизе нет отрезка или дуги «${entityId}».`);
  }

  return [
    defineOp({
      op: "sketch.fillet",
      description:
        "Скругляет угол между двумя отрезками или дугами (line+line, line+arc, arc+line, arc+arc) открытого эскиза дугой заданного радиуса (как инструмент «Скругление»): " +
        "кривые укорачиваются до точек касания, дуга связана с ними совпадением и касательностью, радиус — размером. Кривые с общей вершиной или пересекающиеся; у каждой остаётся сторона с её серединой. " +
        "Один шаг истории. Возвращает { arcId, residual, entities }.",
      mutates: true,
      params: {
        lines: param.list(param.id("id отрезка или дуги."), "Две кривые: [id1, id2].", 2),
        radius: param.number("Радиус скругления, мм.", { above: 0 }),
      },
      run: ({ lines, radius }) => {
        context.requireSketchMode();
        if (lines.length !== 2) throw fail("invalid_params", "Нужны ровно два отрезка.");
        const sides = lines.map(filletSide) as [FilletSide, FilletSide];
        const arcId = nextId("fillet-arc");
        const result = filletLines(sketch.entities.value, sketch.constraints.value, sides, radius, {
          arcId,
          constraintId: () => nextId("control-constraint"),
        });
        if (!result.ok) throw fail("operation_failed", result.error);
        return applied(result.edit, { arcId });
      },
    }),

    defineOp({
      op: "sketch.chamfer",
      description:
        "Строит фаску между двумя отрезками открытого эскиза (как инструмент «Фаска»): отрезки укорачиваются на заданный отступ от их виртуальной вершины " +
        "(при передаче distance2 — асимметричная фаска с разными отступами вдоль первого и второго отрезков), новый отрезок соединяет полученные точки и связан с ними совпадением. " +
        "Симметричный отступ хранится размером chamfer и перестраивается при его правке и сдвиге сторон. " +
        "Отрезки с общей вершиной или пересекающиеся; у каждого остаётся сторона с его серединой. Один шаг истории. Возвращает { lineId, residual, entities }.",
      mutates: true,
      params: {
        lines: param.list(param.id("id отрезка."), "Два отрезка: [id1, id2].", 2),
        distance: param.number("Отступ от вершины вдоль первого отрезка (или обоих, если distance2 не задан), мм.", { above: 0 }),
        distance2: param.optional(param.number("Отступ от вершины вдоль второго отрезка, мм. По умолчанию равен distance.", { above: 0 })),
      },
      run: ({ lines, distance, distance2 }) => {
        context.requireSketchMode();
        if (lines.length !== 2) throw fail("invalid_params", "Нужны ровно два отрезка.");
        const sides = lines.map(lineSide) as [FilletSide, FilletSide];
        const lineId = nextId("chamfer-line");
        const result = chamferLines(
          sketch.entities.value,
          sketch.constraints.value,
          sides,
          distance,
          {
            lineId,
            constraintId: () => nextId("control-constraint"),
          },
          distance2,
        );
        if (!result.ok) throw fail("operation_failed", result.error);
        return applied(result.edit, { lineId });
      },
    }),

    defineOp({
      op: "sketch.trim",
      description:
        "Усекает кривую открытого эскиза (как инструмент «Усечь»): удаляет участок отрезка, дуги или окружности у точки at до ближайших пересечений с другими кривыми. " +
        "Без пересечений кривая удаляется целиком; участок посередине делит её на две. Новые концы привязываются к секущим. " +
        "Один шаг истории. Возвращает { entityId, removed, residual, entities }: removed — удалённый участок.",
      mutates: true,
      params: {
        at: param.vec2("Точка на удаляемом участке [x, y], мм эскиза."),
        tolerance: param.optional(param.number("Насколько далеко от кривой может быть точка, мм. По умолчанию 1.", { above: 0 })),
      },
      run: ({ at, tolerance }) => {
        context.requireSketchMode();
        const target = findTrimTarget({ x: at[0], y: at[1] }, sketch.entities.value, tolerance ?? DEFAULT_TRIM_TOLERANCE);
        if (!target) throw fail("not_found", `У точки [${at.join(", ")}] нет отрезка, дуги или окружности.`);
        const edit = applyTrim(target, sketch.entities.value, sketch.constraints.value, {
          entityId: () => nextId("trim-entity"),
          constraintId: () => nextId("control-constraint"),
        });
        return applied(edit, { entityId: target.entity.id, removed: target.piece });
      },
    }),

    defineOp({
      op: "sketch.extend",
      description:
        "Продлевает отрезок открытого эскиза (как инструмент «Продлить»): тянет ближайший к точке at конец до ближайшего пересечения с другими кривыми. " +
        "Новый конец привязывается к граничной кривой. Один шаг истории. Возвращает { entityId, end, point, boundaryId, residual, entities }.",
      mutates: true,
      params: {
        at: param.vec2("Точка рядом с продлеваемым концом отрезка [x, y], мм эскиза."),
        tolerance: param.optional(param.number("Насколько далеко от отрезка может быть точка, мм. По умолчанию 1.", { above: 0 })),
      },
      run: ({ at, tolerance }) => {
        context.requireSketchMode();
        const target = findExtendTarget({ x: at[0], y: at[1] }, sketch.entities.value, tolerance ?? DEFAULT_TRIM_TOLERANCE);
        if (!target) throw fail("not_found", `У точки [${at.join(", ")}] нет отрезка или пересечения для продления.`);
        const edit = applyExtend(target, sketch.entities.value, sketch.constraints.value, () => nextId("control-constraint"));
        return applied(edit, {
          entityId: target.entity.id,
          end: target.end,
          point: target.point,
          boundaryId: target.boundaryId,
        });
      },
    }),

    defineOp({
      op: "sketch.split",
      description:
        "Делит кривую открытого эскиза (как инструмент «Разделить»): разделяет отрезок, дугу или окружность в ближайшей точке на кривой к at. " +
        "Сохраняет и переносит привязки на новые части, связывает их совпадением и коллинеарностью/равенством. " +
        "Один шаг истории. Возвращает { entityId, point, t, residual, entities }.",
      mutates: true,
      params: {
        at: param.vec2("Точка деления [x, y], мм эскиза."),
        tolerance: param.optional(param.number("Насколько далеко от кривой может быть точка, мм. По умолчанию 1.", { above: 0 })),
      },
      run: ({ at, tolerance }) => {
        context.requireSketchMode();
        const target = findSplitTarget(sketch.entities.value, { x: at[0], y: at[1] }, tolerance ?? DEFAULT_TRIM_TOLERANCE);
        if (!target) throw fail("not_found", `У точки [${at.join(", ")}] нет отрезка, дуги или окружности.`);
        let count = 0;
        const edit = applySplit(
          sketch.entities.value,
          sketch.constraints.value,
          target,
          () => (count++ === 0 ? nextId("split-entity") : nextId("control-constraint")),
        );
        if (!edit) throw fail("operation_failed", `Нельзя разделить кривую «${target.entity.id}» в этой точке.`);
        return applied(edit, { entityId: target.entity.id, point: target.point, t: target.t });
      },
    }),
  ];
}
