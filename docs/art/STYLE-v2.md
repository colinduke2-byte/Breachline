# Breachline art style v2: "same style, much richer"
(Orchestrator, 2026-11-30. Every Wave 7 art card follows this. Colin's direction: keep the bold outlined cartoon sci-fi look and add depth, detail and light.)

## Keep
- A **dark outline** around every shape: `#141a2b`, 3 px at the native canvas size (2 px on inner detail lines). Never drop the outline.
- **Flat fills**: no gradients except the glow parts below. Readable at a glance, friendly and chunky.
- The existing palette families and each tower's identity color.

## Add
1. **3-tone shading.** Every surface gets:
   - a base tone
   - a shadow tone (base darkened about 25%, hue shifted toward blue) on the bottom-right
   - a rim highlight (base lightened about 30%), as a thin crescent on the top-left edge

   The light always comes from the **top-left**.
2. **Hardware language.** Use:
   - bevelled panels (an inset rectangle one tone darker, with a 1 px highlight on its top edge)
   - bolts and rivets (small circles)
   - vents (2–4 parallel slots)
   - cable runs
   - hazard stripes on bases (sparingly)

   Every tower base sits on a **round or octagonal pad** with a visible lip.
3. **Glow parts.** Lenses, coils, energy cells and exhaust go in their own `<g id="glow">`, using the bright accent color plus a white core dot. These are the only parts the bloom pass should catch, so non-glow fills keep every channel at or below 0.93 (237/255): the bloom threshold is per channel (G7 F2).
4. **Silhouette first.** Each tower and enemy type must be identifiable from its black outline alone. No two types share a footprint shape.
5. **Tier progression.**
   - T1–T2 mods: add parts to the base (plates, antennae, extra cells).
   - T3: the head visibly changes shape.
   - T4: bigger, with more barrels/emitters.
   - T5: a crown or halo element that breaks the silhouette, about 15% more mass, a second glow color (gold `#ffd54a` trim) and an aura ring baked under the base.

   Each path has its own motif:
   - A = power/size
   - B = speed/multiples
   - C = utility/tech (antennae, dishes, rings)

## Accent colors (glow parts)
| Tower | Accent | Tower | Accent |
|---|---|---|---|
| Pulse Turret | `#4fd8ff` cyan | Missile Battery | `#ff7a3d` orange |
| Laser Lance | `#ff4f8b` magenta | Arc Coil | `#b98cff` violet |
| Cryo Emitter | `#9ef0ff` ice | Inferno | `#ffb02e` flame |
| Rail Sniper | `#c8ff4f` lime | Gravity Well | `#7d5cff` indigo |
| Scatter Node | `#ffd54a` yellow | Radar Array | `#5effc2` mint |
| Drone Bay | `#5ea8ff` blue | Ore Extractor | `#ffcf6b` gold |

## Enemies
- No more "circle with an eye". Each type gets a distinct outline shape:
  - Spark: a dart/arrowhead
  - Plated: a hex-armored beetle with visible plates
  - Carrier: a heavy hull with bay doors and engine pods
  - the others follow the same idea in 7B
- Units keep a **readable face/eye** as a secondary detail only.
- They use the same 3-tone shading, and engines/cores go in a `glow` group.
- Pop frames: the shape fractures into 3–5 outlined shards; no generic burst.
- Damage frames (bosses): progressive cracks and exposed glowing internals.

## Maps
- Ground: 3+ tones in large soft-edged patches (noise blobs), plus a fine texture (pebbles, grass tufts, plates).
- The path has a worn border (a darker 6–10 px band and broken edge stones) and casts a slight drop shadow onto the ground.
- Height: at least one raised plateau, cliff or berm with a lit top face and a shadowed side face.
- At least 3 ambient prop types, clustered (not evenly sprinkled). No empty patch larger than about 200 px except buildable plazas that are designed to be clear.
- The spawn rift and base pad are detailed set pieces with glow parts.
- **Never move** the path, pads, blockers or buildable areas: map JSON is untouched.

## Sizes
- Keep every file's canvas size and anchor. The render layer draws towers about 25% bigger, so detail must read at about 70 px on screen; avoid sub-2 px details.

## Readability rules (added after the first sheets, binding)
The first sheets went dark, grey and busy, which loses what Colin likes about the style. So:
- **Pads stay light**, like the 1.2.0 art: light steel `#c9d3ea` / `#9aa6c4` with a darker lip. A quiet stage: at most 4 bolts and one inset per side. No dark pads, and no turntable races or vent rows on the pad.
- **The head is the hero:** big bold shapes, a silhouette that clearly overhangs the pad, the identity color large and obvious (e.g. the Laser is a long magenta-lensed lance, the Sniper a very long rail).
- **Nothing under about 3 px** at the 96 px canvas.
- **Tiers differ by big shapes** (mass, barrel count, fins/dishes/crowns), not small details.
- **Judge on the 70 px row:** the new art must read *more* clearly than the old.
- **Palette:** the `p2-13` palette test will be widened at merge for the STYLE-v2 tones. Ignore that one failure.

## Process notes (G7 F9)
- Wave 7 art was produced by throwaway generator scripts outside the repo; **the committed SVGs are the source of truth**. Hand-edit them, or write a new generator, for future changes.
- `assets/palette.json` `styleV2` lists the shading colours of the Wave 7 art, so the palette tests now only catch colours outside that set. `tests/ui/g7-bloom-contract.test.ts` enforces the bloom cap on map backgrounds.
