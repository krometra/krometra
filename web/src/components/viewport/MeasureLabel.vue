<script setup lang="ts">
import type { MeasureLabelState } from "@/composables/viewport/useMeasurePicking";

defineProps<{ label: MeasureLabelState | null }>();
</script>

<template>
  <div
    v-if="label"
    :class="$style.label"
    :style="{ left: `${label.x}px`, top: `${label.y}px` }"
    data-testid="measure-label"
  >
    {{ label.text }}
  </div>
</template>

<style module>
.label {
  position: absolute;
  z-index: 10;
  transform: translate(-50%, -50%);
  padding: 2px 8px;
  background: var(--kr-surface-raised);
  border: 1px solid var(--kr-accent);
  border-radius: var(--kr-radius-sm);
  box-shadow: var(--kr-shadow-sm);
  color: var(--kr-accent);
  font-family: var(--kr-font-mono);
  font-size: var(--kr-font-size-xs);
  white-space: nowrap;
  pointer-events: none;
  user-select: none;
}
</style>
