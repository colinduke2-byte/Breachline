/**
 * Dev-only map editor. Served by Vite at /tools/map-editor/ (not part of the production build).
 * Loads src/data/maps/<id>.json + its background, edits lane points and blocked polygons,
 * shows lane lengths, and exports JSON to paste back into src/data/maps/.
 */
type Pt = [number, number];
interface Lane {
  id: string;
  kind: string;
  halfWidth?: number;
  points: Pt[];
}
interface MapData {
  id: string;
  size: { w: number; h: number };
  lanes: Lane[];
  blocked: Pt[][];
  [k: string]: unknown;
}

const MAP_IDS = ['dustfall-mine', 'verdant-hollow', 'rimeholm-colony'];
const GRAB = 14;
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const cv = $<HTMLCanvasElement>('cv');
const ctx = cv.getContext('2d')!;

let map: MapData | null = null;
let bg: HTMLImageElement | null = null;
let curPoly = -1;
let drag: { kind: 'lane' | 'poly'; a: number; b: number } | null = null;

const mapSel = $<HTMLSelectElement>('mapSel');
for (const id of MAP_IDS) mapSel.add(new Option(id, id));

function pos(e: MouseEvent): Pt {
  const r = cv.getBoundingClientRect();
  return [
    Math.round(((e.clientX - r.left) / r.width) * cv.width),
    Math.round(((e.clientY - r.top) / r.height) * cv.height),
  ];
}
const laneLen = (pts: Pt[]): number =>
  pts.reduce(
    (t, p, i) => (i === 0 ? 0 : t + Math.hypot(p[0] - pts[i - 1]![0], p[1] - pts[i - 1]![1])),
    0,
  );

function curLane(): Lane | undefined {
  return map?.lanes.find((l) => l.id === $<HTMLSelectElement>('laneSel').value);
}

async function load(): Promise<void> {
  const id = mapSel.value;
  map = (await (await fetch(`/src/data/maps/${id}.json`)).json()) as MapData;
  bg = new Image();
  bg.onload = draw;
  bg.src = `/assets/svg/maps/bg-${id}.svg`;
  const ls = $<HTMLSelectElement>('laneSel');
  ls.length = 0;
  for (const l of map.lanes) ls.add(new Option(l.id, l.id));
  curPoly = map.blocked.length - 1;
  draw();
}

function draw(): void {
  if (!map) return;
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (bg?.complete) ctx.drawImage(bg, 0, 0, cv.width, cv.height);
  const sel = curLane();
  for (const l of map.lanes) {
    ctx.strokeStyle = l === sel ? '#ff00aa' : l.kind === 'air' ? '#ffffff' : '#00e5ff';
    ctx.lineWidth = l.kind === 'air' ? 2 : 3;
    ctx.setLineDash(l.kind === 'air' ? [8, 8] : []);
    ctx.beginPath();
    l.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = ctx.strokeStyle;
    for (const [x, y] of l.points) ctx.fillRect(x - 4, y - 4, 8, 8);
  }
  map.blocked.forEach((poly, i) => {
    ctx.strokeStyle = i === curPoly ? '#ffea00' : '#ff3355';
    ctx.fillStyle = 'rgba(255,51,85,0.25)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    poly.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    for (const [x, y] of poly) ctx.fillRect(x - 4, y - 4, 8, 8);
  });
  $('info').innerHTML = map.lanes
    .map((l) => `${l.id}: ${l.points.length} pts, ${Math.round(laneLen(l.points))} px`)
    .join('<br>');
}

function hit(p: Pt): { kind: 'lane' | 'poly'; a: number; b: number } | null {
  if (!map) return null;
  const tool = $<HTMLSelectElement>('tool').value;
  if (tool === 'lane') {
    const li = map.lanes.findIndex((l) => l === curLane());
    const pts = map.lanes[li]?.points ?? [];
    const k = pts.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < GRAB);
    return k >= 0 ? { kind: 'lane', a: li, b: k } : null;
  }
  for (let i = 0; i < map.blocked.length; i++) {
    const k = map.blocked[i]!.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < GRAB);
    if (k >= 0) return { kind: 'poly', a: i, b: k };
  }
  return null;
}

cv.addEventListener('mousedown', (e) => {
  if (!map) return;
  const p = pos(e);
  const h = hit(p);
  if (h && e.shiftKey) {
    const arr = h.kind === 'lane' ? map.lanes[h.a]!.points : map.blocked[h.a]!;
    if (arr.length > (h.kind === 'lane' ? 2 : 3)) arr.splice(h.b, 1);
  } else if (h) {
    drag = h;
    if (h.kind === 'poly') curPoly = h.a;
  } else if ($<HTMLSelectElement>('tool').value === 'lane') {
    curLane()?.points.push(p);
  } else {
    if (curPoly < 0 || curPoly >= map.blocked.length) {
      map.blocked.push([]);
      curPoly = map.blocked.length - 1;
    }
    map.blocked[curPoly]!.push(p);
  }
  draw();
});
cv.addEventListener('mousemove', (e) => {
  if (!map || !drag) return;
  const arr = drag.kind === 'lane' ? map.lanes[drag.a]!.points : map.blocked[drag.a]!;
  arr[drag.b] = pos(e);
  draw();
});
window.addEventListener('mouseup', () => (drag = null));

$('load').addEventListener('click', () => void load());
$('laneSel').addEventListener('change', draw);
$('newPoly').addEventListener('click', () => {
  if (!map) return;
  map.blocked.push([]);
  curPoly = map.blocked.length - 1;
  draw();
});
$('undo').addEventListener('click', () => {
  if (!map) return;
  if ($<HTMLSelectElement>('tool').value === 'lane') {
    const l = curLane();
    if (l && l.points.length > 2) l.points.pop();
  } else {
    const poly = map.blocked[curPoly];
    if (poly) {
      poly.pop();
      if (poly.length === 0) {
        map.blocked.splice(curPoly, 1);
        curPoly = map.blocked.length - 1;
      }
    }
  }
  draw();
});
$('export').addEventListener('click', () => {
  if (!map) return;
  const clean = { ...map, blocked: map.blocked.filter((p) => p.length >= 3) };
  $('out').textContent = JSON.stringify(clean, null, 2);
});

void load();
