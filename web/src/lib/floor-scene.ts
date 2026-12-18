import * as THREE from "three";
import { footprint, floorDepth, nearestWall, SCENE_WIDTH, type Footprint } from "./floor-3d";
import { isStorage, type LayoutElement, type WarehouseLayout } from "./warehouse-layout";
import type { ShelfSlot } from "./shelf-slots";

/** Builds the warehouse meshes. Each element is a group tagged with `userData.elementId`. */

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const DRUM = new THREE.CylinderGeometry(0.5, 0.5, 1, 18);
const WHEEL = new THREE.CylinderGeometry(0.5, 0.5, 0.4, 18);
const BALL = new THREE.SphereGeometry(0.5, 16, 12);
const CONE = new THREE.ConeGeometry(0.5, 1, 14);

const WALL_HEIGHT = 7;
const SIDES = ["north", "south", "west", "east"] as const;
type Side = (typeof SIDES)[number];
type Triple = [number, number, number];

export interface BuiltScene {
  root: THREE.Group;
  elements: Map<string, THREE.Group>;
  /** Advances looping animation and lowers the walls that would block the camera. */
  animate: (seconds: number, camera: THREE.Camera) => void;
  dispose: () => void;
}

/** A zone name without its number, so "Work Cell 1" and "Work Cell 2" count as repeats. */
const stem = (e: LayoutElement) => (e.name ?? "").replace(/\s*\d+$/, "");

export function buildScene(
  layout: WarehouseLayout,
  occupancy?: Record<string, number>,
  stock?: Record<string, ShelfSlot[]>,
  /** Code of the one bin to mark. */
  target?: string
): BuiltScene {
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const disposables: Array<{ dispose: () => void }> = [];
  const movers: Array<(t: number) => void> = [];

  function material(color: string, opacity = 1, map?: THREE.Texture) {
    const key = `${color}-${opacity}-${map?.uuid ?? ""}`;
    let m = materials.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.72,
        metalness: 0.08,
        transparent: opacity < 1,
        opacity,
        depthWrite: opacity >= 1,
        ...(map ? { map } : {}),
      });
      materials.set(key, m);
    }
    return m;
  }

  /** A texture painted on a 2D canvas, so the scene needs no image files. */
  function painted(
    size: number,
    paint: (context: CanvasRenderingContext2D, size: number) => void,
    repeat?: [number, number]
  ) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    paint(canvas.getContext("2d")!, size);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    if (repeat) {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(...repeat);
    }
    disposables.push(texture);
    return texture;
  }

  const cardboard = painted(128, (c, s) => {
    c.fillStyle = "#c69157";
    c.fillRect(0, 0, s, s);
    c.strokeStyle = "#8a5a2b";
    c.lineWidth = 6;
    c.strokeRect(0, 0, s, s);
    c.fillStyle = "#e8cf9f";
    c.fillRect(s * 0.42, 0, s * 0.16, s);
    c.fillStyle = "#fff";
    c.fillRect(s * 0.1, s * 0.58, s * 0.26, s * 0.24);
    c.fillStyle = "#111827";
    for (let i = 0; i < 7; i++) {
      c.fillRect(s * (0.12 + i * 0.033), s * 0.68, i % 3 ? 2 : 4, s * 0.11);
    }
  });

  function stripes(a: string, b: string, repeat: [number, number]) {
    return painted(
      64,
      (c, s) => {
        c.fillStyle = a;
        c.fillRect(0, 0, s, s);
        c.strokeStyle = b;
        c.lineWidth = s * 0.25;
        for (let x = -s; x <= s * 2; x += s / 2) {
          c.beginPath();
          c.moveTo(x, 0);
          c.lineTo(x - s, s);
          c.stroke();
        }
      },
      repeat
    );
  }

  /** A box whose base sits at height y. */
  function box(
    parent: THREE.Object3D,
    [w, h, d]: Triple,
    [x, y, z]: Triple,
    color: string,
    opacity = 1,
    geometry: THREE.BufferGeometry = UNIT_BOX,
    map?: THREE.Texture
  ) {
    const mesh = new THREE.Mesh(geometry, material(color, opacity, map));
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = opacity >= 1 && h > 0.2;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  const carton = (parent: THREE.Object3D, size: Triple, at: Triple, tint = "#ffffff") =>
    box(parent, size, at, tint, 1, UNIT_BOX, cardboard);

  /** A wheel lying on its axle along x. */
  function wheel(parent: THREE.Object3D, size: number, [x, y, z]: Triple) {
    for (const [diameter, width, colour] of [
      [size, size * 0.6, "#111827"],
      [size * 0.45, size * 0.66, "#cbd5e1"],
    ] as const) {
      const disc = box(parent, [diameter, width, diameter], [x, y, z], colour, 1, WHEEL);
      disc.rotation.z = Math.PI / 2;
      disc.position.y = y + size / 2;
    }
  }

  function label(text: string, height: number, scale = 1) {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d")!;
    const font = "600 44px system-ui, sans-serif";
    context.font = font;
    canvas.width = Math.ceil(context.measureText(text).width) + 36;
    canvas.height = 68;
    context.fillStyle = "rgba(15,23,42,0.82)";
    context.roundRect(0, 0, canvas.width, canvas.height, 18);
    context.fill();
    context.font = font;
    context.fillStyle = "#fff";
    context.textBaseline = "middle";
    context.fillText(text, 18, 36);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const spriteMaterial = new THREE.SpriteMaterial({
      map: texture,
      depthTest: false,
      toneMapped: false,
    });
    disposables.push(texture, spriteMaterial);
    const sprite = new THREE.Sprite(spriteMaterial);
    sprite.scale.set((canvas.width / 34) * scale, 2 * scale, 1);
    sprite.position.y = height;
    sprite.renderOrder = 10;
    // Labels float above things; they must not block hovering or clicking them.
    sprite.raycast = () => {};
    return sprite;
  }

  /** One block per filled shelf position: green once checked in, see-through while waiting. */
  function slotCargo(g: THREE.Object3D, slot: ShelfSlot, size: Triple, at: Triple) {
    if (slot.checked) box(g, size, at, "#22c55e");
    else if (slot.waiting) box(g, size, at, "#f59e0b", 0.45);
    else if (slot.loose) carton(g, size, at);
  }

  /** A red frame and tag around one bin, drawn over everything so shelves cannot hide it. */
  function marker(g: THREE.Object3D, slot: ShelfSlot, size: Triple, at: Triple) {
    const group = new THREE.Group();
    group.name = "target";
    group.position.set(at[0], at[1] + size[1] / 2, at[2]);
    const cube = new THREE.BoxGeometry(size[0] * 1.15, size[1] * 1.15, size[2] * 1.15);
    const edges = new THREE.EdgesGeometry(cube);
    const line = new THREE.LineBasicMaterial({ color: "#e11d48", depthTest: false });
    const fill = new THREE.MeshBasicMaterial({
      color: "#e11d48",
      transparent: true,
      opacity: 0.35,
      depthTest: false,
    });
    disposables.push(cube, edges, line, fill);
    const solid = new THREE.Mesh(cube, fill);
    const frame = new THREE.LineSegments(edges, line);
    solid.renderOrder = frame.renderOrder = 9;
    // Clicking it should still pick the rack behind.
    solid.raycast = frame.raycast = () => {};
    group.add(solid, frame, label(`S${slot.shelf} · B${slot.bin}`, size[1] / 2 + 1.3, 0.8));
    g.add(group);
  }

  /** Shelving along the longer side, with cargo in as many slots as the rack is full. */
  function rack(g: THREE.Group, e: LayoutElement, f: Footprint) {
    const alongZ = f.depth >= f.width;
    const length = alongZ ? f.depth : f.width;
    const side = alongZ ? f.width : f.depth;
    const levels = Math.min(e.shelves, 8);
    const bays = Math.min(e.bins, 20);
    const levelHeight = 2.1;
    const height = levels * levelHeight;
    const post = e.type === "hazmat" ? "#eab308" : e.type === "high_value" ? "#7c3aed" : "#1d4ed8";

    const inner = new THREE.Group();
    if (alongZ) inner.rotation.y = Math.PI / 2;
    g.add(inner);

    for (let i = 0; i <= bays; i++) {
      const x = -length / 2 + (length * i) / bays;
      for (const z of [-side / 2, side / 2]) {
        box(inner, [0.22, height + 0.5, 0.22], [x, 0, z], post);
        box(inner, [0.5, 0.12, 0.5], [x, 0, z], "#334155");
      }
    }
    // Diagonal bracing on the two end frames, and a guard against forklifts.
    for (const x of [-length / 2, length / 2]) {
      const span = Math.hypot(side, levelHeight);
      for (let level = 0; level < levels; level++) {
        const brace = box(inner, [0.1, 0.1, span], [x, 0, 0], post);
        brace.position.y = level * levelHeight + levelHeight / 2 + 0.25;
        brace.rotation.x = Math.atan2(levelHeight, side) * (level % 2 ? 1 : -1);
      }
      box(inner, [0.35, 0.9, side + 0.5], [x + Math.sign(x) * 0.45, 0, 0], "#facc15");
    }
    for (let level = 0; level < levels; level++) {
      const y = level * levelHeight + 0.25;
      box(inner, [length, 0.14, side], [0, y, 0], "#cbd5e1");
      for (const z of [-side / 2, side / 2]) {
        box(inner, [length, 0.26, 0.14], [0, y - 0.1, z], "#f97316");
        for (let i = 0; i < bays; i++) {
          const x = -length / 2 + (length * (i + 0.5)) / bays;
          box(inner, [0.6, 0.18, 0.04], [x, y - 0.06, z + Math.sign(z) * 0.09], "#f8fafc");
        }
      }
    }

    const used = occupancy ? (occupancy[e.label] ?? 0) : null;
    const slots = levels * bays;
    const filled = used === null ? slots : Math.ceil((used / 100) * slots);
    const tints = ["#ffffff", "#e7d3b5", "#fff4e0"];
    const slotWidth = length / bays;
    // With real stock known, each bin is drawn in its own place instead of by percentage.
    const real = stock?.[e.label];
    for (const slot of real ?? []) {
      if (slot.shelf > levels || slot.bin > bays) continue;
      const x = -length / 2 + slotWidth * (slot.bin - 0.5);
      const y = (slot.shelf - 1) * levelHeight + 0.39;
      const size: Triple = [slotWidth * 0.74, 1.3, side * 0.74];
      slotCargo(inner, slot, size, [x, y, 0]);
      if (slot.code === target) marker(inner, slot, size, [x, y, 0]);
    }
    for (let i = 0; i < (real ? 0 : filled); i++) {
      const bay = i % bays;
      const level = Math.floor(i / bays);
      const seed = (bay * 7 + level * 13) % 5;
      // Without real stock data, leave a few gaps so the racks look in use.
      if (used === null && seed === 0) continue;
      const x = -length / 2 + slotWidth * (bay + 0.5);
      const y = level * levelHeight + 0.39;
      if (e.type === "hazmat") {
        const size = Math.min(slotWidth, side) * 0.55;
        const colour = seed % 2 ? "#dc2626" : "#2563eb";
        box(inner, [size, 1.4, size], [x, y, 0], colour, 1, DRUM);
        box(inner, [size * 1.05, 0.1, size * 1.05], [x, y + 0.45, 0], "#e5e7eb", 1, DRUM);
      } else if (seed > 2) {
        // Two smaller cartons side by side.
        for (const dx of [-0.2, 0.2]) {
          const size: Triple = [slotWidth * 0.36, 0.95, side * 0.7];
          carton(inner, size, [x + dx * slotWidth, y, 0], tints[1]);
        }
      } else {
        const size: Triple = [slotWidth * 0.74, 1.05 + seed * 0.18, side * 0.74];
        carton(inner, size, [x, y, 0], tints[seed]);
      }
    }

    if (e.type === "high_value") {
      box(inner, [length + 0.6, height + 0.6, side + 0.6], [0, 0, 0], "#a78bfa", 0.18);
    }
    return height + 0.5;
  }

  function woodenPallet(g: THREE.Object3D, x: number, z: number, size: number) {
    for (const d of [-0.42, 0, 0.42]) {
      box(g, [size * 0.14, 0.2, size], [x + d * size, 0.06, z], "#854d0e");
    }
    for (let i = 0; i < 5; i++) {
      box(g, [size, 0.08, size * 0.15], [x, 0.26, z + (i / 4 - 0.5) * size * 0.85], "#b7791f");
    }
  }

  function pallets(g: THREE.Group, e: LayoutElement, f: Footprint) {
    const alongZ = f.depth >= f.width;
    const length = alongZ ? f.depth : f.width;
    const side = alongZ ? f.width : f.depth;
    const count = Math.min(e.bins, 20);
    const step = length / count;
    const size = Math.min(step, side) * 0.82;
    const used = occupancy ? (occupancy[e.label] ?? 0) : null;
    const loaded = used === null ? count : Math.ceil((used / 100) * count);

    for (let i = 0; i < count; i++) {
      const offset = -length / 2 + step * (i + 0.5);
      const [x, z] = alongZ ? [0, offset] : [offset, 0];
      woodenPallet(g, x, z, size);
      const real = stock?.[e.label];
      if (real) {
        for (const slot of real.filter((r) => r.bin === i + 1)) {
          const y = 0.34 + (slot.shelf - 1) * 0.9;
          const cargo: Triple = [size * 0.84, 0.85, size * 0.84];
          slotCargo(g, slot, cargo, [x, y, z]);
          if (slot.code === target) marker(g, slot, cargo, [x, y, z]);
        }
        continue;
      }
      if (i >= loaded) continue;
      const half = size * 0.42;
      const layers = i % 3 === 0 ? 2 : 1;
      for (let s = 0; s < layers; s++) {
        for (const dx of [-0.21, 0.21]) {
          for (const dz of [-0.21, 0.21]) {
            const at: Triple = [x + dx * size, 0.34 + s * 0.87, z + dz * size];
            carton(g, [half * 0.96, 0.85, half * 0.96], at);
          }
        }
      }
    }
    box(g, [f.width, 0.05, f.depth], [0, 0, 0], "#fb923c", 0.28);
    return 2.8;
  }

  function cold(g: THREE.Group, f: Footprint) {
    box(g, [f.width, 6.5, f.depth], [0, 0, 0], "#e0f2fe");
    box(g, [f.width + 0.2, 0.5, f.depth + 0.2], [0, 6.5, 0], "#0891b2");
    const doors = Math.max(1, Math.round(f.width / 3.5));
    for (let i = 0; i < doors; i++) {
      const x = -f.width / 2 + (f.width / doors) * (i + 0.5);
      box(g, [(f.width / doors) * 0.8, 5, 0.12], [x, 0.4, f.depth / 2 + 0.04], "#7dd3fc");
      box(g, [0.18, 1.6, 0.2], [x + (f.width / doors) * 0.25, 2.2, f.depth / 2 + 0.14], "#334155");
    }
    // Cooling units on the roof.
    for (let i = 0; i < Math.max(1, Math.floor(f.width / 6)); i++) {
      const x = f.width < 6 ? 0 : -f.width / 2 + 3 + i * 6;
      box(g, [2.4, 0.9, Math.min(2.4, f.depth * 0.6)], [x, 7, 0], "#94a3b8");
      box(g, [1.3, 0.1, 1.3], [x, 7.9, 0], "#334155", 1, DRUM);
    }
    return 8.2;
  }

  /** A wide footprint is drawn as a loop of belts, a narrow one as a single belt. */
  function conveyor(g: THREE.Group, f: Footprint) {
    const belt = Math.min(2.2, f.width, f.depth);
    const isLoop = Math.min(f.width, f.depth) > belt * 2.5;
    const hx = (f.width - belt) / 2;
    const hz = (f.depth - belt) / 2;
    const alongX = f.width >= f.depth;
    const path: Array<[number, number]> = isLoop
      ? [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz], [-hx, -hz]]
      : alongX
        ? [[-f.width / 2, 0], [f.width / 2, 0]]
        : [[0, -f.depth / 2], [0, f.depth / 2]];

    const segments = path.slice(1).map((end, i) => {
      const start = path[i]!;
      const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
      return { start, end, length };
    });
    for (const { start, end, length } of segments) {
      const part = new THREE.Group();
      part.position.set((start[0] + end[0]) / 2, 0, (start[1] + end[1]) / 2);
      part.rotation.y = -Math.atan2(end[1] - start[1], end[0] - start[0]);
      g.add(part);
      box(part, [length + belt, 0.18, belt], [0, 1.4, 0], "#1f2937");
      for (const z of [-belt / 2, belt / 2]) {
        box(part, [length + belt, 0.4, 0.16], [0, 1.45, z], "#facc15");
      }
      for (let x = -length / 2; x <= length / 2; x += 0.9) {
        const roller = box(part, [0.28, belt * 0.92, 0.28], [x, 1.45, 0], "#9ca3af", 1, DRUM);
        roller.rotation.x = Math.PI / 2;
        roller.position.y = 1.58;
      }
      for (let x = -length / 2; x <= length / 2; x += 4) {
        for (const z of [-belt * 0.38, belt * 0.38]) {
          box(part, [0.22, 1.4, 0.22], [x, 0, z], "#64748b");
        }
      }
    }

    const total = segments.reduce((sum, s) => sum + s.length, 0);
    const count = Math.max(2, Math.min(16, Math.round(total / 6)));
    for (let i = 0; i < count; i++) {
      const parcel = carton(g, [belt * 0.55, 0.8, belt * 0.55], [0, 1.72, 0]);
      movers.push((t) => {
        let distance = (t * 3 + (total / count) * i) % total;
        for (const s of segments) {
          if (distance <= s.length) {
            const k = s.length ? distance / s.length : 0;
            parcel.position.x = s.start[0] + (s.end[0] - s.start[0]) * k;
            parcel.position.z = s.start[1] + (s.end[1] - s.start[1]) * k;
            return;
          }
          distance -= s.length;
        }
      });
    }
    return 2.8;
  }

  /** Dock door with leveller, bumpers, and a truck backed up from outside the nearest wall. */
  function dock(g: THREE.Group, e: LayoutElement, f: Footprint) {
    const wall = nearestWall(e);
    const turn = { north: 0, south: Math.PI, west: Math.PI / 2, east: -Math.PI / 2 }[wall];
    const sideways = wall === "west" || wall === "east";
    const width = sideways ? f.depth : f.width;
    const inset = (sideways ? f.width : f.depth) / 2;
    // Distance from the element's centre out to the building's wall.
    const gap = { north: e.y, south: 100 - e.y - e.h, west: e.x, east: 100 - e.x - e.w }[wall];
    const line = -(inset + (gap / 100) * (sideways ? SCENE_WIDTH : floorDepth(layout))) - 1;

    // Local frame: "outside" is further negative z.
    const inner = new THREE.Group();
    inner.rotation.y = turn;
    g.add(inner);
    box(inner, [width, 0.3, inset * 2], [0, 0, 0], "#6b7280");
    const kerb = stripes("#facc15", "#111827", [Math.max(1, width / 1.5), 1]);
    box(inner, [width, 0.04, 0.8], [0, 0.3, inset - 0.4], "#ffffff", 1, UNIT_BOX, kerb);
    for (const x of [-width / 2, width / 2]) {
      box(inner, [0.5, 6.2, 0.6], [x, 0, line], "#334155");
      box(inner, [0.45, 1.4, 0.45], [x, 0, inset], "#facc15", 1, DRUM);
    }
    box(inner, [width + 0.5, 0.9, 0.7], [0, 6.1, line], "#334155");
    // Rolled-up shutter and signal lamp.
    box(inner, [width - 0.5, 1.4, 0.3], [0, 4.7, line], "#cbd5e1");
    for (let i = 0; i < 4; i++) {
      box(inner, [width - 0.5, 0.06, 0.32], [0, 4.85 + i * 0.32, line], "#64748b");
    }
    box(inner, [0.35, 0.35, 0.35], [width / 2, 7.05, line], "#22c55e", 1, BALL);

    const tw = Math.min(5.2, width * 0.85);
    const back = line - 0.9;
    for (const x of [-tw / 2, tw / 2]) box(inner, [0.6, 0.9, 0.5], [x, 0.5, line - 0.45], "#111827");
    // Trailer, chassis and cab.
    box(inner, [tw, 4.2, 9], [0, 1.5, back - 4.5], "#f1f5f9");
    for (let i = 1; i < 6; i++) {
      for (const x of [-tw / 2, tw / 2]) {
        box(inner, [0.08, 4.2, 0.12], [x, 1.5, back - i * 1.5], "#cbd5e1");
      }
    }
    box(inner, [tw + 0.06, 0.45, 9.02], [0, 3.1, back - 4.5], "#2563eb");
    box(inner, [tw * 0.7, 0.45, 13], [0, 1, back - 6.3], "#1f2937");
    box(inner, [tw, 3.1, 3], [0, 1.3, back - 11], "#1d4ed8");
    box(inner, [tw * 0.88, 1.25, 0.1], [0, 2.85, back - 12.52], "#0c4a6e");
    for (const x of [-tw / 2, tw / 2]) {
      box(inner, [0.1, 1.1, 1.5], [x, 2.9, back - 11.3], "#0c4a6e");
      box(inner, [0.25, 0.7, 0.35], [x * 1.18, 2.9, back - 12.2], "#111827");
      box(inner, [0.6, 0.3, 0.12], [x * 0.7, 1.6, back - 12.52], "#fde68a");
    }
    for (const z of [back - 1.4, back - 3.3, back - 8.4, back - 11.4]) {
      for (const x of [-tw / 2, tw / 2]) wheel(inner, 1.7, [x, 0, z]);
    }
    return 7.6;
  }

  function office(g: THREE.Group, f: Footprint) {
    const h = 5;
    const hw = f.width / 2;
    const hd = f.depth / 2;
    box(g, [f.width, 0.2, f.depth], [0, 0, 0], "#d6c4a8");
    const mullions = Math.max(1, Math.round(f.width / 3));
    for (const z of [-hd, hd]) {
      box(g, [f.width, 1.6, 0.3], [0, 0, z], "#e7e5e4");
      box(g, [f.width, h - 1.8, 0.12], [0, 1.6, z], "#bae6fd", 0.28);
      box(g, [f.width, 0.2, 0.3], [0, h - 0.2, z], "#64748b");
      for (let i = 0; i <= mullions; i++) {
        box(g, [0.14, h - 1.6, 0.2], [-hw + (f.width * i) / mullions, 1.6, z], "#64748b");
      }
    }
    for (const x of [-hw, hw]) {
      box(g, [0.3, 1.6, f.depth], [x, 0, 0], "#e7e5e4");
      box(g, [0.12, h - 1.8, f.depth], [x, 1.6, 0], "#bae6fd", 0.28);
      box(g, [0.3, 0.2, f.depth], [x, h - 0.2, 0], "#64748b");
    }
    box(g, [1.8, 3.4, 0.12], [-hw + 1.6, 0, hd + 0.16], "#92400e");

    const desks = Math.max(1, Math.min(3, Math.floor(f.width / 6)));
    for (let i = 0; i < desks; i++) {
      const x = -hw + (f.width / desks) * (i + 0.5);
      box(g, [2.8, 0.16, 1.4], [x, 1.45, 0], "#92400e");
      for (const dx of [-1.25, 1.25]) box(g, [0.14, 1.45, 1.2], [x + dx, 0, 0], "#78716c");
      box(g, [1.1, 0.72, 0.08], [x, 1.82, -0.35], "#0f172a");
      box(g, [0.12, 0.2, 0.12], [x, 1.62, -0.35], "#334155");
      box(g, [0.9, 0.05, 0.35], [x, 1.62, 0.25], "#1f2937");
      box(g, [1, 0.2, 1], [x, 0.85, 1.5], "#1e3a8a");
      box(g, [1, 1.2, 0.18], [x, 1.05, 2], "#1e3a8a");
      box(g, [0.18, 0.85, 0.18], [x, 0, 1.5], "#111827");
    }
    // A plant and filing cabinets.
    box(g, [0.9, 0.8, 0.9], [hw - 0.8, 0.2, -hd + 0.8], "#b45309", 1, DRUM);
    box(g, [1.4, 1.6, 1.4], [hw - 0.8, 0.9, -hd + 0.8], "#15803d", 1, BALL);
    for (let i = 0; i < 3; i++) {
      box(g, [1.1, 2.6, 0.7], [-hw + 0.8 + i * 1.2, 0.2, -hd + 0.5], "#94a3b8");
    }
    return h + 0.3;
  }

  function entrance(g: THREE.Group, f: Footprint) {
    const alongZ = f.depth >= f.width;
    const span = Math.max(3, alongZ ? f.depth : f.width);
    for (const d of [-span / 2, span / 2]) {
      box(g, [0.45, 4.5, 0.45], alongZ ? [0, 0, d] : [d, 0, 0], "#15803d");
    }
    box(g, alongZ ? [0.45, 0.5, span] : [span, 0.5, 0.45], [0, 4.5, 0], "#15803d");
    box(g, alongZ ? [0.12, 0.8, 1.6] : [1.6, 0.8, 0.12], [0, 5, 0], "#22c55e");
    box(g, alongZ ? [2.2, 0.05, span] : [span, 0.05, 2.2], [0, 0, 0], "#22c55e", 0.5);
    return 6;
  }

  function forklift(g: THREE.Group, f: Footprint) {
    const inner = new THREE.Group();
    // Forks point along the longer side of the footprint.
    if (f.width > f.depth) inner.rotation.y = Math.PI / 2;
    g.add(inner);
    box(inner, [2.4, 1.3, 3], [0, 0.5, 0.4], "#eab308");
    box(inner, [2.4, 1.6, 0.9], [0, 0.5, 2.2], "#ca8a04");
    for (const x of [-1.05, 1.05]) {
      for (const z of [-0.6, 1.5]) box(inner, [0.14, 2.2, 0.14], [x, 1.8, z], "#111827");
    }
    box(inner, [2.4, 0.14, 2.4], [0, 4, 0.45], "#111827");
    box(inner, [0.9, 0.25, 0.9], [0, 1.8, 1], "#1f2937");
    box(inner, [0.9, 1, 0.2], [0, 2, 1.45], "#1f2937");
    box(inner, [0.5, 0.35, 0.5], [0, 4.14, 1.2], "#f97316", 1, BALL);
    for (const x of [-0.7, 0.7]) {
      box(inner, [0.22, 4.6, 0.22], [x, 0.2, -1.4], "#374151");
      box(inner, [0.3, 0.14, 2.6], [x * 0.75, 0.35, -2.8], "#4b5563");
    }
    box(inner, [1.8, 0.25, 0.2], [0, 2.4, -1.4], "#374151");
    woodenPallet(inner, 0, -2.9, 1.9);
    carton(inner, [1.5, 1.2, 1.4], [0, 0.55, -2.9]);
    for (const x of [-1.25, 1.25]) {
      wheel(inner, 1.3, [x, 0, -0.6]);
      wheel(inner, 1, [x, 0, 1.9]);
    }
    return 4.8;
  }

  function worker(g: THREE.Group) {
    for (const x of [-0.25, 0.25]) box(g, [0.34, 1.2, 0.34], [x, 0, 0], "#1e3a8a");
    box(g, [0.95, 1.25, 0.55], [0, 1.2, 0], "#84cc16");
    box(g, [0.97, 0.16, 0.57], [0, 1.75, 0], "#e5e7eb");
    for (const x of [-0.62, 0.62]) box(g, [0.24, 1.05, 0.24], [x, 1.3, 0], "#65a30d");
    box(g, [0.62, 0.62, 0.62], [0, 2.48, 0], "#d6a077", 1, BALL);
    box(g, [0.78, 0.45, 0.78], [0, 2.86, 0], "#facc15", 1, BALL);
    return 3.6;
  }

  function extinguisher(g: THREE.Group) {
    box(g, [0.9, 1.8, 0.9], [0, 0.2, 0], "#dc2626", 1, DRUM);
    box(g, [0.9, 0.55, 0.9], [0, 1.75, 0], "#dc2626", 1, BALL);
    box(g, [0.3, 0.35, 0.3], [0, 2.25, 0], "#111827");
    box(g, [0.7, 0.1, 0.14], [0.2, 2.55, 0], "#111827");
    box(g, [0.94, 0.5, 0.94], [0, 0.9, 0], "#f8fafc", 1, DRUM);
    box(g, [2, 0.05, 2], [0, 0, 0], "#dc2626", 0.45);
    return 3.2;
  }

  /** Painted floor markings: lanes and zones. */
  function marking(g: THREE.Group, e: LayoutElement, f: Footprint) {
    if (e.type === "lane") {
      const alongX = f.width >= f.depth;
      const length = alongX ? f.width : f.depth;
      const side = alongX ? f.depth : f.width;
      box(g, [f.width, 0.05, f.depth], [0, 0.01, 0], "#3b82f6", 0.85);
      // Centre dashes, on lanes wide enough to take them.
      for (let d = -length / 2 + 1.5; side > 1.6 && d < length / 2; d += 3) {
        const size: Triple = alongX ? [1.4, 0.03, 0.18] : [0.18, 0.03, 1.4];
        box(g, size, alongX ? [d, 0.06, 0] : [0, 0.06, d], "#f8fafc");
      }
      return 0.5;
    }

    const name = e.name ?? "";
    const tiles: [number, number] = [Math.max(1, f.width / 4), Math.max(1, f.depth / 4)];
    const hazard = /caution|danger/i.test(name)
      ? stripes("#facc15", "#111827", tiles)
      : /clear|no.?park|keep/i.test(name)
        ? stripes("#f8fafc", "#dc2626", tiles)
        : null;
    if (hazard) {
      box(g, [f.width, 0.05, f.depth], [0, 0, 0], "#ffffff", 1, UNIT_BOX, hazard);
      return 0.6;
    }
    if (/cross|walk|pedestrian/i.test(name)) {
      const alongX = f.width >= f.depth;
      const length = alongX ? f.width : f.depth;
      for (let d = -length / 2 + 0.6; d < length / 2; d += 2) {
        const size: Triple = alongX ? [1, 0.05, f.depth] : [f.width, 0.05, 1];
        box(g, size, alongX ? [d, 0, 0] : [0, 0, d], "#ffffff");
      }
      return 0.6;
    }
    box(g, [f.width, 0.04, f.depth], [0, 0, 0], "#fde047", 0.22);
    for (const z of [-f.depth / 2, f.depth / 2]) box(g, [f.width, 0.07, 0.35], [0, 0, z], "#eab308");
    for (const x of [-f.width / 2, f.width / 2]) box(g, [0.35, 0.07, f.depth], [x, 0, 0], "#eab308");
    return 0.6;
  }

  const root = new THREE.Group();
  const elements = new Map<string, THREE.Group>();
  const depth = floorDepth(layout);
  const halfW = SCENE_WIDTH / 2 + 1;
  const halfD = depth / 2 + 1;

  // Ground outside, truck apron and the building slab.
  box(root, [600, 0.5, 600], [0, -2, 0], "#a9bd8f");
  box(root, [SCENE_WIDTH + 36, 0.5, depth + 40], [0, -1.55, 0], "#6b7280");
  const concrete = painted(
    256,
    (c, s) => {
      c.fillStyle = "#cfcbc4";
      c.fillRect(0, 0, s, s);
      // Fixed pseudo-random speckle, identical on every rebuild.
      for (let i = 0; i < 2200; i++) {
        c.fillStyle = i % 2 ? "rgba(255,255,255,0.14)" : "rgba(60,55,48,0.09)";
        c.fillRect((i * 97.31) % s, (i * 57.77 + (i % 13) * 19) % s, 1 + (i % 3), 1 + (i % 2));
      }
      c.strokeStyle = "rgba(90,85,78,0.3)";
      c.lineWidth = 2;
      c.strokeRect(0, 0, s, s);
    },
    [SCENE_WIDTH / 10, depth / 10]
  );
  box(root, [halfW * 2, 1, halfD * 2], [0, -1.02, 0], "#ffffff", 1, UNIT_BOX, concrete);

  // Walls, with gaps for dock doors. A wall between the camera and the floor is lowered.
  const walls = new Map<Side, THREE.Group>();
  for (const side of SIDES) {
    const horizontal = side === "north" || side === "south";
    const length = (horizontal ? halfW : halfD) * 2;
    const at = (side === "north" || side === "west" ? -1 : 1) * (horizontal ? halfD : halfW);
    const gaps = layout.elements
      .filter((e) => e.type === "dock" && nearestWall(e) === side)
      .map((e) => {
        const f = footprint(layout, e);
        const centre = horizontal ? f.x : f.z;
        const half = (horizontal ? f.width : f.depth) / 2;
        return [centre - half, centre + half] as const;
      })
      .sort((a, b) => a[0] - b[0]);

    const wall = new THREE.Group();
    const piece = (from: number, to: number) => {
      if (to - from < 0.2) return;
      const mid = (from + to) / 2;
      const size = (h: number, t: number): Triple =>
        horizontal ? [to - from, h, t] : [t, h, to - from];
      const pos = (y: number): Triple => (horizontal ? [mid, y, at] : [at, y, mid]);
      box(wall, size(1.2, 0.8), pos(0), "#64748b");
      box(wall, size(WALL_HEIGHT - 1.2, 0.5), pos(1.2), "#e2e8f0");
      box(wall, size(1.1, 0.56), pos(3.9), "#7dd3fc");
      box(wall, size(0.45, 0.8), pos(WALL_HEIGHT), "#1d4ed8");
    };
    let from = -length / 2;
    for (const [start, end] of gaps) {
      piece(from, start);
      from = Math.max(from, end);
    }
    piece(from, length / 2);

    const columns = Math.max(2, Math.round(length / 16));
    for (let i = 0; i <= columns; i++) {
      const along = -length / 2 + (length * i) / columns;
      if (gaps.some(([a, b]) => along > a - 0.5 && along < b + 0.5)) continue;
      const pos: Triple = horizontal ? [along, 0, at] : [at, 0, along];
      box(wall, [1, WALL_HEIGHT + 0.5, 1], pos, "#475569");
      box(wall, [1.1, 1.4, 1.1], pos, "#facc15");
    }
    walls.set(side, wall);
    root.add(wall);
  }

  // Trees and parking lines around the building.
  for (let i = 0; i < 26; i++) {
    const x = (i % 2 ? 1 : -1) * (halfW + 24 + (i % 3) * 3);
    const z = (i / 26 - 0.5) * (depth + 36);
    box(root, [0.8, 2.4, 0.8], [x, -1.5, z], "#78350f", 1, DRUM);
    const crown: Triple = [4 + (i % 3), 4.5 + (i % 4), 4 + (i % 3)];
    box(root, crown, [x, 0.6, z], i % 3 ? "#3f6212" : "#4d7c0f", 1, CONE);
  }
  for (let x = -halfW; x <= halfW; x += 9) {
    for (const z of [-halfD - 17, halfD + 12]) {
      box(root, [0.25, 0.05, 6], [x, -1.04, z], "#e5e7eb");
    }
  }

  for (const e of layout.elements) {
    const f = footprint(layout, e);
    const g = new THREE.Group();
    g.position.set(f.x, 0, f.z);
    g.userData.elementId = e.id;

    let height: number;
    switch (e.type) {
      case "cold":
        height = cold(g, f);
        break;
      case "pallet":
        height = pallets(g, e, f);
        break;
      case "conveyor":
        height = conveyor(g, f);
        break;
      case "dock":
        height = dock(g, e, f);
        break;
      case "office":
        height = office(g, f);
        break;
      case "entrance":
        height = entrance(g, f);
        break;
      case "forklift":
        height = forklift(g, f);
        break;
      case "worker":
        height = worker(g);
        break;
      case "extinguisher":
        height = extinguisher(g);
        break;
      case "lane":
      case "area":
        height = marking(g, e, f);
        break;
      default:
        height = rack(g, e, f);
    }

    g.userData.height = height;
    // Small or repeated things would bury the map in labels; hovering still names them.
    const quiet =
      ["lane", "conveyor", "forklift", "worker", "extinguisher"].includes(e.type) ||
      (e.type === "area" && layout.elements.filter((o) => stem(o) === stem(e)).length > 1);
    if (!quiet) {
      const used = isStorage(e.type) ? occupancy?.[e.label] : undefined;
      const text = e.type === "area" ? (e.name ?? e.label) : e.label;
      g.add(
        label(
          used === undefined ? text : `${text} · ${used}%`,
          height + 1.4,
          e.type === "area" ? 0.75 : 1
        )
      );
    }
    elements.set(e.id, g);
    root.add(g);
  }

  return {
    root,
    elements,
    animate: (t, camera) => {
      movers.forEach((move) => move(t));
      const { x, z } = camera.position;
      const blocking: Record<Side, boolean> = {
        north: z < -halfD,
        south: z > halfD,
        west: x < -halfW,
        east: x > halfW,
      };
      for (const side of SIDES) walls.get(side)!.scale.y = blocking[side] ? 0.17 : 1;
    },
    dispose: () => {
      materials.forEach((m) => m.dispose());
      disposables.forEach((d) => d.dispose());
    },
  };
}
