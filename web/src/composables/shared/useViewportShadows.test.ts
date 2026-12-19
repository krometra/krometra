import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => {
    store.set(key, value);
  },
});

describe("useViewportShadows", () => {
  beforeEach(() => {
    store.clear();
    vi.resetModules();
  });

  it("по умолчанию тени включены, переключение сохраняется в localStorage", async () => {
    const { SHADOWS_STORAGE_KEY, useViewportShadows } = await import("./useViewportShadows");
    const shadows = useViewportShadows();
    expect(shadows.enabled.value).toBe(true);

    shadows.toggle();
    expect(shadows.enabled.value).toBe(false);
    expect(store.get(SHADOWS_STORAGE_KEY)).toBe("false");

    shadows.setEnabled(true);
    expect(shadows.enabled.value).toBe(true);
    expect(store.get(SHADOWS_STORAGE_KEY)).toBe("true");
  });

  it("читает сохранённое выключение при загрузке", async () => {
    store.set("krometra.viewport.shadows", "false");
    const { useViewportShadows } = await import("./useViewportShadows");
    expect(useViewportShadows().enabled.value).toBe(false);
  });
});
