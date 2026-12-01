/**
 * P7-21: the live main-menu diorama. A render-only loop (no sim): four atlas towers on pads
 * above a strip of path fire at a trickle of units that pop into shards; a slow two-layer
 * parallax starfield and two drifting planets sit behind. Everything is pooled (<= 60 sprites,
 * nothing allocated per frame) and driven by one UPDATE listener. With `animated` false (Reduce
 * motion or Graphics Low) only the still picture is built: path, pads and standing towers.
 */
import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../layout';
import { C } from '../ui/hud/theme';
import { DIORAMA } from './menuDioramaConfig';

const TAU = Math.PI * 2;

interface UnitSlot {
  img: Phaser.GameObjects.Image;
  on: boolean;
  x: number;
  hp: number;
  speed: number;
  kind: number;
  base: number;
  hit: number;
  phase: number;
  dir: number;
}
interface TowerSlot {
  head: Phaser.GameObjects.Image;
  x: number;
  y: number;
  cd: number;
  def: (typeof DIORAMA.towers)[number];
  aim: number;
  kick: number;
}
interface ProjSlot {
  img: Phaser.GameObjects.Image;
  on: boolean;
  target: number;
  dmg: number;
}
interface BitSlot {
  img: Phaser.GameObjects.Image;
  on: boolean;
  vx: number;
  vy: number;
  vr: number;
  life: number;
  max: number;
  grow: number;
}

function bakeTexture(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: (g: Phaser.GameObjects.Graphics) => void,
): void {
  if (scene.textures.exists(key)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  draw(g);
  g.generateTexture(key, w, h);
  g.destroy();
}

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/** One starfield layer, seamless in x (stars near an edge are drawn on both sides). */
function bakeStars(scene: Phaser.Scene, key: string, count: number, rMax: number, seed: number) {
  const h = DIORAMA.sky.h;
  bakeTexture(scene, key, GAME_WIDTH, h, (g) => {
    const rnd = lcg(seed);
    for (let i = 0; i < count; i++) {
      const x = rnd() * GAME_WIDTH;
      const y = rnd() * h;
      const r = 1 + rnd() * (rMax - 1);
      g.fillStyle(0xffffff, 0.4 + rnd() * 0.55);
      for (const ox of [0, -GAME_WIDTH, GAME_WIDTH]) g.fillCircle(x + ox, y, r);
    }
  });
}

function bakePlanet(
  scene: Phaser.Scene,
  key: string,
  r: number,
  fill: number,
  shade: number,
  ring: boolean,
): void {
  const size = (r + 40) * 2;
  bakeTexture(scene, key, size, size, (g) => {
    const c = size / 2;
    const ringArc = (t0: number, t1: number, w: number, col: number): void => {
      g.lineStyle(w, col, 1);
      g.beginPath();
      for (let k = 0; k <= 24; k++) {
        const t = t0 + ((t1 - t0) * k) / 24;
        const x = c + Math.cos(t) * r * 1.55;
        const y = c + Math.sin(t) * r * 0.34;
        if (k === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.strokePath();
    };
    if (ring) {
      ringArc(Math.PI, TAU, 14, C.ink);
      ringArc(Math.PI, TAU, 7, 0xffd84a);
    }
    g.fillStyle(shade, 1);
    g.fillCircle(c, c, r);
    g.fillStyle(fill, 1);
    g.fillCircle(c - r * 0.08, c - r * 0.08, r * 0.92);
    g.fillStyle(0xffffff, 0.22);
    g.fillCircle(c - r * 0.35, c - r * 0.35, r * 0.28);
    g.lineStyle(5, C.ink, 1);
    g.strokeCircle(c, c, r);
    if (ring) {
      ringArc(0, Math.PI, 14, C.ink);
      ringArc(0, Math.PI, 7, 0xffd84a);
    }
  });
}

function drawGround(scene: Phaser.Scene): void {
  const D = DIORAMA;
  const g = scene.add.graphics().setDepth(D.depth.ground);
  // ground band + lip
  g.fillStyle(0x0d1832, 1);
  g.fillRect(0, D.groundY, GAME_WIDTH, GAME_HEIGHT - D.groundY);
  g.fillStyle(0x23356b, 1);
  g.fillRect(0, D.groundY, GAME_WIDTH, 6);
  g.lineStyle(4, C.ink, 1);
  g.lineBetween(0, D.groundY, GAME_WIDTH, D.groundY);
  // the path: worn border, body, dashed centre line
  const top = D.pathY - D.pathH / 2;
  g.fillStyle(C.ink, 1);
  g.fillRect(0, top - 5, GAME_WIDTH, D.pathH + 10);
  g.fillStyle(0x3a4f86, 1);
  g.fillRect(0, top, GAME_WIDTH, D.pathH);
  g.fillStyle(0x2a3b6e, 1);
  g.fillRect(0, top + D.pathH * 0.55, GAME_WIDTH, D.pathH * 0.45);
  g.fillStyle(0x6a82bd, 1);
  g.fillRect(0, top, GAME_WIDTH, 3);
  g.fillStyle(0x5670ad, 0.7);
  for (let x = 20; x < GAME_WIDTH; x += 90) g.fillRect(x, D.pathY + 2, 38, 4);
  // broken edge stones
  const rnd = lcg(5);
  for (let x = 10; x < GAME_WIDTH; x += 26 + rnd() * 30) {
    const y = rnd() < 0.5 ? top - 9 : top + D.pathH + 3;
    g.fillStyle(0x4a5d92, 1);
    g.fillRoundedRect(x, y, 14 + rnd() * 10, 8, 3);
    g.lineStyle(2, C.ink, 1);
    g.strokeRoundedRect(x, y, 14 + rnd() * 10, 8, 3);
  }
}

function drawPad(scene: Phaser.Scene, x: number, y: number, accent: number): void {
  const g = scene.add.graphics().setDepth(DIORAMA.depth.pad);
  g.fillStyle(C.ink, 1);
  g.fillEllipse(x, y + 8, 124, 50);
  g.fillStyle(0x2a3b6e, 1);
  g.fillEllipse(x, y + 4, 112, 42);
  g.fillStyle(0x4a5d92, 1);
  g.fillEllipse(x, y, 112, 42);
  g.fillStyle(0x23356b, 1);
  g.fillEllipse(x, y + 2, 84, 28);
  g.lineStyle(3, accent, 0.9);
  g.strokeEllipse(x, y + 2, 84, 28);
}

/** Build the diorama; returns nothing (cleans itself up on scene SHUTDOWN). */
export function addMenuDiorama(scene: Phaser.Scene, animated: boolean): void {
  const D = DIORAMA;
  if (typeof scene.make?.graphics !== 'function') return;
  const have = (k: string): boolean => scene.textures.exists(k);

  // ---- sky layers + planets (animated only: the static picture draws these in Graphics) ----
  const stars: Phaser.GameObjects.TileSprite[] = [];
  const planets: { img: Phaser.GameObjects.Image; x: number; y: number; ph: number }[] = [];
  if (animated) {
    bakeStars(scene, 'p7-21-stars-far', 60, 2, 31);
    bakeStars(scene, 'p7-21-stars-near', 26, 3.4, 77);
    for (const [k, depth] of [
      ['p7-21-stars-far', D.depth.starsFar],
      ['p7-21-stars-near', D.depth.starsNear],
    ] as const)
      stars.push(
        scene.add.tileSprite(0, 0, GAME_WIDTH, D.sky.h, k).setOrigin(0, 0).setDepth(depth),
      );
    D.planets.forEach((p, i) => {
      const key = `p7-21-planet-${i}`;
      bakePlanet(scene, key, p.r, p.fill, p.shade, p.ring);
      const img = scene.add.image(p.x, p.y, key).setDepth(D.depth.planets);
      planets.push({ img, x: p.x, y: p.y, ph: i * 2.1 });
    });
  }

  drawGround(scene);

  // ---- towers ----
  const towers: TowerSlot[] = [];
  for (const def of D.towers) {
    drawPad(scene, def.x, D.padY, def.accent);
    if (!have(def.base) || !have(def.head)) continue;
    scene.add
      .image(def.x, D.towerY, def.base)
      .setDisplaySize(D.towerSize, D.towerSize)
      .setDepth(D.depth.tower);
    const head = scene.add
      .image(def.x, D.towerY, def.head)
      .setDisplaySize(D.towerSize, D.towerSize)
      .setDepth(D.depth.tower + 0.1)
      .setRotation(def.rest);
    towers.push({ head, x: def.x, y: D.towerY, cd: def.fireMs * 0.5, def, aim: def.rest, kick: 0 });
  }
  if (!animated) return;

  // ---- pools ----
  bakeTexture(scene, 'p7-21-shard', 24, 24, (g) => {
    g.fillStyle(0xffffff, 1);
    g.fillTriangle(3, 20, 12, 3, 21, 18);
    g.lineStyle(3, C.ink, 1);
    g.strokeTriangle(3, 20, 12, 3, 21, 18);
  });
  bakeTexture(scene, 'p7-21-flash', 48, 48, (g) => {
    g.fillStyle(0xffffff, 0.35);
    g.fillCircle(24, 24, 22);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(24, 24, 11);
  });
  const mk = (key: string, depth: number): Phaser.GameObjects.Image =>
    scene.add.image(0, 0, key).setDepth(depth).setVisible(false);

  const unitKinds = D.units.filter((u) => have(u.key));
  const units: UnitSlot[] = [];
  for (let i = 0; i < D.pool.units && unitKinds.length > 0; i++)
    units.push({
      img: mk(unitKinds[0]!.key, D.depth.unit),
      on: false,
      x: 0,
      hp: 0,
      speed: 0,
      kind: 0,
      base: 1,
      hit: 0,
      phase: 0,
      dir: 1,
    });
  const projs: ProjSlot[] = [];
  for (let i = 0; i < D.pool.projectiles; i++)
    projs.push({ img: mk('p7-21-flash', D.depth.proj), on: false, target: -1, dmg: 1 });
  const bits: BitSlot[] = [];
  for (let i = 0; i < D.pool.bits; i++)
    bits.push({
      img: mk('p7-21-shard', D.depth.fx),
      on: false,
      vx: 0,
      vy: 0,
      vr: 0,
      life: 0,
      max: 1,
      grow: 0,
    });
  const flashes: BitSlot[] = [];
  for (let i = 0; i < D.pool.flashes; i++)
    flashes.push({
      img: mk('p7-21-flash', D.depth.fx + 0.1).setBlendMode(Phaser.BlendModes.ADD),
      on: false,
      vx: 0,
      vy: 0,
      vr: 0,
      life: 0,
      max: 1,
      grow: 1,
    });

  const rnd = lcg(1337);
  let spawnIn = 400;
  let spawnN = 0;
  let clock = 0;

  const grab = <T extends { on: boolean }>(arr: T[]): T | null => {
    for (let i = 0; i < arr.length; i++) if (!(arr[i] as T).on) return arr[i] as T;
    return null;
  };
  const burst = (x: number, y: number, tint: number, n: number): void => {
    for (let i = 0; i < n; i++) {
      const b = grab(bits);
      if (!b) break;
      const a = rnd() * TAU;
      const sp = 120 + rnd() * 220;
      b.on = true;
      b.vx = Math.cos(a) * sp;
      b.vy = Math.sin(a) * sp - 120;
      b.vr = (rnd() - 0.5) * 16;
      b.life = b.max = D.bitMs * (0.7 + rnd() * 0.5);
      b.img
        .setPosition(x, y)
        .setTint(tint)
        .setScale(0.5 + rnd() * 0.5)
        .setAlpha(1)
        .setVisible(true);
    }
    const f = grab(flashes);
    if (f) {
      f.on = true;
      f.life = f.max = D.flashMs;
      f.img.setPosition(x, y).setTint(tint).setScale(0.5).setAlpha(1).setVisible(true);
    }
  };
  const muzzle = (x: number, y: number, tint: number): void => {
    const f = grab(flashes);
    if (!f) return;
    f.on = true;
    f.life = f.max = D.muzzleMs;
    f.img.setPosition(x, y).setTint(tint).setScale(0.35).setAlpha(1).setVisible(true);
  };

  const spawn = (): void => {
    const u = grab(units);
    if (!u) return;
    const kind = Math.min(
      D.spawnOrder[spawnN++ % D.spawnOrder.length] as number,
      unitKinds.length - 1,
    );
    const def = unitKinds[kind] as (typeof unitKinds)[number];
    u.on = true;
    u.kind = kind;
    u.dir = spawnN % 2 === 0 ? 1 : -1; // alternate sides so every tower gets targets
    u.x = u.dir > 0 ? -70 : GAME_WIDTH + 70;
    u.hp = def.hp;
    u.speed = def.speed * (0.9 + rnd() * 0.2);
    u.base = def.size;
    u.hit = 0;
    u.phase = rnd() * TAU;
    u.img.setTexture(def.key).setDisplaySize(def.size, def.size).setVisible(true).setAlpha(1);
  };

  let lastT = -1;
  const onUpdate = (t: number): void => {
    // wall-clock delta (Phaser's own delta is smoothed), capped so a stalled tab doesn't jump
    const dtMs = lastT < 0 ? 16 : Math.min(Math.max(t - lastT, 0), 100);
    lastT = t;
    const dt = dtMs / 1000;
    clock += dt;
    // starfield + planets
    for (let i = 0; i < stars.length; i++)
      (stars[i] as Phaser.GameObjects.TileSprite).tilePositionX += D.starSpeed[i]! * dt;
    for (let i = 0; i < planets.length; i++) {
      const p = planets[i]!;
      p.img.setPosition(
        p.x + Math.sin(clock * D.drift.speed + p.ph) * D.drift.x,
        p.y + Math.cos(clock * D.drift.speed * 0.7 + p.ph) * D.drift.y,
      );
      p.img.rotation = Math.sin(clock * 0.1 + p.ph) * 0.05;
    }
    // spawn
    spawnIn -= dtMs;
    if (spawnIn <= 0 && units.length > 0) {
      spawn();
      spawnIn = D.spawnMs * (0.75 + rnd() * 0.5);
    }
    // units
    for (let i = 0; i < units.length; i++) {
      const u = units[i]!;
      if (!u.on) continue;
      u.x += u.speed * u.dir * dt;
      if (u.x > GAME_WIDTH + 90 || u.x < -90) {
        u.on = false;
        u.img.setVisible(false);
        continue;
      }
      u.hit = u.hit > 0 ? Math.max(0, u.hit - dt * 6) : 0;
      const bob = Math.sin(clock * 7 + u.phase) * 3;
      const sq = 1 + u.hit * 0.22;
      u.img
        .setPosition(u.x, D.pathY - 8 + bob)
        .setDisplaySize(u.base * sq, u.base / sq)
        .setRotation(u.dir > 0 ? 0 : Math.PI)
        .setFlipY(u.dir < 0);
    }
    // towers
    for (let i = 0; i < towers.length; i++) {
      const t = towers[i]!;
      t.cd -= dtMs;
      let best = -1;
      let bestX = 0;
      let bestD = 1e12;
      for (let j = 0; j < units.length; j++) {
        const u = units[j]!;
        if (!u.on) continue;
        const dx = u.x - t.x;
        const dy = D.pathY - t.y;
        const d2 = dx * dx + dy * dy;
        if (d2 <= t.def.range * t.def.range && d2 < bestD) {
          bestD = d2;
          bestX = u.x;
          best = j;
        }
      }
      const idle = t.def.rest;
      const want = best >= 0 ? Math.atan2(D.pathY - t.y, bestX - t.x) : idle;
      let d = want - t.aim;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      t.aim += Math.max(-D.turn * dt, Math.min(D.turn * dt, d));
      t.kick = Math.max(0, t.kick - dt * 8);
      const rx = -Math.cos(t.aim) * t.kick * 7;
      const ry = -Math.sin(t.aim) * t.kick * 7;
      t.head.setRotation(t.aim).setPosition(t.x + rx, t.y + ry);
      if (best >= 0 && t.cd <= 0 && Math.abs(d) < 0.25) {
        const p = grab(projs);
        if (p) {
          t.cd = t.def.fireMs;
          t.kick = 1;
          p.on = true;
          p.target = best;
          p.dmg = t.def.dmg;
          const mx = t.x + Math.cos(t.aim) * 44;
          const my = t.y + Math.sin(t.aim) * 44;
          p.img
            .setTexture(have(t.def.proj) ? t.def.proj : 'p7-21-flash')
            .clearTint()
            .setPosition(mx, my)
            .setRotation(t.aim)
            .setScale(have(t.def.proj) ? t.def.projScale : 1)
            .setVisible(true);
          muzzle(mx, my, t.def.accent);
        }
      }
    }
    // projectiles (homing)
    for (let i = 0; i < projs.length; i++) {
      const p = projs[i]!;
      if (!p.on) continue;
      const u = units[p.target];
      if (!u || !u.on) {
        p.on = false;
        p.img.setVisible(false);
        continue;
      }
      const tx = u.x;
      const ty = D.pathY - 8;
      const dx = tx - p.img.x;
      const dy = ty - p.img.y;
      const dist = Math.hypot(dx, dy);
      const step = D.projSpeed * dt;
      if (dist <= step + 14) {
        p.on = false;
        p.img.setVisible(false);
        u.hp -= p.dmg;
        u.hit = 1;
        if (u.hp <= 0) {
          u.on = false;
          u.img.setVisible(false);
          const def = unitKinds[u.kind] ?? unitKinds[0]!;
          burst(tx, ty, def.tint, D.shardsPerPop);
        } else burst(tx, ty, 0xffffff, 0);
        continue;
      }
      p.img
        .setRotation(Math.atan2(dy, dx))
        .setPosition(p.img.x + (dx / dist) * step, p.img.y + (dy / dist) * step);
    }
    // shards + flashes
    for (let i = 0; i < bits.length; i++) {
      const b = bits[i]!;
      if (!b.on) continue;
      b.life -= dtMs;
      if (b.life <= 0) {
        b.on = false;
        b.img.setVisible(false);
        continue;
      }
      b.vy += D.gravity * dt;
      b.img.setPosition(b.img.x + b.vx * dt, b.img.y + b.vy * dt);
      b.img.rotation += b.vr * dt;
      b.img.setAlpha(Math.min(1, (b.life / b.max) * 1.6));
    }
    for (let i = 0; i < flashes.length; i++) {
      const f = flashes[i]!;
      if (!f.on) continue;
      f.life -= dtMs;
      if (f.life <= 0) {
        f.on = false;
        f.img.setVisible(false);
        continue;
      }
      const k = 1 - f.life / f.max;
      f.img.setScale(0.35 + k * 1.1).setAlpha(1 - k);
    }
  };
  scene.events.on(Phaser.Scenes.Events.UPDATE, onUpdate);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
    scene.events.off(Phaser.Scenes.Events.UPDATE, onUpdate),
  );
}
