import { readonly, ref } from "vue";
import { createSharedComposable } from "@vueuse/core";

export const SHADOWS_STORAGE_KEY = "krometra.viewport.shadows";

function readStored(): boolean {
  try {
    return localStorage.getItem(SHADOWS_STORAGE_KEY) !== "false";
  } catch {
    return true;
  }
}

function store(enabled: boolean): void {
  try {
    localStorage.setItem(SHADOWS_STORAGE_KEY, String(enabled));
  } catch {
    return;
  }
}

export const useViewportShadows = createSharedComposable(() => {
  const enabled = ref(readStored());

  function setEnabled(value: boolean) {
    enabled.value = value;
    store(value);
  }

  return {
    enabled: readonly(enabled),
    setEnabled,
    toggle: () => setEnabled(!enabled.value),
  };
});
