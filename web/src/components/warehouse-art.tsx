/** An isometric warehouse drawn in SVG for the sign-in page. */

const UNIT = 34;

function point(x: number, y: number, z: number) {
  return `${(x - y) * 0.866 * UNIT},${((x + y) * 0.5 - z) * UNIT}`;
}

interface Tone {
  top: string;
  left: string;
  right: string;
}

const KRAFT: Tone = { top: "#f3d9ae", left: "#dcb67c", right: "#c79c60" };
const FOUND: Tone = { top: "#ff6b74", left: "#e02434", right: "#b81826" };
const STEEL: Tone = { top: "#5b6b8c", left: "#3b496a", right: "#2b3650" };
const SHELF: Tone = { top: "#ffffff", left: "#cfd6e4", right: "#b7c0d3" };

function Block({ x, y, z, w, d, h, tone }: { x: number; y: number; z: number; w: number; d: number; h: number; tone: Tone }) {
  return (
    <g>
      <polygon fill={tone.left} points={[point(x, y + d, z), point(x + w, y + d, z), point(x + w, y + d, z + h), point(x, y + d, z + h)].join(" ")} />
      <polygon fill={tone.right} points={[point(x + w, y, z), point(x + w, y + d, z), point(x + w, y + d, z + h), point(x + w, y, z + h)].join(" ")} />
      <polygon fill={tone.top} points={[point(x, y, z + h), point(x + w, y, z + h), point(x + w, y + d, z + h), point(x, y + d, z + h)].join(" ")} />
    </g>
  );
}

/** A carton with a strip of tape over the top and a label on the front. */
function Carton({ x, y, z, h, found }: { x: number; y: number; z: number; h: number; found?: boolean }) {
  const top = z + h;
  return (
    <g>
      <Block x={x} y={y} z={z} w={1.4} d={0.9} h={h} tone={found ? FOUND : KRAFT} />
      <polygon
        fill={found ? "#ffffff" : "#b78a4d"}
        opacity={0.8}
        points={[point(x + 0.6, y, top), point(x + 0.8, y, top), point(x + 0.8, y + 0.9, top), point(x + 0.6, y + 0.9, top)].join(" ")}
      />
      <polygon
        fill="#ffffff"
        points={[point(x + 0.2, y + 0.9, z + 0.2), point(x + 0.8, y + 0.9, z + 0.2), point(x + 0.8, y + 0.9, z + 0.55), point(x + 0.2, y + 0.9, z + 0.55)].join(" ")}
      />
      {[0.27, 0.36, 0.42, 0.53, 0.62, 0.69].map((bar) => (
        <polyline key={bar} stroke="#111a2e" strokeWidth={1.2} points={`${point(x + bar, y + 0.9, z + 0.26)} ${point(x + bar, y + 0.9, z + 0.49)}`} />
      ))}
    </g>
  );
}

/** Height of the carton in each bay, lower shelf then upper; 0 leaves the bay empty. */
const RACKS = [
  { y: 0.6, lower: [1.1, 0.8, 1.1], upper: [0.9, 1.1, 0] },
  { y: 3.3, lower: [0.8, 1.1, 0.9], upper: [1.1, 0, 0.8] },
  { y: 6, lower: [1.1, 0, 0.9], upper: [0.8, 1, 0] },
];

/** The bay of the front rack that is lit up, as if just searched for. */
const FOUND_BAY = 1;

function Rack({ y, lower, upper, front }: (typeof RACKS)[number] & { front: boolean }) {
  const posts = [1, 2.95, 4.9, 6.85];
  return (
    <g>
      {posts.map((x) => (
        <Block key={x} x={x} y={y} z={0} w={0.12} d={0.12} h={3.1} tone={STEEL} />
      ))}
      {lower.map((h, i) => h > 0 && <Carton key={i} x={1.3 + i * 1.95} y={y + 0.1} z={0.05} h={h} />)}
      <Block x={1} y={y} z={1.45} w={5.97} d={1.1} h={0.14} tone={SHELF} />
      {upper.map((h, i) => h > 0 && <Carton key={i} x={1.3 + i * 1.95} y={y + 0.1} z={1.59} h={h} found={front && i === FOUND_BAY} />)}
      {posts.map((x) => (
        <Block key={x} x={x} y={y + 1} z={0} w={0.12} d={0.12} h={3.1} tone={STEEL} />
      ))}
    </g>
  );
}

export function WarehouseArt() {
  // Above the middle of the lit carton.
  const [pinX = 0, pinY = 0] = point(1.3 + FOUND_BAY * 1.95 + 0.7, 6.55, 3.7).split(",").map(Number);
  return (
    <svg viewBox="-260 -115 520 425" className="h-auto w-full" role="img" aria-label="Warehouse racks with one box marked">
      <polygon fill="#e8ecf5" points={[point(0, 0, 0), point(8, 0, 0), point(8, 8, 0), point(0, 8, 0)].join(" ")} />
      <polygon fill="#d5dbe9" points={[point(0, 8, 0), point(8, 8, 0), point(8, 8, -0.3), point(0, 8, -0.3)].join(" ")} />
      <polygon fill="#c3cbdd" points={[point(8, 0, 0), point(8, 8, 0), point(8, 8, -0.3), point(8, 0, -0.3)].join(" ")} />
      {[1, 2, 3, 4, 5, 6, 7].map((n) => (
        <g key={n} stroke="#ffffff" strokeWidth={1.5}>
          <polyline points={`${point(n, 0, 0)} ${point(n, 8, 0)}`} />
          <polyline points={`${point(0, n, 0)} ${point(8, n, 0)}`} />
        </g>
      ))}
      {/* Walkway the picker follows to the marked box. */}
      <polyline
        fill="none"
        stroke="#da1b2c"
        strokeWidth={4}
        strokeDasharray="8 8"
        strokeLinecap="round"
        className="animate-[march_1s_linear_infinite] motion-reduce:animate-none"
        points={[point(7.6, 0.3, 0), point(7.6, 7.6, 0), point(3.9, 7.6, 0)].join(" ")}
      />
      {RACKS.map((rack, index) => (
        <Rack key={rack.y} {...rack} front={index === RACKS.length - 1} />
      ))}
      <g className="animate-[float_2.4s_ease-in-out_infinite] motion-reduce:animate-none">
        <path
          fill="#da1b2c"
          stroke="#ffffff"
          strokeWidth={3}
          d={`M${pinX} ${pinY + 18}c-9-12-17-19-17-29a17 17 0 1 1 34 0c0 10-8 17-17 29z`}
        />
        <circle cx={pinX} cy={pinY - 11} r={6} fill="#ffffff" />
      </g>
    </svg>
  );
}
