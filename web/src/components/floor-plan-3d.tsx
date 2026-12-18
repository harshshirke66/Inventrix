"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Box, Expand, Grid2x2, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ELEMENT_STYLES } from "@/components/floor-plan";
import { floorDepth, positionFromCentre, SCENE_WIDTH } from "@/lib/floor-3d";
import { buildScene, type BuiltScene } from "@/lib/floor-scene";
import type { ShelfSlot } from "@/lib/shelf-slots";
import { isStorage, type LayoutElement, type WarehouseLayout } from "@/lib/warehouse-layout";

interface FloorPlan3DProps {
  layout: WarehouseLayout;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  /** Pass to allow dragging items across the floor. */
  onMove?: (id: string, x: number, y: number) => void;
  /** Occupancy percentage per rack label. */
  occupancy?: Record<string, number>;
  /** Labels of the racks to mark with a pin. */
  highlight?: string[];
  /** Boxes per shelf position, by rack label. */
  slots?: Record<string, ShelfSlot[]>;
  /** Label of a rack to open zoomed in on. */
  zoomTo?: string;
  /** Code of a single bin to mark. */
  target?: string;
}

interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  built: BuiltScene | null;
  hover: THREE.Box3Helper;
  selection: THREE.Box3Helper;
  /** Where the camera is gliding to, if anywhere. */
  flight: { position: THREE.Vector3; target: THREE.Vector3 } | null;
}

const FOV = 40;

/** A camera position from which the whole floor, and the trucks around it, fit the canvas. */
function viewpoint(layout: WarehouseLayout, kind: "angle" | "top", aspect: number) {
  const halfWidth = SCENE_WIDTH / 2 + 4;
  const halfDepth = floorDepth(layout) / 2 + 8;
  const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  const target = new THREE.Vector3(0, 0, kind === "top" ? 0 : 3);
  if (kind === "top") {
    const height = Math.max(halfWidth / (tan * aspect), halfDepth / tan) * 1.05;
    return { position: new THREE.Vector3(0, height, 0.1), target };
  }
  const distance = Math.max(halfWidth / (tan * aspect), halfDepth / tan) * 1.08;
  const direction = new THREE.Vector3(-0.22, 0.72, 0.66).normalize();
  return { position: target.clone().addScaledVector(direction, distance), target };
}

export default function FloorPlan3D(props: FloorPlan3DProps) {
  const { layout, selectedId, occupancy, slots, onMove } = props;
  const frame = useRef<HTMLDivElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [failed, setFailed] = useState(false);
  const [spin, setSpin] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [tip, setTip] = useState<{ id: string; x: number; y: number } | null>(null);

  const find = (id: string | null | undefined) => layout.elements.find((e) => e.id === id);
  const activeId = selectedId ?? picked;
  const active = find(activeId);
  const hovered = find(tip?.id);

  // One renderer for the life of the component; layout changes only swap the meshes.
  useEffect(() => {
    const host = mount.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "none";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#cfe3f5");
    scene.fog = new THREE.Fog("#cfe3f5", 260, 700);
    scene.add(new THREE.HemisphereLight("#ffffff", "#8d8a80", 2));
    const sun = new THREE.DirectionalLight("#fff1dc", 2.6);
    sun.position.set(40, 80, 30);
    sun.castShadow = true;
    // Phones have far less graphics memory than a desktop.
    const shadow = window.innerWidth < 700 ? 1024 : 4096;
    sun.shadow.mapSize.set(shadow, shadow);
    sun.shadow.bias = -0.0005;
    Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, far: 220 });
    scene.add(sun);

    const camera = new THREE.PerspectiveCamera(FOV, 16 / 10, 0.5, 1000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2 - 0.08;
    controls.minDistance = 12;
    controls.maxDistance = 450;
    controls.autoRotateSpeed = 1.2;

    const outline = (color: string) => {
      const helper = new THREE.Box3Helper(new THREE.Box3(), color);
      helper.visible = false;
      scene.add(helper);
      return helper;
    };
    const current: Stage = {
      scene,
      camera,
      renderer,
      controls,
      built: null,
      hover: outline("#0ea5e9"),
      selection: outline("#e11d48"),
      flight: null,
    };
    stage.current = current;

    const resize = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(host);

    const start = viewpoint(latest.current.layout, "angle", camera.aspect);
    camera.position.copy(start.position);
    controls.target.copy(start.target);
    // Dragging the view cancels any glide in progress.
    controls.addEventListener("start", () => (current.flight = null));

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    let press: { x: number; y: number; id: string | null } | null = null;
    let drag: { id: string; group: THREE.Group; offset: THREE.Vector3; moved: boolean } | null =
      null;

    const aim = (event: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(pointer, camera);
      return rect;
    };
    const elementAt = (): string | null => {
      const groups = [...(current.built?.elements.values() ?? [])];
      for (const hit of raycaster.intersectObjects(groups, true)) {
        let node: THREE.Object3D | null = hit.object;
        while (node && !node.userData.elementId) node = node.parent;
        if (node) return node.userData.elementId as string;
      }
      return null;
    };
    const floorPoint = () => raycaster.ray.intersectPlane(floor, new THREE.Vector3());

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      aim(event);
      const id = elementAt();
      press = { x: event.clientX, y: event.clientY, id };
      const group = id ? current.built?.elements.get(id) : undefined;
      const point = floorPoint();
      // Only the already selected item drags, so the view can still be turned from anywhere else.
      if (id && group && point && latest.current.onMove && id === latest.current.selectedId) {
        drag = { id, group, offset: group.position.clone().sub(point), moved: false };
        controls.enabled = false;
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      const rect = aim(event);
      if (drag) {
        const point = floorPoint();
        if (point && press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 4) {
          drag.moved = true;
          drag.group.position.set(point.x + drag.offset.x, 0, point.z + drag.offset.z);
          meshBounds(drag.group, current.selection.box);
        }
        setTip(null);
        return;
      }
      if (event.buttons) {
        setTip(null);
        return;
      }
      const id = elementAt();
      const group = id ? current.built?.elements.get(id) : undefined;
      current.hover.visible = Boolean(group);
      if (group) meshBounds(group, current.hover.box);
      renderer.domElement.style.cursor = id ? "pointer" : "grab";
      setTip(id ? { id, x: event.clientX - rect.left, y: event.clientY - rect.top } : null);
    };

    const onUp = (event: PointerEvent) => {
      controls.enabled = true;
      const { layout: now, onMove: move, onSelect } = latest.current;
      if (drag?.moved) {
        const element = now.elements.find((e) => e.id === drag!.id);
        if (element) {
          const next = positionFromCentre(now, element, drag.group.position.x, drag.group.position.z);
          move?.(element.id, next.x, next.y);
        }
      } else if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) <= 4) {
        setPicked(press.id);
        onSelect?.(press.id);
      }
      drag = null;
      press = null;
    };

    const onLeave = () => {
      current.hover.visible = false;
      setTip(null);
    };

    const canvas = renderer.domElement;
    // Capture phase so a drag can switch the orbit controls off before they react.
    canvas.addEventListener("pointerdown", onDown, true);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointerleave", onLeave);

    renderer.setAnimationLoop((time) => {
      if (current.flight) {
        camera.position.lerp(current.flight.position, 0.12);
        controls.target.lerp(current.flight.target, 0.12);
        if (camera.position.distanceTo(current.flight.position) < 0.3) current.flight = null;
      }
      controls.update();
      current.built?.animate(time / 1000, camera);
      renderer.render(scene, camera);
    });

    return () => {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      controls.dispose();
      current.built?.dispose();
      current.hover.dispose();
      current.selection.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      stage.current = null;
    };
  }, []);

  const occupancyKey = JSON.stringify([occupancy ?? null, slots ?? null, props.target ?? null]);
  const highlightKey = JSON.stringify(props.highlight ?? []);
  useEffect(() => {
    const current = stage.current;
    if (!current) return;
    if (current.built) {
      current.scene.remove(current.built.root);
      current.built.dispose();
    }
    current.built = buildScene(layout, occupancy, slots, props.target);
    current.scene.add(current.built.root);
    current.hover.visible = false;
    // occupancy is compared by value, as callers build a new object on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, occupancyKey]);

  useEffect(() => {
    const current = stage.current;
    if (!current) return;
    const group = activeId ? current.built?.elements.get(activeId) : undefined;
    current.selection.visible = Boolean(group);
    if (group) meshBounds(group, current.selection.box);
  }, [activeId, layout, occupancyKey]);

  // A red pin over every rack asked for.
  useEffect(() => {
    const current = stage.current;
    if (!current?.built) return;
    const wanted = new Set<string>(JSON.parse(highlightKey));
    const geometry = new THREE.ConeGeometry(1.4, 3.6, 16);
    const material = new THREE.MeshBasicMaterial({ color: "#e11d48" });
    const marks = new THREE.Group();
    for (const element of layout.elements) {
      const group = wanted.has(element.label) ? current.built.elements.get(element.id) : undefined;
      if (!group) continue;
      const bounds = meshBounds(group, new THREE.Box3());
      const pin = new THREE.Mesh(geometry, material);
      pin.rotation.x = Math.PI;
      pin.position.copy(bounds.getCenter(new THREE.Vector3()));
      pin.position.y = bounds.max.y + 7;
      marks.add(pin, new THREE.Box3Helper(bounds, "#e11d48"));
    }
    current.scene.add(marks);
    return () => {
      current.scene.remove(marks);
      marks.children.forEach((c) => c instanceof THREE.Box3Helper && c.dispose());
      geometry.dispose();
      material.dispose();
    };
  }, [highlightKey, layout, occupancyKey]);

  // Glides to the rack once; later data refreshes leave the camera where the person put it.
  useEffect(() => {
    const current = stage.current;
    const element = layout.elements.find((e) => e.label === props.zoomTo);
    const group = element && current?.built?.elements.get(element.id);
    if (!current || !group) return;
    const bounds = meshBounds(group, new THREE.Box3());
    const size = bounds.getSize(new THREE.Vector3());
    const bin = group.getObjectByName("target");
    group.updateWorldMatrix(true, true);
    const target = bin
      ? bin.getWorldPosition(new THREE.Vector3())
      : bounds.getCenter(new THREE.Vector3());
    // Looked at from the long side and fairly low, so the shelves do not hide each other,
    // and from whichever side faces the middle of the floor, so no wall is in the way.
    const direction =
      size.x >= size.z
        ? new THREE.Vector3(0.3, 0.55, target.z > 0 ? -1 : 1)
        : new THREE.Vector3(target.x > 0 ? -1 : 1, 0.55, 0.3);
    direction.normalize();
    // Far enough to show the whole rack around the bin, even on a narrow phone screen.
    const distance = Math.max(30, size.length() * 1.6) / Math.min(1, current.camera.aspect);
    current.flight = { target, position: target.clone().addScaledVector(direction, distance) };
    // Only when asked for a different rack or bin: a data refresh must not move the camera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.zoomTo, props.target]);

  useEffect(() => {
    if (stage.current) stage.current.controls.autoRotate = spin;
  }, [spin]);

  function flyTo(kind: "angle" | "top") {
    const current = stage.current;
    if (current) current.flight = viewpoint(layout, kind, current.camera.aspect);
    setSpin(false);
  }

  function focus(element: LayoutElement) {
    const current = stage.current;
    const group = current?.built?.elements.get(element.id);
    if (!current || !group) return;
    const bounds = meshBounds(group, new THREE.Box3());
    const target = bounds.getCenter(new THREE.Vector3());
    const size = Math.max(14, bounds.getSize(new THREE.Vector3()).length() * 1.4);
    const direction = current.camera.position.clone().sub(current.controls.target).normalize();
    current.flight = { target, position: target.clone().addScaledVector(direction, size) };
    setSpin(false);
  }

  function details(element: LayoutElement) {
    const used = isStorage(element.type) ? occupancy?.[element.label] : undefined;
    return (
      <>
        <div className="flex items-center gap-1.5 font-semibold text-slate-900">
          <span
            className="h-2.5 w-2.5 rounded-sm"
            style={{ background: ELEMENT_STYLES[element.type].stroke }}
          />
          {element.name || element.label}
        </div>
        <div className="text-slate-500">{ELEMENT_STYLES[element.type].label}</div>
        {isStorage(element.type) && (
          <div className="tabular-nums text-slate-700">
            {element.shelves} shelves × {element.bins} = {element.shelves * element.bins} bins
          </div>
        )}
        {used !== undefined && (
          <div className="mt-1 w-32">
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
              <div
                className={used >= 90 ? "h-full bg-red-500" : "h-full bg-emerald-500"}
                style={{ width: `${used}%` }}
              />
            </div>
            <div className="tabular-nums text-slate-700">{used}% full</div>
          </div>
        )}
      </>
    );
  }

  if (failed) {
    return (
      <p className="rounded-md border bg-slate-50 p-4 text-xs text-slate-600">
        3D view needs WebGL, which this browser has turned off. Use the 2D map.
      </p>
    );
  }

  return (
    <div ref={frame} className="relative overflow-hidden rounded-lg border bg-slate-100">
      <div
        ref={mount}
        className="h-[min(70vh,560px)] min-h-[320px] w-full [:fullscreen_&]:h-screen"
        role="img"
        aria-label="Interactive 3D view of the warehouse"
      />

      <div className="absolute left-2 top-2 flex flex-wrap gap-1.5">
        <Button type="button" size="sm" variant="secondary" onClick={() => flyTo("angle")}>
          <Box className="h-3.5 w-3.5" />
          Angle
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={() => flyTo("top")}>
          <Grid2x2 className="h-3.5 w-3.5" />
          Top
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={() => setSpin((s) => !s)}>
          {spin ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {spin ? "Stop tour" : "Tour"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          aria-label="Full screen"
          onClick={() =>
            void (document.fullscreenElement
              ? document.exitFullscreen()
              : frame.current?.requestFullscreen())
          }
        >
          <Expand className="h-3.5 w-3.5" />
        </Button>
      </div>

      {active && (
        <div className="absolute right-2 top-2 space-y-1 rounded-md border bg-white/95 p-2.5 text-[11px] shadow-sm">
          {details(active)}
          <Button type="button" size="sm" variant="outline" onClick={() => focus(active)}>
            Zoom to it
          </Button>
        </div>
      )}

      {tip && hovered && hovered.id !== activeId && (
        <div
          className="pointer-events-none absolute z-10 rounded-md border bg-white/95 p-2 text-[11px] shadow-md"
          style={{ left: tip.x + 14, top: tip.y + 14 }}
        >
          {details(hovered)}
        </div>
      )}

      <p className="pointer-events-none absolute bottom-1.5 left-2 rounded bg-white/80 px-1.5 text-[10px] text-slate-600">
        Drag: rotate • Scroll: zoom • Right-drag: pan • Click: details
        {onMove ? " • Drag the selected item to move it" : ""}
      </p>
    </div>
  );
}

/** Bounds of an element's solid parts, without its floating label, for outlines and framing. */
function meshBounds(group: THREE.Group, bounds: THREE.Box3): THREE.Box3 {
  bounds.makeEmpty();
  group.updateWorldMatrix(true, true);
  group.traverse((node) => {
    if (node instanceof THREE.Mesh) bounds.expandByObject(node);
  });
  return bounds;
}
