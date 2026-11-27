/**
 * Arithmetic-only trigonometry for the sim. `Math.sin/cos/atan2` are not bit-exact across JS
 * engines (and are banned by lint in src/sim), but + - * / and Math.floor/round ARE, so these
 * polynomial versions give identical results everywhere. Accuracy is about 1e-12, far more than
 * gameplay needs. Allocation-free.
 *
 * Only use trig where the sim truly needs an angle FROM data (e.g. a fan of projectiles spread
 * over `spreadDeg`). Directions toward targets never need trig: use the normalized vector
 * (dx, dy) / sqrt(dx² + dy²). Facing angles for rendering are computed by the renderer with
 * Math.atan2 from the aim vector the sim stores (render code may use Math freely).
 */

/** π as a literal (no Math.PI, so the Math allow-list stays minimal). */
export const PI = 3.141592653589793;
const HALF_PI = PI / 2;
const DEG = PI / 180;

/** sin on [-π/4, π/4] (Taylor to x^13). */
function sinPoly(x: number): number {
  const x2 = x * x;
  return (
    x *
    (1 +
      x2 *
        (-1 / 6 +
          x2 *
            (1 / 120 +
              x2 * (-1 / 5040 + x2 * (1 / 362880 + x2 * (-1 / 39916800 + x2 / 6227020800))))))
  );
}

/** cos on [-π/4, π/4] (Taylor to x^14). */
function cosPoly(x: number): number {
  const x2 = x * x;
  return (
    1 +
    x2 *
      (-1 / 2 +
        x2 *
          (1 / 24 +
            x2 *
              (-1 / 720 +
                x2 * (1 / 40320 + x2 * (-1 / 3628800 + x2 * (1 / 479001600 - x2 / 87178291200))))))
  );
}

/** Quadrant (0..3) and the reduced angle for `rad`, written into the module scratch. */
let rq = 0;
let ry = 0;
function reduce(rad: number): void {
  const q = Math.round(rad / HALF_PI);
  ry = rad - q * HALF_PI;
  rq = ((q % 4) + 4) % 4;
}

/** sin of an angle in radians. */
export function sinRad(rad: number): number {
  reduce(rad);
  return rq === 0 ? sinPoly(ry) : rq === 1 ? cosPoly(ry) : rq === 2 ? -sinPoly(ry) : -cosPoly(ry);
}

/** cos of an angle in radians. */
export function cosRad(rad: number): number {
  reduce(rad);
  return rq === 0 ? cosPoly(ry) : rq === 1 ? -sinPoly(ry) : rq === 2 ? -cosPoly(ry) : sinPoly(ry);
}

/** Wrap degrees into [-180, 180) first so large inputs stay accurate. */
const wrapDeg = (deg: number): number => deg - 360 * Math.floor((deg + 180) / 360);

export const sinDeg = (deg: number): number => sinRad(wrapDeg(deg) * DEG);
export const cosDeg = (deg: number): number => cosRad(wrapDeg(deg) * DEG);
