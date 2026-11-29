/**
 * Upgrade stat deltas for the tower panel ("Fire interval 0.95s → 0.76s"). Pure: compares the
 * current effective loadout with the next tier's (both resolved by the sim's content compiler,
 * `CompiledTower.loadouts[tierIndex(tiers)]`), so the numbers always match what the sim runs.
 * Unit-tested in tests/game/statDeltas.test.ts.
 *
 * Covered: range, and for each projectile behavior present in both loadouts: fire interval,
 * shots per volley, pierce, damage. Unchanged stats are omitted. With more than one projectile
 * behavior, labels are prefixed with the behavior id.
 * P2-02: `drone` behaviors (drones, fire interval, pierce, damage, drone range) and `economy`
 * behaviors (income per round in $, round bonus in $, vault capacity in $, interest in %).
 * G6-D (G6 delta D2): every other behavior kind, matched by id + kind like drones (see
 * `kindDeltas`): chain (Rail Sniper hitscan, Arc Coil), burst, beam, rampBeam, cone, pull,
 * aura (buff strength in %, range buffs in px), reveal (radius); volleys (shots per volley);
 * main `status` / `onHit` statuses (duration, slow strength, burn damage, vulnerable bonus); and
 * abilities owned in both loadouts (cooldown, strike damage / pierce, effect durations). When two
 * behaviors produce the same label, both are prefixed with their behavior id ("lance damage").
 */
import type {
  AbilityDef,
  BehaviorDef,
  DamageSpec,
  StatusApplication,
  TowerLoadout,
} from '@data/schemas';
import type { StatDeltaVM } from './port';

type Push = (
  label: string,
  from: number,
  to: number,
  unit: StatDeltaVM['unit'],
  higherIsBetter: boolean,
) => void;

/** Damage per hit: the amount, then the boss / flying multipliers when one changes. */
function damageDeltas(push: Push, label: string, a: DamageSpec, b: DamageSpec): void {
  push(label, a.amount, b.amount, '', true);
  const pct = (m: number): number => Math.round(m * 1000) / 10;
  push(`${label} vs bosses`, pct(a.vsBoss), pct(b.vsBoss), '%', true);
  push(`${label} vs flyers`, pct(a.vsFlying), pct(b.vsFlying), '%', true);
}

const STATUS_NAMES: Record<StatusApplication['status'], string> = {
  freeze: 'Freeze',
  slow: 'Slow',
  stun: 'Stun',
  burn: 'Burn',
  vulnerable: 'Mark',
};

/** One status application (matched by status + stackKey): duration and its strength. */
function statusDeltas(push: Push, a: StatusApplication, b: StatusApplication): void {
  const n = STATUS_NAMES[b.status];
  push(`${n} duration`, a.duration, b.duration, 's', true);
  if (a.status === 'slow' && b.status === 'slow') {
    // factor = speed kept; the player reads "slow 40%" (= speed lost)
    const lost = (f: number): number => Math.round((1 - f) * 1000) / 10;
    push('Slow strength', lost(a.factor), lost(b.factor), '%', true);
  } else if (a.status === 'burn' && b.status === 'burn') {
    push('Burn damage', a.damage.amount, b.damage.amount, '', true);
    push('Burn tick', a.tickInterval, b.tickInterval, 's', false);
  } else if (a.status === 'vulnerable' && b.status === 'vulnerable') {
    push('Mark bonus damage', a.bonusDamage, b.bonusDamage, '', true);
  }
}

const statusKey = (s: StatusApplication): string => `${s.status}:${s.stackKey ?? s.status}`;

function statusListDeltas(
  push: Push,
  a: readonly StatusApplication[],
  b: readonly StatusApplication[],
): void {
  for (const sb of b) {
    const sa = a.find((x) => statusKey(x) === statusKey(sb));
    // a status the tier ADDS to an existing attack reads "Stun duration 0 → 0.8s"
    if (sa) statusDeltas(push, sa, sb);
    else push(`${STATUS_NAMES[sb.status]} duration`, 0, sb.duration, 's', true);
  }
}

type ProjectileSpec = Extract<BehaviorDef, { kind: 'projectile' }>['projectile'];
type SubSpec = NonNullable<ProjectileSpec['onImpact']>;

/** Splash (radius, pierce, splash statuses) of a projectile or a sub-munition. */
function splashDeltas(push: Push, a: ProjectileSpec['splash'], b: ProjectileSpec['splash']): void {
  if (!b) return;
  if (!a) {
    push('Splash radius', 0, b.radius, 'px', true);
    return;
  }
  push('Splash radius', a.radius, b.radius, 'px', true);
  push('Splash pierce', a.pierce, b.pierce, '', true);
  if (a.damage && b.damage) push('Splash damage', a.damage.amount, b.damage.amount, '', true);
  statusListDeltas(
    (l, f, t, u, h) => push(`Splash ${l.toLowerCase()}`, f, t, u, h),
    a.onHit,
    b.onHit,
  );
}

/** Sub-munitions (`onImpact` "Fragments", `onExpire` "Airburst"): count, damage, pierce. */
function subDeltas(push: Push, name: string, a: SubSpec | undefined, b: SubSpec | undefined): void {
  if (!b) return;
  if (!a) {
    push(name, 0, b.count, '', true);
    return;
  }
  push(name, a.count, b.count, '', true);
  push(`${name} damage`, a.projectile.damage.amount, b.projectile.damage.amount, '', true);
  push(`${name} pierce`, a.projectile.pierce, b.projectile.pierce, '', true);
  push(`${name} lifetime`, a.projectile.lifetime, b.projectile.lifetime, 's', true);
}

/**
 * G6-D: what the P2-02 projectile lines (interval, shots, pierce, damage) leave out: boss /
 * flying multipliers, volleys, splash, sub-munitions and on-hit statuses. Drones share it.
 */
function projectileExtras(push: Push, a: ProjectileSpec, b: ProjectileSpec): void {
  const pct = (m: number): number => Math.round(m * 1000) / 10;
  push('Damage vs bosses', pct(a.damage.vsBoss), pct(b.damage.vsBoss), '%', true);
  push('Damage vs flyers', pct(a.damage.vsFlying), pct(b.damage.vsFlying), '%', true);
  splashDeltas(push, a.splash, b.splash);
  subDeltas(push, 'Fragments', a.onImpact, b.onImpact);
  subDeltas(push, 'Airburst', a.onExpire, b.onExpire);
  statusListDeltas(push, a.onHit, b.onHit);
}

/** Optional pierce ("omit = all"): only a change between two set values is a delta. */
function pierceDelta(push: Push, a?: number, b?: number): void {
  if (a !== undefined && b !== undefined) push('Pierce', a, b, '', true);
}

/** Behavior-level range override (falls back to the tower's range, as the sim does). */
function rangeDelta(
  push: Push,
  label: string,
  a: number | undefined,
  b: number | undefined,
  cur: TowerLoadout,
  next: TowerLoadout,
): void {
  if (a !== undefined || b !== undefined) push(label, a ?? cur.range, b ?? next.range, 'px', true);
}

/**
 * G6-D: deltas of one behavior present in both loadouts (same id + kind), for every kind except
 * `projectile` / `drone` / `economy` (handled above, unchanged since P2-02). Labels are plain
 * ("Damage"); `statDeltas` prefixes duplicates.
 */
function kindDeltas(
  push: Push,
  a: BehaviorDef,
  b: BehaviorDef,
  cur: TowerLoadout,
  next: TowerLoadout,
): void {
  switch (b.kind) {
    case 'chain': {
      if (a.kind !== 'chain') return;
      push('Fire interval', a.interval, b.interval, 's', false);
      rangeDelta(push, 'Range', a.range, b.range, cur, next);
      damageDeltas(push, 'Damage', a.damage, b.damage);
      push('Jumps', a.jumps, b.jumps, '', true);
      push('Jump radius', a.jumpRadius, b.jumpRadius, 'px', true);
      const keep = (f: number): number => Math.round(f * 1000) / 10;
      push('Damage kept per jump', keep(a.falloff), keep(b.falloff), '%', true);
      push('Shots per volley', a.volley?.shots ?? 1, b.volley?.shots ?? 1, '', true);
      statusListDeltas(push, a.onHit, b.onHit);
      return;
    }
    case 'burst':
    case 'pull':
    case 'cone': {
      if (a.kind !== b.kind) return;
      // the three share interval / range / pierce / optional damage / status + statuses
      const x = a as Extract<BehaviorDef, { kind: 'burst' | 'pull' | 'cone' }>;
      push('Fire interval', x.interval, b.interval, 's', false);
      rangeDelta(push, 'Range', x.range, b.range, cur, next);
      if (b.kind === 'cone' && x.kind === 'cone') {
        push('Cone angle', x.angle, b.angle, '', true);
        push('Flame length', x.length, b.length, 'px', true);
      }
      if (b.kind === 'pull' && x.kind === 'pull') {
        push('Pull distance', x.distance, b.distance, 'px', true);
        const pct = (m: number): number => Math.round(m * 1000) / 10;
        push('Pull on bosses', pct(x.bossMul), pct(b.bossMul), '%', true);
        push('Regrab cooldown', x.regrabCooldown, b.regrabCooldown, 's', false);
      }
      pierceDelta(push, x.pierce, b.pierce);
      if (x.damage && b.damage) damageDeltas(push, 'Damage', x.damage, b.damage);
      else if (!x.damage && b.damage) push('Damage', 0, b.damage.amount, '', true);
      const main = (v: typeof b): StatusApplication[] => (v.status ? [v.status] : []);
      statusListDeltas(push, [...main(x), ...x.statuses], [...main(b), ...b.statuses]);
      return;
    }
    case 'beam': {
      if (a.kind !== 'beam') return;
      push('Fire interval', a.interval, b.interval, 's', false);
      rangeDelta(push, 'Range', a.range, b.range, cur, next);
      push('Beam length', a.length, b.length, 'px', true);
      push('Beam width', a.width, b.width, 'px', true);
      push('Pierce', a.pierce, b.pierce, '', true);
      damageDeltas(push, 'Damage', a.damage, b.damage);
      statusListDeltas(push, a.onHit, b.onHit);
      return;
    }
    case 'rampBeam': {
      if (a.kind !== 'rampBeam') return;
      push('Fire interval', a.interval, b.interval, 's', false);
      rangeDelta(push, 'Range', a.range, b.range, cur, next);
      push('Beams', a.beams, b.beams, '', true);
      damageDeltas(push, 'Damage', a.damage, b.damage);
      push('Ramp time', a.rampTime, b.rampTime, 's', false);
      const pct = (m: number): number => Math.round(m * 1000) / 10;
      push('Max ramp ×', a.maxScale, b.maxScale, '', true);
      push('Ramp kept on kill', pct(a.retainOnKill), pct(b.retainOnKill), '%', true);
      push('Cross boost', pct(a.crossBoost), pct(b.crossBoost), '%', true);
      push('Overdrive ×', a.overdriveMul, b.overdriveMul, '', true);
      statusListDeltas(push, a.onHit, b.onHit);
      return;
    }
    case 'aura': {
      if (a.kind !== 'aura') return;
      // buff strength as "+x%": mul 1.25 → 25, add.rate 0.1 → 10 (rate add is a fraction)
      const mulPct = (m: number | undefined): number => Math.round(((m ?? 1) - 1) * 1000) / 10;
      const ba = a.buff;
      const bb = b.buff;
      push('Rate buff', mulPct(ba.mul.rate), mulPct(bb.mul.rate), '%', true);
      push('Damage buff', mulPct(ba.mul.damage), mulPct(bb.mul.damage), '%', true);
      push('Pierce buff', mulPct(ba.mul.pierce), mulPct(bb.mul.pierce), '%', true);
      push('Range buff', mulPct(ba.mul.range), mulPct(bb.mul.range), '%', true);
      const addPct = (v: number | undefined): number => Math.round((v ?? 0) * 1000) / 10;
      push('Rate bonus', addPct(ba.add.rate), addPct(bb.add.rate), '%', true);
      push('Damage bonus', ba.add.damage ?? 0, bb.add.damage ?? 0, '', true);
      push('Pierce bonus', ba.add.pierce ?? 0, bb.add.pierce ?? 0, '', true);
      push('Range bonus', ba.add.range ?? 0, bb.add.range ?? 0, 'px', true);
      const sa = a.selector.radius;
      const sb = b.selector.radius;
      if (sa !== undefined && sb !== undefined) push('Aura radius', sa, sb, 'px', true);
      return;
    }
    case 'reveal': {
      if (a.kind !== 'reveal') return;
      rangeDelta(push, 'Reveal radius', a.radius, b.radius, cur, next);
      return;
    }
    default:
      return;
  }
}

/** G6-D: an ability owned in both loadouts: cooldown, then each effect matched by index + kind. */
function abilityDeltas(push: Push, a: AbilityDef, b: AbilityDef): void {
  push('Cooldown', a.cooldown, b.cooldown, 's', false);
  const n = Math.min(a.effects.length, b.effects.length);
  for (let i = 0; i < n; i++) {
    const ea = a.effects[i]!;
    const eb = b.effects[i]!;
    if (ea.effect !== eb.effect) continue;
    if (ea.effect === 'strike' && eb.effect === 'strike') {
      damageDeltas(push, 'Strike damage', ea.damage, eb.damage);
      if (ea.pierce !== undefined && eb.pierce !== undefined) {
        push('Strike pierce', ea.pierce, eb.pierce, '', true);
      }
    } else if (ea.effect === 'applyStatus' && eb.effect === 'applyStatus') {
      statusDeltas(push, ea.status, eb.status);
    } else if (ea.effect === 'grantCash' && eb.effect === 'grantCash') {
      push('Cash', ea.amount, eb.amount, '$', true);
    } else if ('duration' in ea && 'duration' in eb) {
      const da = typeof ea.duration === 'number' ? ea.duration : undefined;
      const db = typeof eb.duration === 'number' ? eb.duration : undefined;
      if (da !== undefined && db !== undefined) push('Duration', da, db, 's', true);
    }
  }
}

type ProjectileBehavior = Extract<BehaviorDef, { kind: 'projectile' }>;

function projectiles(l: TowerLoadout): ProjectileBehavior[] {
  return l.behaviors.filter((b): b is ProjectileBehavior => b.kind === 'projectile');
}

export function statDeltas(cur: TowerLoadout, next: TowerLoadout): StatDeltaVM[] {
  // Every line remembers the behavior (or ability) it came from; '' = the tower itself.
  const lines: (StatDeltaVM & { owner: string })[] = [];
  const pushFor =
    (owner: string): Push =>
    (label, from, to, unit, higherIsBetter) => {
      if (from !== to) lines.push({ label, from, to, unit, higherIsBetter, owner });
    };

  pushFor('')('Range', cur.range, next.range, 'px', true);

  const nextList = projectiles(next);
  const curList = projectiles(cur);
  const prefix = nextList.length > 1;
  for (const nb of nextList) {
    const cb = curList.find((b) => b.id === nb.id);
    if (!cb) continue;
    const push = pushFor(nb.id);
    const p = prefix ? `${nb.id} ` : '';
    const cap = (s: string): string => (prefix ? s.toLowerCase() : s);
    if (nb.range !== undefined || cb.range !== undefined) {
      push(`${p}${cap('Range')}`, cb.range ?? cur.range, nb.range ?? next.range, 'px', true);
    }
    push(`${p}${cap('Fire interval')}`, cb.interval, nb.interval, 's', false);
    push(`${p}${cap('Shots')}`, cb.count, nb.count, '', true);
    push(`${p}${cap('Pierce')}`, cb.projectile.pierce, nb.projectile.pierce, '', true);
    push(
      `${p}${cap('Damage')}`,
      cb.projectile.damage.amount,
      nb.projectile.damage.amount,
      '',
      true,
    );
  }
  // P2-02: drones and economy (matched by behavior id and kind)
  for (const nb of next.behaviors) {
    const cb = cur.behaviors.find((b) => b.id === nb.id && b.kind === nb.kind);
    if (!cb) continue;
    const push = pushFor(nb.id);
    if (nb.kind === 'drone' && cb.kind === 'drone') {
      push('Drones', cb.count, nb.count, '', true);
      push('Drone fire interval', cb.interval, nb.interval, 's', false);
      push('Drone range', cb.range, nb.range, 'px', true);
      push('Pierce', cb.projectile.pierce, nb.projectile.pierce, '', true);
      push('Damage', cb.projectile.damage.amount, nb.projectile.damage.amount, '', true);
    } else if (nb.kind === 'economy' && cb.kind === 'economy') {
      push('Income per round', cb.amount * cb.payouts, nb.amount * nb.payouts, '$', true);
      push('Round bonus', cb.roundEndBonus, nb.roundEndBonus, '$', true);
      push('Vault size', cb.vault?.capacity ?? 0, nb.vault?.capacity ?? 0, '$', true);
      const pct = (v: number | undefined): number => Math.round((v ?? 0) * 1000) / 10;
      push('Interest', pct(cb.vault?.interest), pct(nb.vault?.interest), '%', true);
    }
  }
  // G6-D: every other kind, the projectile / drone extras, then abilities.
  for (const nb of next.behaviors) {
    const cb = cur.behaviors.find((b) => b.id === nb.id && b.kind === nb.kind);
    const pf = pushFor(nb.id);
    if (!cb) {
      // a NEW aura reads as its buff from zero ("Rate buff 0 → 30%"); other new behaviors are
      // told by the tier description
      if (nb.kind === 'aura') {
        kindDeltas(pf, { ...nb, buff: { ...nb.buff, add: {}, mul: {} } }, nb, cur, next);
      }
      continue;
    }
    if (nb.kind === 'projectile' && cb.kind === 'projectile') {
      pf('Shots per volley', cb.volley?.shots ?? 1, nb.volley?.shots ?? 1, '', true);
      projectileExtras(pf, cb.projectile, nb.projectile);
    } else if (nb.kind === 'drone' && cb.kind === 'drone') {
      projectileExtras(pf, cb.projectile, nb.projectile);
      if (cb.strafe && nb.strafe) {
        pf('Strafe damage', cb.strafe.damage.amount, nb.strafe.damage.amount, '', true);
        pf('Strafe pierce', cb.strafe.pierce, nb.strafe.pierce, '', true);
        pf('Strafe length', cb.strafe.length, nb.strafe.length, 'px', true);
      }
    } else if (nb.kind === 'economy' && cb.kind === 'economy') {
      const pct = (v: number | undefined): number => Math.round((v ?? 0) * 1000) / 10;
      pf('Withdraw bonus', pct(cb.vault?.withdrawBonus), pct(nb.vault?.withdrawBonus), '%', true);
    } else kindDeltas(pf, cb, nb, cur, next);
  }
  for (const na of next.abilities) {
    const ca = cur.abilities.find((x) => x.id === na.id);
    if (!ca) continue;
    // ability lines always name the ability ("Supply Drop cooldown")
    const pa = pushFor(`ability:${na.id}`);
    abilityDeltas((l, f, t, u, h) => pa(`${na.name} ${l.toLowerCase()}`, f, t, u, h), ca, na);
  }
  // A label two owners both produce ("Range" of the tower and of a lance) gets the behavior id
  // in front on every behavior line of that label ("lance range"); the tower's own stays plain.
  const owners = new Map<string, Set<string>>();
  for (const d of lines) {
    const set = owners.get(d.label) ?? new Set<string>();
    set.add(d.owner);
    owners.set(d.label, set);
  }
  return lines.map(({ owner, ...d }) =>
    (owners.get(d.label)?.size ?? 0) > 1 && owner !== ''
      ? { ...d, label: `${owner} ${d.label.toLowerCase()}` }
      : d,
  );
}
