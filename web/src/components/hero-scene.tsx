"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";

/** Made-up stock for the demo: where each product's carton stands in the scene. */
const ITEMS = [
  { name: "Cooking oil, 5 L", row: 3, bay: 1, level: 1 },
  { name: "Basmati rice, 25 kg", row: 2, bay: 3, level: 2 },
  { name: "Phone chargers", row: 3, bay: 4, level: 2 },
  { name: "Detergent, 1 kg", row: 1, bay: 0, level: 2 },
];

const ROWS = [-9, -3, 3, 9];
const BAYS = 5;
const LEVELS = 3;
const where = (item: (typeof ITEMS)[number]) => `Rack R${item.row + 1} · shelf ${item.level + 1}`;

interface Carton {
  mesh: THREE.Mesh;
  home: number;
  delay: number;
}

function buildScene(canvas: HTMLCanvasElement, label: HTMLElement, selected: { current: number }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog("#faf8f5", 46, 85);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);

  scene.add(new THREE.HemisphereLight("#ffffff", "#c9c3bb", 2.1));
  const sun = new THREE.DirectionalLight("#fff4e6", 1.7);
  sun.position.set(10, 24, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18 });
  scene.add(sun);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 200),
    new THREE.MeshStandardMaterial({ color: "#f4f1ec", roughness: 1 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const grid = new THREE.GridHelper(120, 60, "#ddd6cc", "#e7e1d8");
  grid.position.y = 0.01;
  scene.add(grid);

  const cube = new THREE.BoxGeometry(1, 1, 1);
  const material = (color: string, emissive = "#000000") =>
    new THREE.MeshStandardMaterial({ color, emissive, roughness: 0.7 });
  const steel = material("#26345c");
  const deck = material("#e8ebf2");
  const kraft = [material("#e3bd83"), material("#d4a86c"), material("#eecf9b")];
  const tape = material("#a87d45");
  const sticker = material("#ffffff");
  const ink = material("#111a2e");
  const found = material("#da1b2c", "#5c0811");

  function block(mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) {
    const mesh = new THREE.Mesh(cube, mat);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }

  const cartons = new Map<string, Carton>();
  ROWS.forEach((z, row) => {
    for (let post = 0; post <= BAYS; post++) {
      for (const side of [-0.95, 0.95]) block(steel, 0.16, 6.4, 0.16, -7.5 + post * 3, 3.2, z + side);
    }
    for (let level = 0; level < LEVELS; level++) {
      const base = 0.35 + level * 2.05;
      block(deck, 15.2, 0.14, 2.1, 0, base, z);
      for (let bay = 0; bay < BAYS; bay++) {
        const wanted = ITEMS.some((i) => i.row === row && i.bay === bay && i.level === level);
        // A fixed pattern of gaps, so the racks look used rather than stamped out.
        if (!wanted && (row * 7 + bay * 3 + level * 5) % 6 === 0) continue;
        const height = 1.05 + ((row + bay + level) % 3) * 0.2;
        const y = base + 0.07 + height / 2;
        const mesh = block(kraft[(row + bay + level) % 3]!, 2.1, height, 1.6, -6 + bay * 3, y, z);
        const strip = new THREE.Mesh(cube, tape);
        strip.scale.set(0.14, 1.012, 1.012);
        mesh.add(strip);
        const plate = new THREE.Mesh(cube, sticker);
        plate.scale.set(0.34, 0.34, 0.02);
        plate.position.set(-0.26, -0.14, 0.5);
        mesh.add(plate);
        [-0.36, -0.31, -0.27, -0.21, -0.16].forEach((bar, n) => {
          const line = new THREE.Mesh(cube, ink);
          line.scale.set(n % 2 ? 0.015 : 0.028, 0.22, 0.025);
          line.position.set(bar, -0.14, 0.5);
          mesh.add(line);
        });
        cartons.set(`${row}-${bay}-${level}`, { mesh, home: y, delay: bay * 0.09 + level * 0.22 + row * 0.12 });
      }
    }
  });

  const glow = (color: string, opacity: number) =>
    new THREE.MeshBasicMaterial({
      color,
      opacity,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 1.1, 14, 24, 1, true), glow("#da1b2c", 0.16));
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.8, 40), glow("#da1b2c", 0.9));
  ring.rotation.x = -Math.PI / 2;
  const scanner = new THREE.Mesh(new THREE.PlaneGeometry(23, 7), glow("#26345c", 0.05));
  scanner.rotation.y = Math.PI / 2;
  scanner.position.y = 3.4;
  scene.add(beam, ring, scanner);

  // The walk from the gate to the found carton, drawn as moving dashes.
  const dashGeometry = new THREE.BoxGeometry(0.55, 0.04, 0.2);
  const dashPaint = new THREE.MeshBasicMaterial({ color: "#da1b2c" });
  const dashes = Array.from({ length: 40 }, () => {
    const dash = new THREE.Mesh(dashGeometry, dashPaint);
    scene.add(dash);
    return dash;
  });
  const gate = new THREE.Vector3(10, 0.06, 13);
  function walk(toX: number, rowZ: number, t: number) {
    const aisle = rowZ + 2.4;
    const corners = [gate, new THREE.Vector3(10, 0.06, aisle), new THREE.Vector3(toX, 0.06, aisle)];
    const lengths = corners.slice(1).map((c, i) => c.distanceTo(corners[i]!));
    const total = lengths.reduce((sum, l) => sum + l, 0);
    dashes.forEach((dash, i) => {
      let along = i * 0.95 + ((t * 2) % 0.95);
      dash.visible = along < total;
      if (!dash.visible) return;
      let leg = 0;
      while (along > lengths[leg]!) along -= lengths[leg++]!;
      const from = corners[leg]!;
      const to = corners[leg + 1]!;
      dash.position.lerpVectors(from, to, along / lengths[leg]!);
      dash.rotation.y = from.x === to.x ? Math.PI / 2 : 0;
    });
  }

  let wide = true;
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    wide = w >= 1024;
    // On a wide screen the racks sit to the right, clear of the headline.
    if (wide) camera.setViewOffset(w, h, -Math.min(w * 0.23, 300), 0, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  resize();

  const pointer = { x: 0, y: 0 };
  const onPointer = (e: PointerEvent) => {
    pointer.x = e.clientX / window.innerWidth - 0.5;
    pointer.y = e.clientY / window.innerHeight - 0.5;
  };
  window.addEventListener("pointermove", onPointer);

  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clock = new THREE.Clock();
  const spot = new THREE.Vector3();
  let active: Carton | undefined;
  let plain: THREE.Material | THREE.Material[] | undefined;
  let pickedAt = 0;
  let lean = 0;

  function frame() {
    const t = still ? 20 : clock.getElapsedTime();
    const item = ITEMS[selected.current]!;
    const next = cartons.get(`${item.row}-${item.bay}-${item.level}`)!;
    if (next !== active) {
      if (active && plain) {
        active.mesh.material = plain;
        active.mesh.position.z = ROWS[ITEMS.find((i) => cartons.get(`${i.row}-${i.bay}-${i.level}`) === active)!.row]!;
      }
      active = next;
      plain = next.mesh.material;
      next.mesh.material = found;
      pickedAt = t;
    }

    // Cartons drop into place when the page opens.
    for (const carton of cartons.values()) {
      const p = still ? 1 : Math.min(1, Math.max(0, (t - carton.delay) / 0.8));
      carton.mesh.position.y = carton.home + (1 - p) ** 3 * 14;
      carton.mesh.visible = p > 0;
    }

    // The picked carton slides out of its shelf.
    const out = still ? 1 : 1 - (1 - Math.min(1, (t - pickedAt) / 0.7)) ** 3;
    active.mesh.position.z = ROWS[item.row]! + out * 1.3;
    const { x, z } = active.mesh.position;
    beam.position.set(x, active.home + 7, z);
    ring.position.set(x, 0.05, z);
    ring.scale.setScalar(1 + 0.12 * Math.sin(t * 4));
    scanner.position.x = Math.sin(t * 0.7) * 9;
    scanner.visible = !still;
    walk(x, ROWS[item.row]!, t);

    lean += (pointer.x - lean) * 0.04;
    const angle = 0.62 + (still ? 0 : Math.sin(t * 0.16) * 0.22) + lean * 0.35;
    const far = wide ? 41 : 44;
    camera.position.set(Math.sin(angle) * far, 17 - pointer.y * 3, Math.cos(angle) * far);
    camera.lookAt(0, 2.2, 0);
    camera.updateMatrixWorld();

    spot.set(x, active.home + 1.4, z).project(camera);
    label.style.transform = `translate(${((spot.x + 1) / 2) * canvas.clientWidth}px, ${((1 - spot.y) / 2) * canvas.clientHeight}px) translate(-50%, -100%)`;
    label.style.opacity = t > 1.8 ? "1" : "0";

    renderer.render(scene, camera);
  }

  // Stops drawing once the hero is scrolled out of sight.
  const seen = new IntersectionObserver(([entry]) => {
    renderer.setAnimationLoop(entry?.isIntersecting ? frame : null);
  });
  seen.observe(canvas);

  return () => {
    seen.disconnect();
    sizes.disconnect();
    window.removeEventListener("pointermove", onPointer);
    renderer.setAnimationLoop(null);
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.LineSegments)) return;
      object.geometry.dispose();
      for (const m of [object.material].flat()) m.dispose();
    });
    renderer.dispose();
  };
}

export function HeroScene({ children }: { children: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const label = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState(0);
  const [touched, setTouched] = useState(false);
  const current = useRef(0);
  current.current = selected;
  const item = ITEMS[selected]!;

  useEffect(() => {
    try {
      return buildScene(canvas.current!, label.current!, current);
    } catch {
      // No WebGL: the headline still reads fine on the plain dark background.
      return undefined;
    }
  }, []);

  // Walks through the products until the visitor picks one.
  useEffect(() => {
    if (touched) return;
    const timer = setInterval(() => setSelected((i) => (i + 1) % ITEMS.length), 3800);
    return () => clearInterval(timer);
  }, [touched]);

  return (
    <section className="relative flex flex-col overflow-hidden border-b border-slate-900/10 bg-[#faf8f5] text-slate-900 lg:block lg:h-[calc(100vh-5rem-1px)] lg:max-h-[860px] lg:min-h-[560px]">
      <div className="pointer-events-none relative z-10 mx-auto flex w-full max-w-6xl flex-col justify-center px-5 pt-14 lg:h-full lg:pt-0">
        <div className="pointer-events-auto max-w-xl">{children}</div>
      </div>

      <div className="relative h-[420px] lg:absolute lg:inset-0 lg:h-auto">
        <canvas ref={canvas} className="h-full w-full" aria-label={`3D warehouse. ${item.name} is at ${where(item)}.`} role="img" />
        <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 hidden w-1/2 bg-gradient-to-r from-[#faf8f5] from-55% to-transparent lg:block" />
        <div
          ref={label}
          className="pointer-events-none absolute left-0 top-0 whitespace-nowrap rounded-xl border border-slate-900/10 bg-navy px-4 py-2.5 text-white opacity-0 shadow-xl transition-opacity"
        >
          <p className="text-sm font-bold">{item.name}</p>
          <p className="text-xs font-semibold text-slate-300">{where(item)}</p>
          <span className="absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 bg-navy" />
        </div>
      </div>

      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-wrap items-center justify-center gap-2 px-5 pb-8 lg:absolute lg:inset-x-0 lg:bottom-6 lg:justify-end lg:pb-0">
        <span className="mr-1 text-xs font-bold uppercase tracking-widest text-slate-500">Demo: find</span>
        {ITEMS.map((option, index) => (
          <button
            key={option.name}
            type="button"
            aria-pressed={index === selected}
            onClick={() => {
              setSelected(index);
              setTouched(true);
            }}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold backdrop-blur transition-colors ${
              index === selected ? "border-primary bg-primary text-white" : "border-slate-900/15 bg-white text-slate-700 shadow-sm hover:border-primary"
            }`}
          >
            {option.name}
          </button>
        ))}
      </div>
    </section>
  );
}
