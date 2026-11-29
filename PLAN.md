# BREACHLINE: Build Plan (for Claude Code)

> Working title. A browser tower defense game in the spirit of BTD5, with an original sci-fi theme.
> Platforms: PC browser and mobile browser (landscape), installable as a PWA, works offline.
> Audience: me and friends (shared link). Single player. No monetization.

---

## 0. Decisions locked in

| Area | Decision |
|---|---|
| Theme | Sci-fi. Turrets, drones and coils defend the Core from a rogue machine Swarm |
| Stack | Phaser (latest stable) + TypeScript + Vite |
| Scope (v1.0) | 3 maps, **9 towers**, 2 heroes, Easy/Medium/Hard |
| Placement | **Free placement** (BTD style). Each tower has a circle footprint and can't overlap the path, blocked zones or other towers |
| Heroes | **Optional, max 1 per game** |
| Look | **Bright cartoon sci-fi**, **straight top-down**. Basic enemies are little robots, specials are aliens, bosses are alien motherships |
| HUD | **Right-side panel** (BTD style). Manual Start button + auto-start toggle |
| Balance | **BTD5-like Hard**. **Hard counters**: camo/plated/flying must be planned for. Medium game ≈ **45–60 min** at 1× |
| Progression | **Fast**: everything unlocked in about 10 games, plus an "Unlock all" toggle |
| Dev / hosting | Claude Code on the **MacBook Air**. **GitHub repo + Cloudflare Pages** (preview URL per branch) |
| Browsers | iPhone Safari (13 + 18 Pro), Desktop Chrome/Edge, Android Chrome, Desktop Safari/Firefox |
| Story | One-line flavor per map + short tower descriptions. Names in this doc are final |
| Upgrades | BTD6 style (paths v2): **3 paths × 5 tiers**. One path can go to T5, a second to T2, the third stays at 0 (legacy 2×4 data: 4/2) |
| Enemies | Layered/splitting units, special properties (camo, armor types, regen), bosses, flying and ground units |
| Systems | Heroes, meta progression (player level, tower XP, research tree), activated abilities, consumable "Support Drops", economy towers |
| Modes | Easy/Med/Hard, Freeplay after the final round, Sandbox, Challenges |
| Mobile | Landscape only. Portrait shows a "rotate device" overlay |
| Saves | Local (IndexedDB) + copy/paste export code to move between devices |
| PWA | Yes: installable, offline, full screen |
| Multiplayer | None |
| Art | Clean flat vector. SVGs written by Claude, rasterized to a texture atlas at build time |
| Audio | Procedural SFX (jsfxr) + CC0 music |
| Maps | Hand-authored JSON paths, made with a small dev-only map editor (Phase 2) |
| Workflow | **Fable reviewer** at quality gates · **Opus engineers** for highly technical work · **Sonnet builders** for bulk coding (see §3) |

---

## 1. Game design

### 1.1 Core loop
1. Pick map → difficulty → mode.
2. Each round, Swarm units travel along the path toward the Core. Each unit that leaks costs lives equal to the layers it has left.
3. Spend cash on towers and upgrades. Cash comes from popping layers, end-of-round bonuses and economy towers.
4. Survive to the final round (Easy 40 / Medium 60 / Hard 80) → win → Freeplay is unlocked.
5. After a match, earn XP + **Shards** (meta currency) → unlock towers, upgrade tiers and research.

### 1.2 Difficulty

| | Easy | Medium | Hard |
|---|---|---|---|
| Lives | 200 | 150 | 100 |
| Start cash | 650 | 650 | 650 |
| Price multiplier | 0.85 | 1.00 | 1.08 |
| Final round | 40 | 60 | 80 |
| Shard reward | 1× | 1.5× | 2× |

Economy: **$1 per layer popped**. End-of-round bonus is **$100 + round number**. In Freeplay, pop income is halved after round 80.

### 1.3 Damage types and the enemy roster

**Damage types:** `kinetic` · `blast` · `cryo` · `energy`

| Unit (layer) | Color | Children when popped | Speed | Immune to | Notes |
|---|---|---|---|---|---|
| Spark | red | none | 1.0 | — | weakest |
| Drone | blue | 1 Spark | 1.4 | — | |
| Striker | green | 1 Drone | 1.8 | — | |
| Racer | yellow | 1 Striker | 3.2 | — | fast |
| Swarmer | pink | 1 Racer | 3.5 | — | fastest basic unit |
| Void | black | 2 Swarmers | 1.8 | blast | small hitbox |
| Cryo | white | 2 Swarmers | 2.0 | cryo | |
| Hybrid | striped | 1 Void + 1 Cryo | 1.8 | blast, cryo | |
| Plated | grey | 2 Voids | 1.0 | kinetic | needs blast/energy/cryo-shatter |
| Prism | rainbow | 2 Hybrids | 2.2 | — | |
| Bulwark | bronze | 2 Prisms | 2.5 | — | 10-HP shell |
| **Carrier** (boss) | — | 4 Bulwarks | 1.0 | — | 200 HP |
| **Dreadnought** (boss) | — | 4 Carriers | 0.25 | — | 700 HP |
| **Titan** (boss) | — | 4 Dreadnoughts | 0.18 | — | 4000 HP |
| Aegis (Wave 5) | teal | 2 Plated | 1.4 | — | 8-HP hex shield, refills after 2 s untouched |
| Phantom (Wave 5) | pale green | 2 Voids | 2.0 | — | phased (untargetable) 0.8 s of every 2.5 s |
| Mender (Wave 5) | green | 2 Prisms | 1.6 | — | heals 1 layer on every damaged non-boss unit within 90 px every 1.5 s |
| Burrower (Wave 5) | brown | 2 Plated | 1.2 | — | 3-HP layer; underground (untargetable) on three ~15% stretches of the lane; ground only |
| **Hive Queen** (boss, Wave 5) | gold | 2 Bulwarks + 4 Swarmers | 0.3 | — | 1200 HP; lays 3 Swarmers every 2 s (at most 12 alive, no pop cash) |

**Visual identity (mixed swarm):**
- **Spark → Swarmer** are little round robots with one big eye, color-coded by layer, and they get sleeker and faster-looking up the chain.
- **Void, Cryo, Hybrid, Plated, Prism, Bulwark** are aliens: Void is a shadowy blob, Cryo an icy jellyfish, Hybrid a striped mix of the two, Plated an armored beetle, Prism a crystal creature, Bulwark a bronze shell-crab.
- **Carrier, Dreadnought, Titan** are alien motherships that crack apart on death.
- Each layer must be distinguishable by **color + silhouette** at 24px.

**Modifiers** that can be applied to any non-boss unit:
- `camo`: only towers with camo detection can target it
- `regen`: grows back one layer at a time, up to its original type. A unit that splits does not grow back together: each child's regen ceiling resets to its own type, so regen mainly matters on single-child chains (Spark to Swarmer)
- `flying`: follows the map's air lane. **Ground-only towers can't target it**
- `fortified`: (Bulwark and bosses only) double HP

Children inherit `camo`, `regen` and `flying`. Visual tells:
- camo: dashed outline + 50% alpha
- regen: pulsing green heart icon
- flying: drop shadow + wings/thrusters

**Hard counters (BTD5 style).** The player *must* plan for these by the listed round, or they will leak:

| Threat | First appears (Medium) | Answers (at least 2 must exist) |
|---|---|---|
| Camo | r22 | Sniper **A2 Thermal Scope**, Arc Coil **B1**, Arc **B4** aura, Commander Rook, Laser Lance **B3**, Radar Array (reveals camo for every tower in its scan; **A4** strips it for good) |
| Plated (kinetic-immune) | r28 | Missile Battery, Arc Coil, Laser Lance, Cryo **B2 Shatter**, Pulse **B2 AP Rounds**, Sniper **A1**, Inferno Projector (energy) |
| Void (blast-immune) | r24 | anything kinetic/energy; Missile **B2 Frag** |
| Flying | r15 | Pulse, Sniper, Arc Coil, Drone Bay, Laser Lance, Gravity Well **B2** (ground-only: Scatter, Missile, Cryo, Inferno, Gravity Well base) |
| Bosses | r40 / r60 / r80 | Laser Lance ramp, Sniper A4, Missile A4/B3, Drone B1, Inferno **B4 Meltdown Lance**, Radar **A3** aura |
| Aegis shield (Wave 5) | r30 | burst and sustained DPS: Missile splash, Laser Lance, Inferno (pierce + burn), Arc chain, fast Pulse; slow single shots bounce |
| Phantom blink (Wave 5) | r34 | coverage and fire rate: Pulse, Arc Coil, Inferno cone, Drone Bay, several towers along the lane |
| Mender heal (Wave 5) | r39 | kill it first: Rail Sniper (Strong targeting), Missile splash, Laser Lance; burn and chain outpace the heal |
| Burrower (Wave 5) | r42 | coverage along the lane (towers on more than one stretch), Rail Sniper (global), Drone Bay; Gravity Well pulls it back across open ground |
| Hive Queen (Wave 5) | r50 / r70 (Hard r76 ×2) | a boss answer for her plus splash for the brood: Scatter, Missile, Inferno, Arc |

Rounds 1–14 must be beatable by any single tower type, so new players aren't stuck. **RBE** (Red Bloon Equivalent; here, total layers) is computed automatically from the data and used for leak damage, round budgets and balance reports.

### 1.4 Towers (9 for v1.0)

Every tower has: cost, footprint radius, range, attack interval, damage, pierce, damage type, `targets: ground | air | both`, camo detection (bool), and targeting modes (**First / Last / Strong / Close**).

Upgrade rule (paths v2, Wave 6): every tower has **3 paths × 5 tiers**, BTD6 style: **one path up to T5, a second up to T2, the third stays at 0** (5-2-0, 2-0-5, 0-2-4…; never 3-3-0). Legacy 2×4 data still works (4/2). T3–T5 unlock via tower XP, earned live during a match (see 1.7).

T5 decisions (Colin, 2026-11-29): T5s are a late-game purchase like BTD6, around rounds 50–60, and only one T5 per tower type per match.

| # | Tower | Cost | Type | Targets | Role |
|---|---|---|---|---|---|
| 1 | **Pulse Turret** | 200 | kinetic | both | cheap single-target dart tower |
| 2 | **Scatter Node** | 300 | kinetic | ground | 360° burst of 8 shards |
| 3 | **Rail Sniper** | 350 | kinetic | both | infinite range, high damage per shot |
| 4 | **Missile Battery** | 600 | blast | ground | splash damage; can't hurt Void |
| 5 | **Cryo Emitter** | 400 | cryo | ground | freezes everything in range |
| 6 | **Arc Coil** | 550 | energy | both | chain lightning; the support/camo tower |
| 7 | **Drone Bay** | 850 | kinetic | both (air priority) | launches a patrolling drone; the anti-air tower |
| 8 | **Ore Extractor** | 1000 | — | — | economy |
| 9 | **Laser Lance** | 750 | energy | both | locks onto one target; damage **ramps up** the longer it holds (resets when the target changes). Boss killer, weak against swarms |

**Upgrade paths** (balance numbers live in the data files; names and intent are listed here):

1. **Pulse Turret**
   - A: Overclock (+rate) → Twin Barrels → Rotary Cannon → **Storm Gatling** (ability: 3× fire rate for 10s)
   - B: Long Barrel (+range) → AP Rounds (+pierce, can hit Plated) → Rail Conversion (line pierce) → **Hyperrail** (pierce 100, 4 dmg)
2. **Scatter Node**
   - A: Fast Cycle → Wide Burst (12 shards) → Plasma Ring (switches to energy damage) → **Supernova Ring**
   - B: Long Shards → Incendiary (burn DoT) → Blade Disc → **Maelstrom** (ability: 360° blade storm for 8s)
3. **Rail Sniper**
   - A: Full Metal (2 dmg, hits Plated) → Thermal Scope (camo detection) → Penetrator (7 dmg) → **Deadeye** (18 dmg, ×2 vs bosses)
   - B: Quick Bolt → Burst Fire → Supply Drop (ability: drops cash) → **Overwatch** (all snipers +rate)
4. **Missile Battery**
   - A: Bigger Warheads → Cluster Payload → Swarm Missiles → **Bunker Buster** (ability: big hit on the strongest boss)
   - B: Long Range → Fragmentation (adds kinetic shrapnel, so it hurts Void) → Stun Charge (stuns bosses) → **Shockwave** (stuns everything in radius)
5. **Cryo Emitter**
   - A: Longer Freeze → Deep Freeze (pops 2 layers) → Permafrost (slow after thaw) → **Absolute Zero** (ability: freeze the whole screen; bosses are slowed)
   - B: Wide Field → Shatter (frozen units take +1 dmg from all sources, which lets them hurt Plated) → Cryo Lance (targeted bolts) → **Glacier Core** (freezes Cryo units)
6. **Arc Coil**
   - A: Longer Chains → Capacitor (+rate) → Storm Coil → **Tempest** (ability: lightning on every unit on screen)
   - B: Signal Scanner (own camo detection) → Ionize (hit units take +1 dmg) → Overcharge Grid (+rate for nearby towers) → **Command Relay** (camo detection aura for nearby towers)
7. **Drone Bay**
   - A: Twin Drones → Homing Darts → Gunship → **Spectre Swarm**
   - B: Missile Pods (×3 vs bosses) → Interceptor AI (×2 vs flying) → Strafing Run (ability) → **Orbital Carrier** (ability: orbital strike on a chosen point)
8. **Ore Extractor**
   - A: Rich Veins → Refinery → Ore Market → **Credit Exchange**
   - B: Auto-Collect → Vault (stores cash, 5% interest per round) → Investment Fund → **Central Reserve** (ability: withdraw lump sum)

9. **Laser Lance** (ramp: base 1 dmg/tick-interval → max 8× over 3s on the same target)
   - A: Focus Lens (faster ramp) → Overcharge (higher max) → Melt (×3 vs bosses, ignores fortified) → **Solar Lance** (ability: instant max ramp + double max for 10s)
   - B: Split Beam (2 beams) → Refractor (beam jumps to a new target on kill and keeps 50% ramp) → Thermal Optics (camo detection) → **Prism Array** (5 beams, each beam's ramp boosts the others)

Placement is free: footprint circles of radius 18–32 logical px, checked against the path polyline (distance > path half-width + footprint), blocked polygons and other towers. The ghost turns red where placement is invalid.

Selling returns 70% of everything spent on the tower (100% in the same round it was placed, as an undo).

### 1.5 Heroes (2 for v1.0)
**Optional, max 1 per match.** Picked on the loadout screen (or "No hero") and placed like a tower. Levels 1–10 from XP earned by surviving rounds plus cash spent; XP can be bought.

- **Commander Rook** (support): camo detection aura at lvl 1. Range and rate aura for nearby towers. Lvl 3 ability **Rally**: +50% rate for 8s. Lvl 7 ability **Airstrike**.
- **Vega** (damage): twin energy pistols. Lvl 3 ability **Overload Beam** (piercing line). Lvl 7: damage ×2 vs bosses. Lvl 10 ability **Orbital Lance**.

### 1.6 Support Drops (consumables)
Bought with Shards, max 3 of each per match: **Spike Strip** (pops 20 layers on the track), **Orbital Strike**, **Shield Patch** (+25 lives), **Cash Crate** (+$500, can't be used in Challenges).

### 1.7 Meta progression
- **Player level** from match XP (target: **all unlocks within about 10 games**). Unlocks towers: start with Pulse, Scatter and Sniper; Missile at lvl 2, Cryo at 3, Arc at 4, Drone Bay at 5, Ore Extractor at 6, Laser Lance at 7. Vega unlocks at lvl 4. Max level 10.
- **Tower XP** (P5-56, BTD5 style: **live**): each tower TYPE earns XP from its own pops (0.2 per layer) and, for Ore, its payouts (0.1 per $), capped at 450 per type per match. XP earned in a match counts **at once**: crossing a gate unlocks that upgrade mid-match with a toast ("Pulse Turret: Rotary Cannon unlocked!"), and the profile gets the same XP at match end (no double count; it also works with no storage, e.g. a sandboxed frame). Gates (`xpRequired`, T3 / T4): Pulse, Scatter, Sniper, Missile, Laser, Ore 250 / 900; support scale Arc 100 / 500, Drone 100 / 600, Cryo 100 / 800. Target: heavy use unlocks T3 during the first match (about round 15–25) and T4 after 2–4 matches (the cap makes it at least 2). Measured with the balance runner's "Tower XP" section. A settings toggle "Unlock all" skips all gating.
- **Research tree**: 1 point per player level. About 20 nodes in 4 branches (Kinetic, Ordnance, Tech, Logistics), each with small buffs (e.g. +5% range Pulse, starting cash +$50, Core regen 1 life/round).
- **Shards**: per match = base × difficulty multiplier, plus a first-win bonus per map/difficulty. Spent on Support Drops and cosmetic tower skins (stretch).
- **Medals**: per map × difficulty × mode, shown in map select.

### 1.8 Modes
- **Standard** (Easy/Medium/Hard)
- **Freeplay**: unlocked after a win; continue past the final round with scaling HP and speed
- **Sandbox**: infinite cash and lives, spawn any unit or modifier, skip to any round. Also the main QA tool
- **Challenges** (each needs a Medium win on that map):
  - *Restricted Arsenal*: only 3 random tower types
  - *Double Plating*: all enemies have 2× HP; bosses are fortified
  - *Nonstop*: rounds start back-to-back automatically (like BTD's Apopalypse)
  - *Zero Tolerance*: 1 life, Hard rules
  - *Austerity*: no economy towers, no selling

### 1.9 Maps (3 for v1.0)
Each map has: background art, a ground path (or two), an **air lane**, no-build zones, an optional "pad only" zone for the Drone Bay, and a difficulty tier.
1. **Dustfall Mine** (beginner, desert mining outpost): one long winding path between mesas and mining rigs, with lots of space. *"The first ore shipment never left. Something came up the shaft."*
2. **Verdant Hollow** (intermediate, alien jungle planet): the path crosses itself twice, a giant glowing tree in the middle blocks building, and the air lane cuts diagonally over the canopy. *"The jungle grew back overnight. So did they."*
3. **Rimeholm Colony** (advanced, ice moon): two ground paths that units alternate between, a short track and little build space on frozen ridges. *"Last outpost before the dark side. Hold it."*

### 1.10 Rounds
- Data-driven: each round is a list of `{ unit, count, spacing, delay, modifiers[], lane }` groups.
- Roughly hand-authored up to round 40, then mostly generated from an RBE budget curve with hand-placed milestone rounds: first camo ~r22, first regen ~r25, first flying ~r15, first Carrier r40, Dreadnought r60, Titan r80.
- **Pacing target:** a Medium game is 45–60 min at 1× (including build time between rounds). Rounds 1–10 last about 15–25s each; rounds 40–60 about 60–90s.
- The balance runner (Phase 4) validates that every round is beatable by reference bot strategies.

### 1.11 Presentation and feel
- **Palette:** bright, saturated cartoon sci-fi on light, readable terrain. Tower teams use white and cyan with orange accents; enemy colors are the layer colors. Thick dark outlines (3px at 1×) on everything.
- **Camera:** straight top-down and fixed (no pan or zoom). The map fits a 1280×900 play area.
- **Juice:**
  - pop particles (colored debris in the layer's color)
  - small screen shake **only on boss hits and boss deaths**
  - floating **"+$N"** text from economy towers and from bosses dying
  - a **boss HP bar** at the top of the play area while a boss is alive
  - **no** damage numbers
- **Flavor:** one-line description per tower and per upgrade, one line per map, shown in the shop and info panels.

### 1.12 HUD and UI spec
Logical 1600×900: **play area 1280×900 on the left, side panel 320×900 on the right.**
- **Panel top:** cash · lives · round `23/60` · pause/settings button.
- **Shop view** (nothing selected):
  - a 3-column grid of tower cards (icon, price)
  - cards are greyed out when unaffordable, with a lock icon and "Lvl N" when locked
  - hero card first if one was picked
- **Tower view** (a tower is selected):
  - name + flavor line
  - **damage-type icon** and badges for **Camo** / **Air** / **Ground**
  - **pop count**
  - **targeting toggle** (First/Last/Strong/Close)
  - two upgrade path columns with 4 tier pips each, and the next-upgrade card: name, description, **stat deltas** ("Rate 0.80s → 0.60s"), cost, or a lock reason ("Path capped", "Needs 300 tower XP")
  - **Sell $N** button
- **Panel bottom:** big **Start / Fast-forward** button (1×→2×→3×) plus an **Auto-start** toggle.
- **Over the play area:** ability buttons (bottom-left, with cooldown rings), Support Drops (bottom-left, above abilities), boss HP bar (top-center).
- **Mobile:** same layout scaled. Every control ≥ 44 device px. Tap outside a tower to deselect.
- **Settings:** music/SFX volume, **graphics quality Low/High** (Low = particle cap ÷4, no shake, 1× atlas), auto-start default, "Unlock all", export/import save code.

---

## 2. Technical architecture

### 2.1 The key principle: the simulation is separate from rendering
- `src/sim/` is **pure TypeScript with zero Phaser imports**. It runs a deterministic fixed-step simulation (60 ticks/s) with a seeded RNG.
- Phaser only *renders* sim state and forwards input as commands (`placeTower`, `upgrade`, `sell`, `setTargeting`, `useAbility`, `startRound`).
- The sim emits events (`layerPopped`, `unitLeaked`, `roundEnded`, `cashChanged`, ...) that the renderer, audio and UI subscribe to.
- Why it matters:
  1. Fast-forward = more ticks per frame
  2. Headless Node runs for tests and auto-balancing
  3. Agents can work on sim and visuals in parallel without conflicts
  4. Saves are just serialized sim state
  5. Co-op would be possible later

### 2.2 Stack and tooling
- **Vite + TypeScript (strict)**, **Phaser** (latest stable; check v4 status, otherwise 3.x)
- **zod** schemas for all data (towers, units, rounds, maps, heroes, research) so typos fail fast
- **Vitest** for sim unit and golden-replay tests. **Playwright** for smoke tests (desktop + mobile viewport)
- **ESLint + Prettier**. `npm run check` = typecheck + lint + test (every agent must pass it before finishing)
- **vite-plugin-pwa** for the manifest and offline service worker
- **lz-string** for compact save export codes
- **jsfxr** for SFX
- **free-tex-packer-core** + **sharp** (build script) to rasterize SVGs into a 2× atlas

### 2.3 Folder layout
```
breachline/
  CLAUDE.md                 # rules for agents (see file)
  PLAN.md                   # this file
  src/
    sim/                    # PURE TS, no Phaser
      world.ts              # tick(), command queue, event emitter
      rng.ts
      path.ts               # arc-length parameterized polylines, distance→position
      spatial.ts            # uniform grid for range queries
      units.ts              # spawn, move, damage, split, modifiers
      towers.ts             # targeting, attack behaviors, upgrades, abilities
      projectiles.ts        # pooled projectiles, pierce, hit tracking
      behaviors/            # attack behaviors: single, burst, chain, aoe, freeze, drone, economy
      rounds.ts
      economy.ts
      heroes.ts
      placement.ts          # footprint vs path/no-build/towers
      serialize.ts
    data/
      units.ts  towers/*.ts  heroes.ts  research.ts  challenges.ts
      rounds/standard.ts  maps/*.json  schemas.ts
    game/                   # Phaser layer
      scenes/ Boot, Preload, Menu, MapSelect, Loadout, Game, Hud, Research, Settings, Sandbox
      render/ UnitView, TowerView, ProjectileView, Fx (pooled sprites, interpolation)
      input/  placement (drag/ghost/confirm), selection, hotkeys
      ui/     shop, upgrade panel, buttons, rotate overlay, safe-area layout
    meta/                   # save/load (IndexedDB), export codes, progression, unlocks
    audio/                  # sfx presets, music manager, mobile audio unlock
  assets/svg/  assets/audio/
  tools/
    build-atlas.ts          # svg → atlas png+json
    map-editor/             # dev-only page: draw paths/air lane/no-build zones → JSON
    balance-runner.ts       # headless: bots play rounds, prints report
    round-gen.ts            # RBE budget → round groups
  tests/  sim/*.test.ts  e2e/*.spec.ts
```

### 2.4 Simulation details
- **Movement:** each unit stores `distance` along its lane. Position comes from the precomputed arc-length table, which makes "First/Last" targeting trivial.
- **Targeting:** spatial grid query by range → filter by `targets` (ground/air), camo detection and immunity → pick by mode.
- **Hit tracking:** each projectile keeps a small set of unit IDs it already hit, so pierce doesn't double-hit children it just spawned.
- **Splitting:** children spawn at the parent's distance with a tiny spread. **Overkill damage carries into children** (like BTD).
- **Data-oriented:** pooled arrays and no per-tick allocations, so 1,500+ units stay at 60fps on an iPhone 13.
- **Behaviors:** composition, not inheritance. A tower = stats + a list of behavior modules. Upgrades are data patches (`{ set: {...}, add: {...}, addBehavior: ... }`).

### 2.5 Rendering, mobile and PWA
- Logical resolution **1600×900** (16:9), scaled with `Phaser.Scale.FIT`. HUD respects `env(safe-area-inset-*)` for the iPhone notch.
- Render interpolation between sim ticks. Fast forward: 1× / 2× / 3×.
- **Touch placement:** tap a tower in the shop → a ghost follows your finger, **drawn offset above it** so the finger doesn't cover it → range circle turns red or green → on mobile a **✓ / ✕ confirm** appears; on PC, click to place.
- Touch targets are at least 44px. Hotkeys on PC (1–8 for towers, `,`/`.` for upgrades, Space for start/fast-forward, Tab for targeting).
- Portrait → full-screen "rotate your device" overlay, and the sim auto-pauses.
- Auto-pause on `visibilitychange`.
- PWA manifest: `display: fullscreen`, `orientation: landscape`, icons, offline precache. Call `navigator.storage.persist()`.
- Particle caps by device tier: detect a low tier by measured frame time over the first 5 seconds, and suggest **Graphics: Low**.

### 2.6 Saves
- **IndexedDB** with a versioned schema plus migrations: profile (level, XP, shards, unlocks, research, medals, settings) and in-progress match snapshots (autosave at each round end, so a closed tab resumes).
- **Export code:** JSON → lz-string → base64 + checksum. Settings → "Copy Save Code" / "Import Save Code". This is how you move progress between PC and iPhone.

### 2.7 Art pipeline
- Claude writes flat SVGs in `assets/svg/` with a shared palette (`assets/palette.json`). Units are readable shapes: Spark is a small orb, Plated is a hex with rivets, bosses are big ships.
- Each tower has a **base + turret head** (the head rotates) plus a visual change at T3 and T4 for each path.
- `npm run atlas` rasterizes to 1× and 2× atlases. Effects (muzzle flash, explosions, lightning) are mostly procedural Phaser graphics and particles.
- Map backgrounds are SVG, rasterized to 1600×900 @2×.

### 2.8 Audio
- `src/audio/sfx.ts` holds jsfxr parameter presets, baked to buffers at boot. Includes pop variations, which are throttled (max N per 50ms) so 500 pops don't clip.
- Music: 2–3 CC0 tracks (menu, in-game, boss). Mobile audio unlocks on the first tap. Separate SFX and music volume sliders.

### 2.9 Dev setup, deploy and browser support
- Development happens on the **MacBook Air**. Use the iOS Simulator plus a real iPhone via Safari Web Inspector. Test Android Chrome with Chrome remote debugging, or a friend's phone using the preview URL.
- **GitHub repo → Cloudflare Pages.** `main` = production URL; every branch/PR gets a **preview URL**. Wave branches are playtested on your phone from their preview URL *before* the Fable gate, and the URL goes in the gate inputs.
- **Support matrix:** iPhone Safari (iOS 17+), Android Chrome, Desktop Chrome/Edge, Desktop Safari, Desktop Firefox. Playwright runs Chromium, WebKit and Firefox, plus mobile-landscape emulation (iPhone 13 and Pixel 7 profiles).
- Friends get the link plus an "Add to Home Screen" tip.

---

## 3. Team, workflow and phased build plan (for Claude Code)

### 3.1 The team
| Role | Model | Agent file | What it does | What it does NOT do |
|---|---|---|---|---|
| **Orchestrator** | Opus (main session) | — | Reads the plan, writes task cards, spawns workers, merges worktrees, routes review findings | Write large amounts of content itself |
| **Reviewer** | **Fable** | `.claude/agents/fable-reviewer.md` | Gate reviews at the end of each phase/wave, contract design review, diagnosis of escalated bugs, balance sign-off. Gives a verdict and ranked findings, with each finding assigned to Opus or Sonnet | Write production code (read-only, apart from its review file) |
| **Engineers** | **Opus** | `.claude/agents/opus-engineer.md` | Hard technical work: sim core, math, performance, determinism, systems the rest depends on, save migrations, PWA, balance runner, integration, fixing BLOCK findings | Repetitive content (data entry, SVG batches, UI boilerplate) |
| **Builders** | **Sonnet** | `.claude/agents/sonnet-builder.md` | Bulk coding against frozen interfaces: tower and upgrade data, behaviors built from existing parts, unit roster and rounds, SVG art, UI scenes, audio presets, map JSON, tests from specs | Changing contracts, schemas or sim core files |

**Rule of thumb for routing a task:**
- If it needs new architecture, tricky math, performance or determinism reasoning, or touches frozen contracts → **Opus**.
- If it fills in a pattern that already exists, or the spec is concrete enough to write tests from → **Sonnet**.
- If it is a judgment call about quality, correctness or plan conformance → **Fable**.

### 3.2 The work loop (every task)
1. **Task card:** the Orchestrator writes `docs/tasks/<id>.md` with the goal, owned directories, acceptance criteria as testable bullets, the model tier, and dependencies.
2. **Build:** the assigned worker implements it in its own git worktree, adds tests, runs `npm run check` until green, and appends a summary to `docs/CHANGELOG-agents.md`.
3. **Merge:** the Orchestrator merges finished worktrees into an integration branch `wave/<n>` and runs the full checks plus e2e.
4. **Gate review (Fable):** Fable reviews the **whole wave's diff plus its task cards** in one pass (batched, not per commit, to save usage). It writes `docs/reviews/<gate>.md` with:
   - a verdict: `PASS` / `PASS WITH FIXES` / `BLOCK`
   - findings, most severe first, each with file:line, why it matters, the fix direction, and `owner: opus | sonnet`
5. **Fix:** the Orchestrator turns findings into task cards for the named owner tier.
6. **Delta review:** Fable re-checks only the fixed findings. When it passes, `wave/<n>` merges to `main` and gets a tag.

**Escalation ladder:**
- A Sonnet builder fails the same acceptance criterion twice → hand it to Opus.
- An Opus engineer is stuck after two attempts, or a bug is non-deterministic or performance-related and unclear → Fable diagnoses it read-only and writes a root-cause note with a fix plan → Opus implements it.

### 3.3 Fable's review checklist (used at every gate)
1. **Plan conformance:** does it match PLAN.md (rules, numbers in data, the paths v2 upgrade rule: 3×5, one path to T5, one to T2, never 3-3-0)?
2. **Golden rules:** no Phaser or DOM in `src/sim`, no `Math.random`/`Date.now` in sim, no tuning constants in logic, no per-tick allocations in hot paths
3. **Determinism:** golden replays stable, same seed gives the same result
4. **Tests:** do the tests actually prove the acceptance criteria, or just pass?
5. **Performance:** spot-check hot paths. Check the round-80 frame time when relevant
6. **Mobile UX:** touch targets, ghost offset, safe areas, rotate overlay, audio unlock
7. **Maintainability:** duplication that Sonnet should consolidate, files owned by the wrong agent, contract drift
8. **IP:** no BTD names, assets or sounds

### 3.4 Review gates
| Gate | When | Focus | Why Fable here |
|---|---|---|---|
| **G0** | After Phase 0 | Schemas, event names, behavior interface, upgrade-patch format | These get frozen; a bad contract costs the most to fix later |
| **G1** | After Phase 1 | Sim correctness (splitting, overkill, pierce), determinism, mobile input, test quality. **Freeze contracts on PASS** | Everything in Phase 2 builds on this |
| **G2a** | After Wave 2.0 (Opus primitives) | Behavior primitives, multi-lane, modifiers engine, ability system | Sonnet will copy these patterns 50+ times |
| **G2b** | After Wave 2.1 (Sonnet content) | Content consistency, data validity, art and UI quality, duplicated code | Catches mistakes repeated across batches of content |
| **G3** | After Phase 3 | Save schema and migrations, progression loops, resume reliability | Save bugs destroy player progress |
| **G4** | Before release | Balance reports, iPhone 13 performance, PWA/offline, end-to-end plan audit | Final sign-off |

### 3.5 Phases with assignments

#### Phase 0: Scaffold → G0
- **Opus:** Vite + TS + Phaser, lint, Vitest, Playwright, `npm run check`. `schemas.ts` (zod), `sim/world.ts` (tick, command queue, typed events, RNG), `sim/behaviors/types.ts` interface, upgrade-patch format
- **Sonnet:** folder skeleton, CI scripts, `docs/` templates (task card, review, changelog)
- ✅ **Done when:** `npm run dev` shows an empty Game scene, checks are green, and **G0 PASS**

#### Phase 1: Vertical slice → G1 (contract freeze)
- **Opus:**
  - arc-length paths, spatial grid
  - units with splitting and overkill, projectile pierce and hit tracking
  - targeting modes, placement validation, upgrade engine with the 2×4 rule
  - economy and rounds 1–10, fast-forward, render interpolation, touch placement (ghost + confirm)
- **Sonnet:**
  - Pulse Turret data (paths A/B, T1–T2), placeholder art
  - basic HUD (cash, lives, round, start/FF), win/lose screens, rotate overlay
  - unit tests from Opus's spec list
- ✅ **Done when:** playable on PC and iPhone Safari (`npm run dev -- --host`) at 60fps, and **G1 PASS** → contracts frozen

#### Phase 2: Content
**Wave 2.0, Opus primitives (2 Opus engineers in parallel) → G2a**
- *Opus-1:* behavior primitives for burst, AoE/splash, chain, freeze/slow, beam/line pierce, **ramping lock-on beam** (Laser Lance), DoT, stun, plus aura and buff stacking
- *Opus-2:* drone/orbiter AI, economy behavior, activated-ability system (cooldowns, targeted abilities), unit modifiers engine (camo/regen/flying/fortified + immunities), multi-lane paths + air lane, RBE calculator, data-driven round runner
- Each primitive ships with a **reference example** and a doc comment block, so Sonnet has a pattern to copy

**Wave 2.1, Sonnet content (5–6 Sonnet builders in parallel) → G2b**

| Builder | Owns | Delivers |
|---|---|---|
| **S-Towers-I** | `data/towers/{scatter,sniper,missile,laser}` | Towers 2–4 + 9, all upgrades and abilities using the primitives, tests |
| **S-Towers-II** | `data/towers/{cryo,arc,drone,ore}` | Towers 5–8, tests |
| **S-Swarm** | `data/units.ts`, `data/rounds/`, `tools/round-gen.ts` | Full roster with bosses, rounds 1–80 |
| **S-Maps** | `data/maps/`, `tools/map-editor/` | Dev map editor (Opus already did the path math), 3 maps |
| **S-Art** | `assets/svg/`, `tools/build-atlas.ts`, `game/render/Fx` | All SVGs, upgrade-tier visuals, map backgrounds, atlas, VFX |
| **S-UI-Audio** | `game/ui/`, menu scenes, `src/audio/` | Shop, upgrade panel, menus, settings, SFX/music |

- If a builder needs a new primitive → `docs/requests.md` → an Opus task, never a local hack.
- ✅ **Done when:** all 9 towers, the full roster and 3 maps work in Sandbox with real art and sound, and **G2b PASS**

#### Phase 3: Systems → G3
- **Opus:**
  - IndexedDB save + versioned migrations, lz-string export codes with checksum
  - mid-match autosave/resume
  - hero framework (XP, leveling, ability hooks), tower XP gating
  - Freeplay scaling formula, Challenge rule modifiers engine
- **Sonnet:**
  - Rook and Vega data and art
  - research tree content + scene, Support Drops, 5 Challenge definitions
  - Sandbox panel, medals and map-select UI, settings (export/import UI, "Unlock all" toggle)
- ✅ **Done when:** a fresh profile progresses from level 1, export/import round-trips between PC and phone, a closed tab resumes, and **G3 PASS**

#### Phase 4: Balance, polish, ship → G4
- **Opus:**
  - headless `balance-runner.ts` with 4+ bot strategies and the report format
  - performance pass (round 80 under 16ms on iPhone 13, profiled with Safari Web Inspector from the MacBook)
  - PWA/service worker, deploy pipeline
- **Sonnet:**
  - data-only tuning passes driven by the runner reports (many iterations, which is cheap on Sonnet)
  - 5-step tutorial, juice and polish, icons/manifest, README for friends
- **Fable:** G4 reviews the balance reports (is Hard fair? any dominant tower?), performance numbers, PWA test results, and does a final plan audit
- **Balance target, one-type wins (Orchestrator decision, G5 D3, 2026-11-29):** "no win where one tower type does more than 80% of the damage" applies to **mixed builds** (generalist, spotter, furnace and the other multi-tower bots). Single-tower bots such as `drone-air` are a Drone build by design: they may reach r80 and **win rarely** on Hard `default` (about 1 in 4 runs per cell or less), and such a win counts as a known issue, not a missed target. A tower that dominates mixed builds is still a finding.
- ✅ **Done when:** **G4 PASS**, the site is deployed, and friends can install it and play

#### Phase 5: Stretch
More towers (Radar Array, Laser Lance, Gravity Well, Repair Bay), more maps, a 3×5 path "v2", daily seeded challenge, skins, boss rush. Same loop: Opus primitive → Sonnet content → Fable gate.

### 3.6 Usage budget
- **Fable (most expensive):** about 6 gate reviews + delta reviews + rare escalations. Always give it the wave diff, task cards and test/balance output. **Never** ask it to "explore the repo."
- **Opus:** roughly 30% of the code but the hardest 30%. Also orchestration and merges.
- **Sonnet:** roughly 70% of the lines written. Run as many in parallel as your usage allows.
- **Natural pause points:** every gate. If usage runs low, stop after a gate's delta review so `main` is always in a known-good state.

---

## 4. Risks and mitigations
| Risk | Mitigation |
|---|---|
| Mobile performance in late rounds | Data-oriented sim, pooling, atlas batching, particle caps, early perf tests in Phase 1 |
| Balance spiraling | Headless balance runner plus data-only tuning. Never hardcode numbers in logic |
| Parallel agents conflicting | Frozen contracts after G1, strict directory ownership, worktrees, merges only by the Orchestrator |
| Sonnet copies a flawed pattern 50× | Opus builds primitives first, Fable reviews them at G2a, then Sonnet copies |
| iOS Safari quirks (audio, orientation lock, storage eviction) | Audio unlock on tap, rotate overlay instead of a lock, export codes as backup |
| Running out of Claude usage | Fable only at gates with focused inputs; Sonnet for bulk; pause at gate boundaries (§3.6) |
| IP | Original names, art and theme. BTD is inspiration for mechanics only. No Ninja Kiwi assets, names or sounds |

---

## 5. Open questions
None blocking. Tunables (exact costs, XP thresholds, round compositions) are settled by the balance runner in Phase 4, not by guessing.
If a worker hits a design question this doc doesn't answer, it writes the question to `docs/requests.md` and uses the closest BTD5 behavior as the default until the user decides.
