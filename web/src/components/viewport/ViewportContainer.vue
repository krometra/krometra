<script setup lang="ts">
// ViewportContainer — оркестратор 3D-вьюпорта.
// Логика доменов живёт в composables/viewport/: сцена и камера, реестр тел,
// выбор тела/грани/ребра, хелперы плоскостей, контуры эскизов, превью операций.
// Здесь только связывание: props/emits, маршрутизация событий мыши, экспорт API.

import { computed, ref, onMounted, onUnmounted, watch } from "vue";
import * as THREE from "three";
import type { MeshData, SketchEntity } from "@/types/api";
import type { MeshEntry, RenderingMode, SelectionMode, SketchFrame } from "@/composables/viewport/types";
import { useSceneCore } from "@/composables/viewport/useSceneCore";
import { useBodyRegistry } from "@/composables/viewport/useBodyRegistry";
import { useBodySelection } from "@/composables/viewport/useBodySelection";
import { useFaceSelection } from "@/composables/viewport/useFaceSelection";
import { useEdgeSelection } from "@/composables/viewport/useEdgeSelection";
import { usePlaneHelpers } from "@/composables/viewport/usePlaneHelpers";
import { useSketchOutlines } from "@/composables/viewport/useSketchOutlines";
import { usePreviews } from "@/composables/viewport/usePreviews";
import { useMirrorPreview } from "@/composables/viewport/useMirrorPreview";
import { usePressPullPreview } from "@/composables/viewport/usePressPullPreview";
import { useHolePreview } from "@/composables/viewport/useHolePreview";
import { useMeshGhost } from "@/composables/viewport/useMeshGhost";
import { useViewportProbe } from "@/composables/viewport/useViewportProbe";
import { useSectionView } from "@/composables/viewport/useSectionView";
import { useCameraLookAt } from "@/composables/viewport/useCameraLookAt";
import { bodyFaceFrame, visibleBounds } from "@/composables/viewport/bodyGeometry";
import { raycastFace } from "@/composables/viewport/faceRaycast";
import { useMeasurePicking } from "@/composables/viewport/useMeasurePicking";
import { useViewportNavigation } from "@/composables/viewport/useViewportNavigation";
import { useNavigationSettings } from "@/composables/shared/useNavigationSettings";
import { useViewportShadows } from "@/composables/shared/useViewportShadows";
import { useRegionPicking } from "@/composables/viewport/useRegionPicking";
import { useWorkPlaneView } from "@/composables/viewport/useWorkPlaneView";
import { useViewportLabels } from "@/composables/viewport/useViewportLabels";
import MeasureLabel from "./MeasureLabel.vue";

export type { SketchFrame } from "@/composables/viewport/types";

const props = defineProps<{
  selectionMode?: SelectionMode;
  renderingMode?: RenderingMode;
}>();

const emit = defineEmits<{
  faceSelected: [payload: { bodyId: string; faceId: string | number; brepTopo: import("@/types/api").BrepTopo; point?: [number, number, number] }];
  selectionCleared: [];
  bodyPicked: [bodyId: string];
  edgeSelectionChanged: [snapshot: import("@/composables/viewport/useEdgeSelection").EdgeSelectionSnapshot];
  planePicked: [payload: { plane: import("@/types/api").SketchPlane }];
  faceContextMenu: [payload: { bodyId: string; faceId: string | number; x: number; y: number }];
  measurePicked: [pick: import("@/lib/measure").MeasureRef | null];
  workPlanePicked: [planeId: string];
  boundsChanged: [];
}>();

const canvasContainer = ref<HTMLDivElement>();
const renderingMode = ref<RenderingMode>(props.renderingMode ?? "shaded");
const shadows = useViewportShadows();
const { t, renderingModeLabel } = useViewportLabels(renderingMode);
const selectionMode = computed<SelectionMode>(() => props.selectionMode ?? "face");

const entries: MeshEntry[] = [];
const core = useSceneCore(entries);
const { context } = core;

const planes = usePlaneHelpers(context);
const outlines = useSketchOutlines(core.sketchGroup);
const previews = usePreviews(context);
const mirrorPreview = useMirrorPreview(context);
const holePreview = useHolePreview(context);
const meshGhost = useMeshGhost(context);
const pressPullPreview = usePressPullPreview(context);
const probe = useViewportProbe(context);
const section = useSectionView(context);
const lookAt = useCameraLookAt(context, core.animateCameraTo);
const navigation = useViewportNavigation({
  controls: core.orbitControls,
  settings: useNavigationSettings().current,
  beforeMove: core.stopCameraAnimation,
});
const regionPicking = useRegionPicking(context);
const workPlaneView = useWorkPlaneView(context);

const faces = useFaceSelection({
  context,
  onSelected: (payload) => emit("faceSelected", payload),
  onCleared: () => emit("selectionCleared"),
});

const edges = useEdgeSelection({
  context,
  onChanged: (snapshot) => emit("edgeSelectionChanged", snapshot),
});

const measure = useMeasurePicking({ context, onPicked: (pick) => emit("measurePicked", pick) });

const bodies = useBodySelection({
  context,
  onPicked: (bodyId) => emit("bodyPicked", bodyId),
  onCleared: () => emit("selectionCleared"),
});

const registry = useBodyRegistry({
  entries,
  meshGroup: core.meshGroup,
  shadedEdgesGroup: core.shadedEdgesGroup,
  renderingMode: () => renderingMode.value,
  fitCameraToSphere: core.fitCameraToSphere,
  onMeshAdded: (entry) => {
    faces.adopt(entry);
    section.adopt(entry);
  },
  onMeshRemoved: (entry) => {
    edges.forget(entry);
    faces.forget(entry);
    bodies.forget(entry.bodyId);
    measure.forget(entry);
  },
  onBoundsChanged: () => {
    section.refresh();
    emit("boundsChanged");
  },
});

let detachMeasureLabel = () => {};

onMounted(() => {
  if (!canvasContainer.value) return;
  core.init(canvasContainer.value, { onClick: onCanvasClick, onMove: onCanvasMouseMove, onContextMenu: onCanvasContextMenu });
  context.scene().add(planes.group, workPlaneView.group);
  navigation.attach(canvasContainer.value);
  detachMeasureLabel = core.onFrame(measure.placeLabel);
});

onUnmounted(() => {
  navigation.detach();
  detachMeasureLabel();
  section.dispose();
  core.dispose();
  registry.clearAll();
  outlines.clearAll();
  // Призраки живут вне реестра тел: без этого уход из редактора с открытой
  // панелью операции оставлял их геометрию и материалы в GPU-памяти.
  previews.hideExtrude();
  previews.hideFillet();
  previews.hideThread();
  holePreview.hideHoles();
  meshGhost.hide();
  regionPicking.hide();
  measure.dispose();
  workPlaneView.dispose();
});

function onCanvasClick(event: MouseEvent) {
  if (!context.ready()) return;
  core.updatePointer(event);

  const workPlaneId = planes.isVisible() ? workPlaneView.pick() : null;
  if (workPlaneId) {
    emit("workPlanePicked", workPlaneId);
    return;
  }

  // Хелпер базовой плоскости забирает клик только мимо тел (lib/pickPriority)
  const quad = planes.pick();
  if (quad) {
    emit("planePicked", { plane: planes.planeOf(quad) });
    return;
  }
  if (regionPicking.handleClick(event.shiftKey)) return;

  if (selectionMode.value === "body") bodies.handleClick();
  else if (selectionMode.value === "face") faces.handleClick();
  else if (selectionMode.value === "edge") edges.handleClick();
  else if (selectionMode.value === "measure" || selectionMode.value === "pick") measure.handleClick();
}

function onCanvasMouseMove(event: MouseEvent) {
  if (!context.ready()) return;
  core.updatePointer(event);

  if (regionPicking.isActive() && regionPicking.handleHover()) {
    faces.restoreSelected();
    core.setCursor("pointer");
    return;
  }
  if (selectionMode.value === "edge") {
    core.setCursor(edges.handleHover() ? "pointer" : "crosshair");
    return;
  }
  if (selectionMode.value === "measure" || selectionMode.value === "pick") {
    core.setCursor(measure.handleHover() ? "pointer" : "crosshair");
    return;
  }
  if (selectionMode.value !== "face" && !planes.isVisible()) return;

  const workPlaneHovered = planes.isVisible() && workPlaneView.hover();
  const quad = workPlaneHovered ? null : planes.pick();
  planes.setHovered(quad);
  const faceHovered = quad || workPlaneHovered ? (faces.restoreSelected(), false) : faces.handleHover();

  core.setCursor(quad || workPlaneHovered || faceHovered ? "pointer" : idleCursor());
}

function onCanvasContextMenu(event: MouseEvent) {
  if (!context.ready()) return;
  core.updatePointer(event);
  const found = raycastFace(context);
  if (found) emit("faceContextMenu", { bodyId: found.entry.bodyId, faceId: found.faceId, x: event.clientX, y: event.clientY });
}

function idleCursor(): string {
  if (planes.isVisible()) return "crosshair";
  return selectionMode.value === "edge" || selectionMode.value === "body" ? "crosshair" : "";
}

function visibleBodiesSphere(): THREE.Sphere | null {
  const visibleEntries = entries.filter((e) => e.visible);
  const sketchGroups = outlines.groups();
  if (visibleEntries.length === 0 && sketchGroups.size === 0) return null;

  // Кадр задают тела; контуры эскизов учитываются, только когда тел нет —
  // иначе далёкий эскиз отдалил бы камеру от модели
  const box = new THREE.Box3();
  for (const entry of visibleEntries) box.expandByObject(entry.mesh);
  if (visibleEntries.length === 0) {
    for (const group of sketchGroups.values()) box.expandByObject(group);
  }
  return box.getBoundingSphere(new THREE.Sphere());
}

function fitAllBodies() {
  const sphere = visibleBodiesSphere();
  if (sphere) core.fitCameraToSphere(sphere);
  else core.resetView();
}

function showView(direction: THREE.Vector3, up: THREE.Vector3) {
  core.animateToView(direction, up, visibleBodiesSphere());
}

function clearAllBodies() {
  bodies.clear();
  faces.clearSelection();
  edges.clearAllEdgeLines();
  registry.clearAll();
}

function addMesh(meshData: MeshData, bodyId = "body-1", visible = true, color: string | null = null) {
  registry.addMesh(meshData, bodyId, visible, color);
}

function addSketchOutline(sketchId: string, entities_: SketchEntity[], frame: SketchFrame = {}) {
  outlines.add(sketchId, entities_, frame);
}

watch(
  [() => props.renderingMode, shadows.enabled],
  ([mode, shadowsEnabled]) => {
    renderingMode.value = mode ?? "shaded";
    registry.applyRenderingMode(renderingMode.value);
    core.setShadowsAllowed(shadowsEnabled && renderingMode.value !== "wireframe");
  },
  { immediate: true },
);

watch(
  () => props.selectionMode,
  (mode) => {
    if (mode !== "measure" && mode !== "pick") measure.clearHover();
    if (mode === "edge") edges.ensureAll();
    else {
      edges.clearHover();
      core.setCursor("");
    }
  },
);

defineExpose({
  getCameraState: core.getCameraState,
  captureImage: (width: number, height: number) => section.unclipped(() => core.captureImage(width, height)),
  projectPoints: probe.projectPoints,
  inspectScene: probe.inspectScene,
  setCameraView: core.setCameraView,
  setHelpersVisible: core.setHelpersVisible,
  animateCameraTo: core.animateCameraTo,
  orbitBy: navigation.orbitBy,
  lookAt: lookAt.lookAt,
  lookAtFace: lookAt.lookAtFace,
  faceFrame: (bodyId: string, faceId: string | number) => bodyFaceFrame(entries, bodyId, faceId),
  modelBounds: () => visibleBounds(entries),
  setSection: section.apply,
  clearSection: section.clear,
  getSection: section.snapshot,
  addMesh,
  removeMesh: registry.removeMesh,
  setMeshVisibility: registry.setMeshVisibility,
  setMeshColor: registry.setMeshColor,
  isolateBodies: registry.isolate,
  addSketchOutline,
  removeSketchOutline: outlines.remove,
  clearAllSketchOutlines: outlines.clearAll,
  showPlaneHelpers: planes.show,
  hidePlaneHelpers: () => {
    planes.hide();
    workPlaneView.clearHover();
    core.setCursor("");
  },
  showExtrudePreview: previews.showExtrude,
  hideExtrudePreview: previews.hideExtrude,
  showFilletPreview: previews.showFillet,
  hideFilletPreview: previews.hideFillet,
  showThreadPreview: previews.showThread,
  hideThreadPreview: previews.hideThread,
  showMirrorPreview: mirrorPreview.show,
  hideMirrorPreview: mirrorPreview.hide,
  showProfileRegions: regionPicking.show,
  hideProfileRegions: regionPicking.hide,
  setWorkPlanes: workPlaneView.setPlanes,
  showWorkPlanePreview: workPlaneView.showPreview,
  hideWorkPlanePreview: workPlaneView.hidePreview,
  workPlaneScene: () => ({ planeIds: workPlaneView.planeIds(), preview: workPlaneView.previewSnapshot() }),
  showHolePreview: holePreview.showHoles,
  hideHolePreview: holePreview.hideHoles,
  showMeshGhost: meshGhost.show,
  hideMeshGhost: meshGhost.hide,
  showPressPullPreview: pressPullPreview.show,
  hidePressPullPreview: pressPullPreview.hide,
  fitAllBodies,
  showView,
  resetView: core.resetView,
  getBodyIds: registry.getBodyIds,
  getSelectedBodyIds: bodies.getSelected,
  setBodyRoles: bodies.setRoles,
  highlightFace: faces.highlightFace,
  markFaces: faces.markFaces,
  clearMarkedFaces: faces.clearMarkedFaces,
  selectEdge: edges.selectById,
  clearEdgeSelection: edges.clearSelection,
  toggleEdge: edges.toggleEdge,
  setEdgeChain: edges.setChain,
  highlightEdges: edges.highlight,
  clearEdgeHighlight: edges.clearHover,
  getSelectedEdges: edges.getSelected,
  getHoveredEdge: edges.getHovered,
  getHighlightedEdges: edges.getHighlighted,
  clearAllEdgeLines: edges.clearAllEdgeLines,
  clearHighlight: faces.clearSelection,
  highlightBodyFace: faces.highlightBodyFace,
  clearBodySelection: bodies.clear,
  clearAllBodies,
  getRenderingMode: () => renderingMode.value,
  setMeasureFilter: measure.setFilter,
  showMeasure: measure.show,
});
</script>

<template>
  <div ref="canvasContainer" :class="$style.viewport">
    <div :class="$style.modeIndicator">
      <span :class="$style.modeLabel">{{ renderingModeLabel }}</span>
    </div>

    <div v-if="selectionMode === 'body'" :class="$style.selectionModeBadge">
      {{ t("viewportText.selectBody") }}
    </div>
    <div v-else-if="selectionMode === 'edge'" :class="$style.selectionModeBadge">
      {{ t("viewportText.selectEdges") }}
    </div>
    <div v-else-if="selectionMode === 'measure'" :class="$style.selectionModeBadge">
      {{ t("viewportText.measure") }}
    </div>
    <div v-else-if="selectionMode === 'pick'" :class="$style.selectionModeBadge">
      {{ t("viewportText.selectPlaneReference") }}
    </div>
    <MeasureLabel :label="measure.label.value" />
  </div>
</template>

<style module>
.viewport {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--kr-surface);
}

.viewport :deep(canvas) {
  display: block;
}

.modeIndicator {
  position: absolute;
  top: var(--kr-spacing-md);
  left: var(--kr-spacing-md);
  z-index: 10;
}

.modeLabel {
  padding: var(--kr-spacing-xs) var(--kr-spacing-sm);
  background: var(--kr-surface-raised);
  border: 1px solid var(--kr-border);
  border-radius: var(--kr-radius-sm);
  font-size: var(--kr-font-size-xs);
  color: var(--kr-text-secondary);
}

.selectionModeBadge {
  position: absolute;
  top: var(--kr-spacing-md);
  left: 50%;
  transform: translateX(-50%);
  z-index: 10;
  padding: 4px 12px;
  background: var(--kr-primary-soft);
  border: 1px solid var(--kr-primary-border);
  border-radius: var(--kr-radius-sm);
  color: var(--kr-primary-active);
  font-size: var(--kr-font-size-xs);
  font-weight: var(--kr-font-weight-bold);
}
</style>
