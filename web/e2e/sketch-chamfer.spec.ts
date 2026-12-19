import { test, expect, type Page } from "@playwright/test";
import { CadEditor } from "./helpers/cad";
import type { Feature, Topo } from "./helpers/control";

const email = process.env.E2E_USER_EMAIL || "e2e-agent@example.com";
const password = process.env.E2E_USER_PASSWORD || "testpass123";

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1600, height: 1000 } });

interface SavedEntity {
  id: string;
  type: string;
  start?: { x: number; y: number };
  end?: { x: number; y: number };
}

async function openSketch(page: Page): Promise<{ projectId: string; token: string }> {
  const login = await page.request.post("/api/auth/token", {
    form: { grant_type: "password", username: email, password },
  });
  expect(login.ok()).toBeTruthy();
  const { access_token } = await login.json();
  const created = await page.request.post("/api/projects/", {
    headers: { Authorization: `Bearer ${access_token}` },
    data: { name: `e2e-chamfer-${Date.now()}` },
  });
  expect(created.ok()).toBeTruthy();
  const projectId = (await created.json()).id;
  await page.goto(`/editor/${projectId}`);
  await page.getByTestId("ribbon-sketch").dispatchEvent("click");
  const viewport = page.locator("canvas").first();
  const box = (await viewport.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 + 40);
  await expect(page.getByTestId("sketch-tool-chamfer")).toBeVisible();
  return { projectId, token: access_token };
}

async function canvasPoint(page: Page, x: number, y: number) {
  const box = (await page.locator("canvas").last().boundingBox())!;
  return { x: box.x + x, y: box.y + y };
}

async function clickAt(page: Page, x: number, y: number) {
  const p = await canvasPoint(page, x, y);
  await page.mouse.move(p.x, p.y, { steps: 4 });
  await page.mouse.click(p.x, p.y);
}

async function drag(page: Page, from: [number, number], to: [number, number]) {
  const a = await canvasPoint(page, ...from);
  const b = await canvasPoint(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
}

test("фаска через панель сохраняется с параметрическим ограничением", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(String(e)));
  const { projectId, token } = await openSketch(page);
  await page.getByTestId("sketch-tool-rectangle").click();
  await drag(page, [250, 220], [450, 380]);
  await page.keyboard.press("Shift+F");
  await clickAt(page, 450, 380);
  const distance = page.getByPlaceholder("Отступ фаски");
  await expect(distance).toBeFocused();
  await distance.fill("10");
  await page.keyboard.press("Enter");
  await expect(distance).toBeHidden();
  await page.screenshot({ path: test.info().outputPath("sketch-chamfer.png") });

  const put = page.waitForResponse((r) => r.url().includes("/sketches/") && r.request().method() === "PUT");
  await page.getByRole("button", { name: "ОК", exact: true }).click();
  expect((await put).ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${token}` };
  const doc = await (await page.request.get(`/api/projects/${projectId}/document`, { headers })).json();
  const components: Record<string, object> = doc.components ?? doc.document?.components ?? {};
  const sketchId = Object.entries(components).find(([, v]) => v && "plane" in v && "entities" in v)?.[0];
  const data = await (await page.request.get(`/api/projects/${projectId}/sketches/${sketchId}`, { headers })).json();
  expect(data.entities.filter((e: SavedEntity) => e.type === "line")).toHaveLength(5);
  expect(data.constraints.filter((c: { type: string }) => c.type === "chamfer")).toEqual([
    expect.objectContaining({ value: 10 }),
  ]);
  expect(pageErrors).toEqual([]);
});

test("через канал управления: размер фаски правится, профиль выдавливается", async ({ page }) => {
  test.setTimeout(3 * 60_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(String(e)));
  const cad = await CadEditor.open(page, "e2e-sketch-chamfer-control");
  await cad.startSketchOnBasePlane();
  await cad.addSketchEntities([
    { id: "b", type: "line", start: { x: 0, y: 0 }, end: { x: 40, y: 0 } },
    { id: "r", type: "line", start: { x: 40, y: 0 }, end: { x: 40, y: 20 } },
    { id: "t", type: "line", start: { x: 40, y: 20 }, end: { x: 0, y: 20 } },
    { id: "l", type: "line", start: { x: 0, y: 20 }, end: { x: 0, y: 0 } },
  ]);
  const { lineId } = await cad.control<{ lineId: string }>("sketch.chamfer", { lines: ["b", "r"], distance: 4 });
  const state = await cad.control<{ constraints: { id: string; type: string }[] }>("sketch.get");
  const chamfer = state.constraints.find((c) => c.type === "chamfer")!;
  const solved = await cad.control<{ residual: number; entities: SavedEntity[] }>("sketch.setConstraintValue", {
    constraintId: chamfer.id,
    value: 7,
  });
  expect(solved.residual).toBeLessThan(0.01);
  expect(solved.entities.find((e) => e.id === "b")?.end?.x).toBeCloseTo(33, 2);
  expect(solved.entities.find((e) => e.id === "r")?.start?.y).toBeCloseTo(7, 2);
  expect(solved.entities.find((e) => e.id === lineId)?.start?.x).toBeCloseTo(33, 2);

  const { sketchId } = await cad.control<{ sketchId: string }>("sketch.finish");
  const extruded = await cad.control<Feature>("extrude", { sketchId, distance: 10 });
  const topo = await cad.control<Topo>("topology", { bodyId: extruded.feature.bodyId });
  expect(topo.faces).toHaveLength(7);
  expect(topo.faces.every((f) => f.planar)).toBe(true);
  expect(pageErrors).toEqual([]);
});
