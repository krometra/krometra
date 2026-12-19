import { ref } from "vue";
import {
  collectDepthHits,
  nextDepthHit,
  shouldOpenDepthMenu,
  type CollectDepthHitsOptions,
  type DepthHit,
  type DepthHitKey,
  type DepthMenuConfig,
} from "./pickDepth";

export interface DepthMenuPosition {
  x: number;
  y: number;
}

export function useDepthPick(config?: DepthMenuConfig) {
  const isOpen = ref(false);
  const hits = ref<DepthHit[]>([]);
  const position = ref<DepthMenuPosition | null>(null);
  const activeHit = ref<DepthHit | null>(null);

  function close(): void {
    isOpen.value = false;
    hits.value = [];
    position.value = null;
    activeHit.value = null;
  }

  function open(
    rawHits: readonly DepthHit[],
    menuPosition: DepthMenuPosition,
    options?: CollectDepthHitsOptions,
  ): boolean {
    const collected = collectDepthHits(rawHits, options);
    if (collected.length < 2) {
      close();
      return false;
    }
    hits.value = collected;
    position.value = { x: menuPosition.x, y: menuPosition.y };
    activeHit.value = collected[0];
    isOpen.value = true;
    return true;
  }

  function tryOpenFromHold(
    durationMs: number,
    movedPx: number,
    rawHits: readonly DepthHit[],
    menuPosition: DepthMenuPosition,
    options?: CollectDepthHitsOptions,
  ): boolean {
    if (!shouldOpenDepthMenu(durationMs, movedPx, config)) return false;
    return open(rawHits, menuPosition, options);
  }

  function cycleNext(current?: DepthHitKey): DepthHit | null {
    const base = current ?? activeHit.value ?? undefined;
    const next = nextDepthHit(hits.value, base);
    activeHit.value = next;
    return next;
  }

  function select(hit: DepthHit): DepthHit {
    close();
    return hit;
  }

  return {
    isOpen,
    hits,
    position,
    activeHit,
    open,
    tryOpenFromHold,
    cycleNext,
    select,
    close,
  };
}
