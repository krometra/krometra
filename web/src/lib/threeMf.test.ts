import { describe, expect, it } from "vitest";
import { THREE_MF_MODEL_PATH, threeMfArchive, threeMfModel, weldMesh } from "./threeMf";
import { unzipForTests } from "./unzipForTests";

const quad = {
  name: "Пластина <1> & \"2\"",
  vertices: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0],
  triangles: [0, 1, 2, 3, 4, 5],
};

describe("weldMesh", () => {
  it("сливает совпадающие вершины соседних треугольников", () => {
    const welded = weldMesh(quad.vertices, quad.triangles);
    expect(welded.vertices).toHaveLength(12);
    expect(welded.triangles).toEqual([0, 1, 2, 0, 2, 3]);
  });

  it("сливает вершины, разошедшиеся меньше чем на шаг сварки", () => {
    const welded = weldMesh([0, 0, 0, 1, 0, 0, 0, 1, 0, 1e-7, 0, 0], [0, 1, 2, 3, 1, 2]);
    expect(welded.vertices).toHaveLength(9);
  });

  it("выбрасывает треугольники, выродившиеся после сварки", () => {
    const welded = weldMesh([0, 0, 0, 1e-6, 0, 0, 0, 1, 0, 1, 0, 0], [0, 1, 2, 0, 3, 2]);
    expect(welded.triangles).toEqual([0, 2, 1]);
  });
});

describe("threeMfModel", () => {
  it("пишет модель в миллиметрах с объектом и элементом сборки на каждое тело", () => {
    const xml = threeMfModel([quad, { ...quad, name: "Второе" }]);
    expect(xml).toContain('unit="millimeter"');
    expect(xml).toContain('xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"');
    expect(xml.match(/<object /g)).toHaveLength(2);
    expect(xml).toContain('<item objectid="1"/><item objectid="2"/>');
    expect(xml.match(/<triangle /g)).toHaveLength(4);
  });

  it("экранирует имя тела", () => {
    expect(threeMfModel([quad])).toContain('name="Пластина &lt;1&gt; &amp; &quot;2&quot;"');
  });

  it("округляет координаты до микрона без экспоненты", () => {
    const xml = threeMfModel([{ name: "a", vertices: [1 / 3, -0, 1e-9, 2, 0, 0, 0, 2, 0], triangles: [0, 1, 2] }]);
    expect(xml).toContain('<vertex x="0.333333" y="0" z="0"/>');
  });

  it("отказывается собирать пустую модель", () => {
    expect(() => threeMfModel([])).toThrow("Нечего экспортировать");
  });

  it("не добавляет basematerials, если цвета не заданы", () => {
    const xml = threeMfModel([quad, { ...quad, name: "Второе" }]);
    expect(xml).not.toContain("<basematerials");
    expect(xml).not.toContain("pid=");
    expect(xml).not.toContain("pindex=");
    expect(xml).toContain('<object id="1" ');
    expect(xml).toContain('<object id="2" ');
    expect(xml).toContain('<item objectid="1"/><item objectid="2"/>');
  });

  it("пишет basematerials и ссылки pid/pindex для одного цветного тела", () => {
    const xml = threeMfModel([{ ...quad, name: "Корпус", color: "#2e7d32" }]);
    expect(xml).toContain('<basematerials id="1"><base name="#2E7D32" displaycolor="#2E7D32"/></basematerials>');
    expect(xml).toContain('<object id="2" name="Корпус" type="model" pid="1" pindex="0">');
    expect(xml).toContain('<item objectid="2"/>');
  });

  it("нормализует цвет формата #RRGGBBAA к #RRGGBB в верхнем регистре", () => {
    const xml = threeMfModel([{ ...quad, name: "Крышка", color: " #a1b2c3ff " }]);
    expect(xml).toContain('<basematerials id="1"><base name="#A1B2C3" displaycolor="#A1B2C3"/></basematerials>');
    expect(xml).toContain('pid="1" pindex="0"');
  });

  it("дедуплицирует одинаковые цвета и разделяет разные", () => {
    const xml = threeMfModel([
      { ...quad, name: "А", color: "#ff0000" },
      { ...quad, name: "Б", color: "#00ff00" },
      { ...quad, name: "В", color: "#FF0000" },
      { ...quad, name: "Г", color: "#ff0000aa" },
    ]);
    expect(xml).toContain(
      '<basematerials id="1"><base name="#FF0000" displaycolor="#FF0000"/><base name="#00FF00" displaycolor="#00FF00"/></basematerials>',
    );
    expect(xml.match(/<base /g)).toHaveLength(2);
    expect(xml).toContain('<object id="2" name="А" type="model" pid="1" pindex="0">');
    expect(xml).toContain('<object id="3" name="Б" type="model" pid="1" pindex="1">');
    expect(xml).toContain('<object id="4" name="В" type="model" pid="1" pindex="0">');
    expect(xml).toContain('<object id="5" name="Г" type="model" pid="1" pindex="0">');
    expect(xml).toContain('<item objectid="2"/><item objectid="3"/><item objectid="4"/><item objectid="5"/>');
  });

  it("поддерживает смесь тел с цветом и без цвета", () => {
    const xml = threeMfModel([
      { ...quad, name: "Без цвета" },
      { ...quad, name: "Синее", color: "#112233" },
      { ...quad, name: "Снова без цвета" },
    ]);
    expect(xml).toContain('<basematerials id="1"><base name="#112233" displaycolor="#112233"/></basematerials>');
    expect(xml).toContain('<object id="2" name="Без цвета" type="model"><mesh>');
    expect(xml).toContain('<object id="3" name="Синее" type="model" pid="1" pindex="0"><mesh>');
    expect(xml).toContain('<object id="4" name="Снова без цвета" type="model"><mesh>');
    expect(xml).toContain('<item objectid="2"/><item objectid="3"/><item objectid="4"/>');
  });

  it("игнорирует невалидные строки цвета без мусора в XML", () => {
    const invalidColors = ["red", "#fff", "#12345", "#gggggg", ""];
    const xml = threeMfModel(invalidColors.map((color, index) => ({ ...quad, name: `Т${index}`, color })));
    expect(xml).not.toContain("<basematerials");
    expect(xml).not.toContain("pid=");
    expect(xml).not.toContain("pindex=");
    expect(xml).toContain('<object id="1" name="Т0" type="model"><mesh>');
    expect(xml).toContain('<item objectid="1"/><item objectid="2"/>');
  });
});

describe("threeMfArchive", () => {
  it("кладёт в архив типы содержимого, связи и модель", async () => {
    const entries = await unzipForTests(await threeMfArchive([quad]));
    expect(entries.map((entry) => entry.name)).toEqual(["[Content_Types].xml", "_rels/.rels", THREE_MF_MODEL_PATH]);
    expect(entries[1].text).toContain(`Target="/${THREE_MF_MODEL_PATH}"`);
    expect(entries[2].text).toBe(threeMfModel([quad]));
  });
});
