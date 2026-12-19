<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "@/composables/shared/useI18n";
import KrButton from "@/components/ui/KrButton.vue";
import KrIcon from "@/components/ui/KrIcon.vue";
import KrSelect from "@/components/ui/KrSelect.vue";
import { MATERIAL_KEYS, type MeasurementsApi } from "@/composables/editor/useMeasurements";
import { MATERIAL_DENSITIES_G_CM3, type MaterialKey } from "@/lib/measurements";

const props = defineProps<{ measurements: MeasurementsApi }>();
const { t } = useI18n();

const materialOptions = computed(() =>
  MATERIAL_KEYS.map((key) => ({
    value: key,
    label: t("editorPanels.material_density", {
      name: t(`editorPanels.measurements_mat_${key}`),
      density: MATERIAL_DENSITIES_G_CM3[key],
    }),
  })),
);

const scopeLabel = computed(() => {
  if (props.measurements.scope.value === "body") return t("editorPanels.measurements_scope_body");
  if (props.measurements.scope.value === "scene") return t("editorPanels.measurements_scope_scene");
  return "";
});

function fmt(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Number(value.toFixed(digits));
  return Object.is(rounded, -0) ? "0" : rounded.toFixed(digits);
}

function onMaterialChange(value: string) {
  if (value in MATERIAL_DENSITIES_G_CM3) {
    props.measurements.setMaterial(value as MaterialKey);
  }
}
</script>

<template>
  <div
    :class="$style.panel"
    data-testid="measurements-panel"
    role="group"
    :aria-label="t('editorPanels.measurements_panel_title')"
  >
    <div :class="$style.head">
      <span :class="$style.title">{{ t("editorPanels.measurements_panel_title") }}</span>
      <KrButton
        variant="ghost"
        size="sm"
        :class="$style.iconBtn"
        :title="t('editorPanels.close')"
        :aria-label="t('editorPanels.close')"
        data-testid="measurements-close"
        @click="props.measurements.close()"
      >
        <KrIcon name="close" :size="15" />
      </KrButton>
    </div>

    <div v-if="scopeLabel" :class="$style.scope">{{ scopeLabel }}</div>

    <div v-if="!props.measurements.measurement.value" :class="$style.empty" data-testid="measurements-empty">
      {{ t("editorPanels.measurements_empty") }}
    </div>

    <template v-else>
      <dl :class="$style.grid">
        <div :class="$style.row">
          <dt :class="$style.label">{{ t("editorPanels.measurements_volume") }}</dt>
          <dd :class="$style.value" data-testid="measurements-volume">
            {{ fmt(props.measurements.measurement.value.volumeMm3 / 1000, 3) }} cm³
            <span :class="$style.sub">({{ fmt(props.measurements.measurement.value.volumeMm3, 1) }} {{ t("editorPanels.mm") }}³)</span>
          </dd>
        </div>
        <div :class="$style.row">
          <dt :class="$style.label">{{ t("editorPanels.measurements_area") }}</dt>
          <dd :class="$style.value" data-testid="measurements-area">
            {{ fmt(props.measurements.measurement.value.surfaceAreaMm2, 1) }} {{ t("editorPanels.mm") }}²
            <span :class="$style.sub">({{ fmt(props.measurements.measurement.value.surfaceAreaMm2 / 100, 2) }} cm²)</span>
          </dd>
        </div>
        <div :class="$style.row">
          <dt :class="$style.label">{{ t("editorPanels.measurements_bbox") }}</dt>
          <dd :class="$style.value" data-testid="measurements-bbox">
            {{ fmt(props.measurements.measurement.value.bbox.size.x, 2) }} ×
            {{ fmt(props.measurements.measurement.value.bbox.size.y, 2) }} ×
            {{ fmt(props.measurements.measurement.value.bbox.size.z, 2) }} {{ t("editorPanels.mm") }}
          </dd>
        </div>
        <div v-if="props.measurements.measurement.value.centerOfMass" :class="$style.row">
          <dt :class="$style.label">{{ t("editorPanels.measurements_com") }}</dt>
          <dd :class="$style.value" data-testid="measurements-com">
            ({{ fmt(props.measurements.measurement.value.centerOfMass.x, 2) }},
            {{ fmt(props.measurements.measurement.value.centerOfMass.y, 2) }},
            {{ fmt(props.measurements.measurement.value.centerOfMass.z, 2) }}) {{ t("editorPanels.mm") }}
          </dd>
        </div>
      </dl>

      <KrSelect
        :model-value="props.measurements.material.value"
        :options="materialOptions"
        :label="t('editorPanels.material')"
        data-testid="measurements-material"
        @update:model-value="onMaterialChange"
      />

      <div :class="$style.massRow">
        <span :class="$style.label">{{ t("editorPanels.measurements_mass") }}</span>
        <span :class="$style.massValue" data-testid="measurements-mass">
          {{ fmt(props.measurements.massGrams.value ?? 0, 2) }} g
        </span>
      </div>
    </template>
  </div>
</template>

<style module>
.panel {
  position: absolute;
  bottom: 62px;
  right: 18px;
  z-index: 14;
  width: 268px;
  display: flex;
  flex-direction: column;
  gap: var(--kr-spacing-sm);
  padding: 10px 12px 12px;
  background: oklch(1 0 0 / 0.92);
  border: 1px solid var(--kr-border-strong);
  border-radius: 9px;
  box-shadow: var(--kr-shadow-sm);
  backdrop-filter: blur(6px);
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.title {
  font-size: var(--kr-font-size-sm);
  font-weight: var(--kr-font-weight-bold);
  color: var(--kr-text);
}

.iconBtn.iconBtn {
  width: 26px;
  height: 26px;
  padding: 0;
  color: var(--kr-text-secondary);
}

.scope {
  font-size: var(--kr-font-size-xs);
  color: var(--kr-text-muted);
}

.empty {
  font-size: var(--kr-font-size-xs);
  color: var(--kr-text-secondary);
  padding: var(--kr-spacing-xs) 0;
}

.grid {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.row {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.label {
  font-size: var(--kr-font-size-xs);
  color: var(--kr-text-muted);
}

.value {
  margin: 0;
  font-family: var(--kr-font-mono);
  font-size: var(--kr-font-size-xs);
  color: var(--kr-text);
}

.sub {
  color: var(--kr-text-secondary);
}

.massRow {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding-top: var(--kr-spacing-xs);
  border-top: 1px solid var(--kr-border);
}

.massValue {
  font-family: var(--kr-font-mono);
  font-size: var(--kr-font-size-sm);
  font-weight: var(--kr-font-weight-bold);
  color: var(--kr-primary);
}
</style>
