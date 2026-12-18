import * as THREE from "three";
import { footprint, floorDepth, nearestWall, SCENE_WIDTH, type Footprint } from "./floor-3d";
import { isStorage, type LayoutElement, type WarehouseLayout } from "./warehouse-layout";

/** Builds the warehouse meshes. Each element is a group tagged with `userData.elementId`. */

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const DRUM = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
const WHEEL = new THREE.CylinderGeometry(0.5, 0.5, 0.4, 16);

export interface BuiltScene {
  root: THREE.Group;
  elements: Map<string, THREE.Group>;
  /** Advances looping animation such as boxes riding a conveyor. */
  animate: (seconds: number) => void;
  dispose: () => void;
}

/** A zone name without its number, so "Work Cell 1" and "Work Cell 2" count as repeats. */
const stem = (e: LayoutElement) => (e.name ?? "").replace(/\s*\d+$/, "");

export function buildScene(
  layout: WarehouseLayout,
  occupancy?: Record<string, number>
): BuiltScene {
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const disposables: Array<{ dispose: () => void }> = [];
  const movers: Array<(t: number) => void> = [];

  function material(color: string, opacity = 1) {
    const key = `${color}-${opacity}`;
    let m = materials.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.75,
        metalness: 0.05,
        transparent: opacity < 1,
        opacity,
        depthWrite: opacity >= 1,
      });
      materials.set(key, m);
    }
    return m;
  }

  /** A box whose base sits at height y. */
  function box(
    parent: THREE.Object3D,
    [w, h, d]: [number, number, number],
    [x, y, z]: [number, number, number],
    color: string,
    opacity = 1,
    geometry: THREE.BufferGeometry = UNIT_BOX
  ) {
    const mesh = new THREE.Mesh(geometry, material(color, opacity));
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = opacity >= 1 && h > 0.2;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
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
    const spriteMaterial = new THREE.SpriteMaterial({ map: texture, depthTest: false });
    disposables.push(texture, spriteMaterial);
    const sprite = new THREE.Sprite(spriteMaterial);
    sprite.scale.set((canvas.width / 34) * scale, 2 * scale, 1);
    sprite.position.y = height;
    sprite.renderOrder = 10;
    // Labels float above things; they must not block hovering or clicking them.
    sprite.raycast = () => {};
    return sprite;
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
      }
    }
    for (let level = 0; level < levels; level++) {
      const y = level * levelHeight + 0.25;
      box(inner, [length, 0.14, side], [0, y, 0], "#cbd5e1");
      for (const z of [-side / 2, side / 2]) {
        box(inner, [length, 0.26, 0.14], [0, y - 0.1, z], "#f97316");
      }
    }

    const used = occupancy ? (occupancy[e.label] ?? 0) : null;
    const slots = levels * bays;
    const filled = used === null ? slots : Math.ceil((used / 100) * slots);
    const cardboard = ["#c8955a", "#b9824a", "#d6a96e"];
    const slotWidth = length / bays;
    for (let i = 0; i < filled; i++) {
      const bay = i % bays;
      const level = Math.floor(i / bays);
      const seed = (bay * 7 + level * 13) % 5;
      // Without real stock data, leave a few gaps so the racks look in use.
      if (used === null && seed === 0) continue;
      const x = -length / 2 + slotWidth * (bay + 0.5);
      const y = level * levelHeight + 0.39;
      if (e.type === "hazmat") {
        const size = Math.min(slotWidth, side) * 0.55;
        box(inner, [size, 1.4, size], [x, y, 0], seed % 2 ? "#dc2626" : "#2563eb", 1, DRUM);
      } else {
        const size: [number, number, number] = [
          slotWidth * 0.72,
          1.05 + seed * 0.12,
          side * 0.72,
        ];
        box(inner, size, [x, y, 0], cardboard[seed % 3]!);
        box(inner, [size[0] * 0.14, 0.03, size[2] * 1.01], [x, y + size[1], 0], "#f5deb3");
      }
    }

    if (e.type === "high_value") {
      box(inner, [length + 0.6, height + 0.6, side + 0.6], [0, 0, 0], "#a78bfa", 0.18);
    }
    return height + 0.5;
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
      box(g, [size, 0.18, size], [x, 0.22, z], "#a16207");
      for (const d of [-0.4, 0, 0.4]) {
        box(g, [size * 0.14, 0.22, size], [x + d * size, 0, z], "#854d0e");
      }
      if (i >= loaded) continue;
      const stack = 1 + ((i * 3) % 3 === 0 ? 1 : 0);
      for (let s = 0; s < stack; s++) {
        box(g, [size * 0.84, 1.1, size * 0.84], [x, 0.4 + s * 1.14, z], s ? "#d6a96e" : "#c8955a");
      }
    }
    box(g, [f.width, 0.05, f.depth], [0, 0, 0], "#fb923c", 0.3);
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
    return 7;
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
      box(part, [length + belt, 0.25, belt], [0, 1.4, 0], "#475569");
      for (const z of [-belt / 2, belt / 2]) {
        box(part, [length + belt, 0.35, 0.14], [0, 1.55, z], "#94a3b8");
      }
      for (let x = -length / 2; x <= length / 2; x += 4) {
        box(part, [0.25, 1.4, belt * 0.8], [x, 0, 0], "#64748b");
      }
    }

    const total = segments.reduce((sum, s) => sum + s.length, 0);
    const count = Math.max(2, Math.min(14, Math.round(total / 7)));
    for (let i = 0; i < count; i++) {
      const parcel = box(g, [belt * 0.55, 0.8, belt * 0.55], [0, 1.65, 0], "#c8955a");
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

  /** Dock door with a truck backed up to it from outside the nearest wall. */
  function dock(g: THREE.Group, e: LayoutElement, f: Footprint) {
    const wall = nearestWall(e);
    const turn = { north: 0, south: Math.PI, west: Math.PI / 2, east: -Math.PI / 2 }[wall];
    const sideways = wall === "west" || wall === "east";
    const width = sideways ? f.depth : f.width;
    const inset = (sideways ? f.width : f.depth) / 2;

    // Local frame: the wall is at z = -inset and "outside" is further negative.
    const inner = new THREE.Group();
    inner.rotation.y = turn;
    g.add(inner);
    box(inner, [width, 0.35, inset * 2], [0, 0, 0], "#64748b");
    for (const x of [-width / 2, width / 2]) {
      box(inner, [0.45, 6, 0.45], [x, 0, -inset], "#334155");
    }
    box(inner, [width + 0.45, 0.6, 0.5], [0, 6, -inset], "#334155");
    box(inner, [width - 0.5, 1.6, 0.15], [0, 4.4, -inset], "#94a3b8");

    const truckWidth = Math.min(5, width * 0.85);
    const back = -inset - 0.8;
    box(inner, [truckWidth, 4, 8], [0, 1.3, back - 4], "#f8fafc");
    box(inner, [truckWidth, 2.8, 2.8], [0, 0.9, back - 9.6], "#2563eb");
    box(inner, [truckWidth * 0.86, 1, 0.1], [0, 2.4, back - 11.05], "#bae6fd");
    for (const z of [back - 1.4, back - 3.2, back - 9.8]) {
      for (const x of [-truckWidth / 2, truckWidth / 2]) {
        const wheel = box(inner, [1.6, 1, 1.6], [x, 0.3, z], "#0f172a", 1, WHEEL);
        wheel.rotation.z = Math.PI / 2;
      }
    }
    return 7;
  }

  function office(g: THREE.Group, f: Footprint) {
    const h = 5;
    const hw = f.width / 2;
    const hd = f.depth / 2;
    box(g, [f.width, 0.2, f.depth], [0, 0, 0], "#e7e5e4");
    for (const z of [-hd, hd]) {
      box(g, [f.width, 1.6, 0.3], [0, 0, z], "#a8a29e");
      box(g, [f.width, h - 1.6, 0.15], [0, 1.6, z], "#bae6fd", 0.3);
    }
    for (const x of [-hw, hw]) {
      box(g, [0.3, 1.6, f.depth], [x, 0, 0], "#a8a29e");
      box(g, [0.15, h - 1.6, f.depth], [x, 1.6, 0], "#bae6fd", 0.3);
    }
    const desks = Math.max(1, Math.min(3, Math.floor(f.width / 6)));
    for (let i = 0; i < desks; i++) {
      const x = -hw + (f.width / desks) * (i + 0.5);
      box(g, [2.6, 0.2, 1.4], [x, 1.3, 0], "#92400e");
      box(g, [0.2, 1.3, 1.2], [x - 1, 0, 0], "#78716c");
      box(g, [0.2, 1.3, 1.2], [x + 1, 0, 0], "#78716c");
      box(g, [0.9, 0.7, 0.12], [x, 1.5, -0.3], "#0f172a");
      box(g, [1, 1, 1], [x, 0, 1.6], "#1e293b");
    }
    return h + 0.3;
  }

  function entrance(g: THREE.Group, f: Footprint) {
    const alongZ = f.depth >= f.width;
    const span = Math.max(3, alongZ ? f.depth : f.width);
    for (const d of [-span / 2, span / 2]) {
      box(g, [0.4, 4.5, 0.4], alongZ ? [0, 0, d] : [d, 0, 0], "#16a34a");
    }
    box(g, alongZ ? [0.4, 0.5, span] : [span, 0.5, 0.4], [0, 4.5, 0], "#16a34a");
    return 5.2;
  }

  /** Painted floor markings: lanes and zones. */
  function marking(g: THREE.Group, e: LayoutElement, f: Footprint) {
    if (e.type === "lane") {
      box(g, [f.width, 0.06, f.depth], [0, 0.02, 0], "#3b82f6");
      return 0.5;
    }
    box(g, [f.width, 0.04, f.depth], [0, 0, 0], "#fde047", 0.28);
    const edge = 0.35;
    for (const z of [-f.depth / 2, f.depth / 2]) {
      box(g, [f.width, 0.07, edge], [0, 0, z], "#eab308");
    }
    for (const x of [-f.width / 2, f.width / 2]) {
      box(g, [edge, 0.07, f.depth], [x, 0, 0], "#eab308");
    }
    return 0.6;
  }

  const root = new THREE.Group();
  const elements = new Map<string, THREE.Group>();
  const depth = floorDepth(layout);

  box(root, [SCENE_WIDTH + 3, 1, depth + 3], [0, -1.02, 0], "#d6d3d1");
  const grid = new THREE.GridHelper(SCENE_WIDTH, 20, "#d6d3d1", "#e7e5e4");
  grid.scale.z = depth / SCENE_WIDTH;
  grid.position.y = 0.005;
  disposables.push(grid.geometry, grid.material as THREE.Material);
  root.add(grid);

  // Low walls, so the inside stays visible from any angle.
  for (const z of [-depth / 2 - 1, depth / 2 + 1]) {
    box(root, [SCENE_WIDTH + 3, 2.2, 0.6], [0, -0.02, z], "#94a3b8", 0.55);
  }
  for (const x of [-SCENE_WIDTH / 2 - 1, SCENE_WIDTH / 2 + 1]) {
    box(root, [0.6, 2.2, depth + 3], [x, -0.02, 0], "#94a3b8", 0.55);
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
      case "lane":
      case "area":
        height = marking(g, e, f);
        break;
      default:
        height = rack(g, e, f);
    }

    g.userData.height = height;
    // Repeated zone names ("Work Cell" x 7) would bury the map; hovering still shows them.
    const repeated =
      e.type === "area" && layout.elements.filter((o) => stem(o) === stem(e)).length > 1;
    if (e.type !== "lane" && e.type !== "conveyor" && !repeated) {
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
    animate: (t) => movers.forEach((move) => move(t)),
    dispose: () => {
      materials.forEach((m) => m.dispose());
      disposables.forEach((d) => d.dispose());
    },
  };
}
