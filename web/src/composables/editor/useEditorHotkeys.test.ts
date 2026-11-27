import { describe, expect, it, vi } from "vitest";
import { createEditorKeyDown, editorShortcuts, type ShortcutTranslator } from "./useEditorHotkeys";

const tr = ((key: string) => key) as ShortcutTranslator;

function keyDown(overrides: Partial<KeyboardEvent> = {}) {
  const event = { key: "", target: null, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, preventDefault: vi.fn(), ...overrides };
  return event as unknown as KeyboardEvent;
}

function setup(canRunTool = () => true) {
  const handlers = { onEscape: vi.fn(), onUndo: vi.fn(), onRedo: vi.fn(), canRunTool, onSketch: vi.fn(), onExtrude: vi.fn(), onRevolve: vi.fn(), onFilletChamfer: vi.fn(), onChamfer: vi.fn(), onMeasure: vi.fn(), onToggleHelp: vi.fn(), onDelete: vi.fn() };
  return { handlers, onKeyDown: createEditorKeyDown(handlers) };
}

describe("горячие клавиши редактора", () => {
  it("I и Ш в русской раскладке открывают измерение", () => {
    const { handlers, onKeyDown } = setup();
    for (const key of ["i", "I", "ш", "Ш"]) onKeyDown(keyDown({ key }));
    expect(handlers.onMeasure).toHaveBeenCalledTimes(4);
    expect(handlers.onFilletChamfer).not.toHaveBeenCalled();
  });

  it("с Ctrl, Alt или Shift клавиша инструмент не запускает", () => {
    const { handlers, onKeyDown } = setup();
    onKeyDown(keyDown({ key: "i", ctrlKey: true }));
    onKeyDown(keyDown({ key: "i", altKey: true }));
    onKeyDown(keyDown({ key: "ш", shiftKey: true }));
    expect(handlers.onMeasure).not.toHaveBeenCalled();
  });

  it("в поле ввода и в режиме эскиза клавиша не срабатывает", () => {
    const typing = keyDown({ key: "i", target: { tagName: "INPUT" } as unknown as EventTarget });
    const inSketch = setup(() => false);
    inSketch.onKeyDown(keyDown({ key: "i" }));
    expect(inSketch.handlers.onMeasure).not.toHaveBeenCalled();
    const free = setup();
    free.onKeyDown(typing);
    expect(free.handlers.onMeasure).not.toHaveBeenCalled();
  });

  it("измерение стоит в списке клавиш отдельной группой", () => {
    const measure = editorShortcuts(tr).find((shortcut) => shortcut.keys === "I");
    expect(measure).toEqual({ keys: "I", description: "editorOps.shortcutMeasure", group: "editorOps.shortcutInspect" });
  });
});
