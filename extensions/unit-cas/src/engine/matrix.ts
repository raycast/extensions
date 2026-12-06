// Matrices: arithmetic, the TI-Nspire matrix functions, and matrices with unknowns.
//
// Exact algorithms (products, inverses, determinants, row reduction, LU) are written once over a small "ring" interface
// and run on evaluated values (exact fractions, decimals, units, complex numbers) or on the algebra layer's fractions
// (matrices with unknowns). Eigenvalues, QR and functions of a matrix (e^A, sin A, √A, ln A) are numeric, like the
// Nspire's.

import { Node, walk } from "./ast";
import {
  ANGLE_FACTOR,
  BinOp,
  Env,
  EvalError,
  Mat,
  Value,
  binop,
  cplx,
  evaluate,
  lookupVar,
  mapMat,
  negate,
  q,
  registerFunction,
  registerMatrixHook,
  setMatrixOps,
  zipMat,
} from "./evaluate";
import { valueToNode } from "./format";
import * as N from "./num";
import { Algebra, Frac, SYMBOLIC_FUNCTIONS, fracOf, isZeroFrac } from "./symbolic";
import { isDimless } from "./units";

// ---------------------------------------------------------------- rings

interface Ring<T> {
  zero(): T;
  one(): T;
  add(a: T, b: T): T;
  sub(a: T, b: T): T;
  mul(a: T, b: T): T;
  div(a: T, b: T): T;
  neg(a: T): T;
  isZero(a: T): boolean;
  /** The size of a known number, for choosing pivots; null for an expression. */
  mag(a: T): number | null;
  /** A whole number, for powers. */
  int(a: T): bigint | null;
  fromInt(k: number): T;
}

type Grid<T> = T[][];

function magOf(v: Value): number | null {
  if (v.k === "q") return Math.abs(N.toF(v.num));
  if (v.k === "c") return Math.hypot(N.toF(v.re), N.toF(v.im));
  return null;
}

/** Evaluated values. `tol`: decimals this small count as zero during elimination. */
function valueRing(env: Env, tol = 0): Ring<Value> {
  return {
    zero: () => q(N.ZERO),
    one: () => q(N.ONE),
    add: (a, b) => binop("add", a, b, env),
    sub: (a, b) => binop("sub", a, b, env),
    mul: (a, b) => binop("mul", a, b, env),
    div: (a, b) => binop("div", a, b, env),
    neg: negate,
    isZero: (a) => {
      if (a.k === "q" && a.num.e) return a.num.n === 0n;
      const m = magOf(a);
      return m !== null && m <= tol;
    },
    mag: magOf,
    int: (a) => {
      if (a.k !== "q" || !isDimless(a.dim)) return null;
      if (a.num.e) return a.num.d === 1n ? a.num.n : null;
      return Number.isInteger(a.num.v) && Math.abs(a.num.v) < 2 ** 53 ? BigInt(a.num.v) : null;
    },
    fromInt: (k) => q(N.int(k)),
  };
}

function constOf(f: Frac): N.Num | null {
  if (isZeroFrac(f)) return N.ZERO;
  const n = f.n.get(""),
    d = f.d.get("");
  if (f.n.size !== 1 || f.d.size !== 1 || !n || !d) return null;
  return N.div(n.c, d.c);
}

/** The algebra layer's fractions, for matrices with unknowns. */
function fracRing(alg: Algebra): Ring<Frac> {
  return {
    zero: () => fracOf(N.ZERO),
    one: () => fracOf(N.ONE),
    add: (a, b) => alg.add(a, b),
    sub: (a, b) => alg.sub(a, b),
    mul: (a, b) => alg.mul(a, b),
    div: (a, b) => {
      if (isZeroFrac(b)) throw new EvalError("Division by zero");
      return alg.div(a, b);
    },
    neg: (a) => alg.neg(a),
    isZero: isZeroFrac,
    mag: (a) => {
      const c = constOf(a);
      return c ? Math.abs(N.toF(c)) : null;
    },
    int: (a) => {
      const c = constOf(a);
      return c && c.e && c.d === 1n ? c.n : null;
    },
    fromInt: (k) => fracOf(N.int(k)),
  };
}

// ---------------------------------------------------------------- generic algorithms

const rowsOf = <T>(m: Grid<T>) => m.length;
const colsOf = <T>(m: Grid<T>) => m[0]?.length ?? 0;
const isSquare = <T>(m: Grid<T>) => rowsOf(m) === colsOf(m);

function requireSquare<T>(m: Grid<T>, what: string) {
  if (!isSquare(m)) throw new EvalError(`${what} needs a square matrix`);
}

const copy = <T>(m: Grid<T>): Grid<T> => m.map((r) => [...r]);

function transpose<T>(m: Grid<T>): Grid<T> {
  return m[0].map((_, j) => m.map((r) => r[j]));
}

function identity<T>(R: Ring<T>, n: number): Grid<T> {
  return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? R.one() : R.zero())));
}

const isExactZero = <T>(R: Ring<T>, x: T) => R.isZero(x) && R.mag(x) === 0;

function gMul<T>(R: Ring<T>, a: Grid<T>, b: Grid<T>): Grid<T> {
  if (colsOf(a) !== rowsOf(b))
    throw new EvalError(`Dimension mismatch: cannot multiply ${dimText(a)} by ${dimText(b)}`);
  return a.map((row) =>
    // Skip only exact zeros: the ring's tolerance is for choosing pivots, and a tiny entry can meet a huge one.
    b[0].map((_, j) => row.reduce((acc, x, k) => (isExactZero(R, x) ? acc : R.add(acc, R.mul(x, b[k][j]))), R.zero())),
  );
}

const dimText = <T>(m: Grid<T>) => `${rowsOf(m)}×${colsOf(m)}`;

/**
 * The pivot row for column `col` among rows from..end: the largest number (partial pivoting, as the Nspire does),
 * else the first non-zero entry, preferring plain numbers over expressions.
 */
function pivotRow<T>(R: Ring<T>, m: Grid<T>, col: number, from: number): number {
  let best = -1,
    bestMag = -1,
    symbolic = -1;
  for (let r = from; r < m.length; r++) {
    const x = m[r][col];
    if (R.isZero(x)) continue;
    const g = R.mag(x);
    if (g === null) {
      if (symbolic < 0) symbolic = r;
    } else if (g > bestMag) {
      best = r;
      bestMag = g;
    }
  }
  return best >= 0 ? best : symbolic;
}

/** Row echelon form (reduced: zeros above the pivots too). Pivots are scaled to 1. */
function gEchelon<T>(R: Ring<T>, src: Grid<T>, reduced: boolean): Grid<T> {
  const m = copy(src);
  let r = 0;
  for (let c = 0; c < colsOf(m) && r < m.length; c++) {
    const p = pivotRow(R, m, c, r);
    if (p < 0) {
      for (let i = r; i < m.length; i++) m[i][c] = R.zero();
      continue;
    }
    [m[r], m[p]] = [m[p], m[r]];
    const pv = m[r][c];
    m[r] = m[r].map((x, j) => (j === c ? R.one() : j < c ? R.zero() : R.div(x, pv)));
    for (let i = reduced ? 0 : r + 1; i < m.length; i++) {
      if (i === r || R.isZero(m[i][c])) {
        if (i !== r) m[i][c] = R.zero();
        continue;
      }
      const f = m[i][c];
      m[i] = m[i].map((x, j) => (j === c ? R.zero() : j < c ? x : R.sub(x, R.mul(f, m[r][j]))));
    }
    r++;
  }
  return m;
}

function gInverse<T>(R: Ring<T>, a: Grid<T>): Grid<T> {
  requireSquare(a, "The inverse");
  const n = a.length;
  const aug = a.map((row, i) => [...row, ...identity(R, n)[i]]);
  const red = gEchelon(R, aug, true);
  for (let i = 0; i < n; i++) if (R.isZero(red[i][i])) throw new EvalError("Singular matrix");
  return red.map((row) => row.slice(n));
}

/** The determinant by elimination (exact numbers stay exact). */
function gDetElim<T>(R: Ring<T>, src: Grid<T>): T {
  const m = copy(src);
  const n = m.length;
  let det = R.one();
  for (let c = 0; c < n; c++) {
    const p = pivotRow(R, m, c, c);
    if (p < 0) return R.zero();
    if (p !== c) {
      [m[c], m[p]] = [m[p], m[c]];
      det = R.neg(det);
    }
    const pv = m[c][c];
    det = R.mul(det, pv);
    for (let i = c + 1; i < n; i++) {
      if (R.isZero(m[i][c])) continue;
      const f = R.div(m[i][c], pv);
      for (let j = c + 1; j < n; j++) m[i][j] = R.sub(m[i][j], R.mul(f, m[c][j]));
    }
  }
  return det;
}

/** Cofactor expansion, which needs no division: determinants with unknowns come out as plain polynomials. */
function gDetExpand<T>(R: Ring<T>, m: Grid<T>): T {
  const n = m.length;
  if (n === 0) return R.one();
  if (n === 1) return m[0][0];
  if (n === 2) return R.sub(R.mul(m[0][0], m[1][1]), R.mul(m[0][1], m[1][0]));
  // Expand along the row with the most zeros.
  let row = 0,
    zeros = -1;
  m.forEach((r, i) => {
    const z = r.filter((x) => R.isZero(x)).length;
    if (z > zeros) [row, zeros] = [i, z];
  });
  let acc = R.zero();
  for (let j = 0; j < n; j++) {
    const x = m[row][j];
    if (R.isZero(x)) continue;
    const minor = m.filter((_, i) => i !== row).map((r) => r.filter((_, k) => k !== j));
    const term = R.mul(x, gDetExpand(R, minor));
    acc = (row + j) % 2 ? R.sub(acc, term) : R.add(acc, term);
  }
  return acc;
}

function gDet<T>(R: Ring<T>, m: Grid<T>): T {
  requireSquare(m, "det");
  const symbolic = m.some((r) => r.some((x) => !R.isZero(x) && R.mag(x) === null));
  return symbolic && m.length <= 6 ? gDetExpand(R, m) : gDetElim(R, m);
}

/** The inverse; with unknowns, small matrices use the adjugate so entries stay simple fractions. */
function gInv<T>(R: Ring<T>, m: Grid<T>): Grid<T> {
  requireSquare(m, "The inverse");
  const symbolic = m.some((r) => r.some((x) => !R.isZero(x) && R.mag(x) === null));
  if (!symbolic || m.length > 4) return gInverse(R, m);
  const n = m.length;
  const det = gDetExpand(R, m);
  if (R.isZero(det)) throw new EvalError("Singular matrix");
  if (n === 1) return [[R.div(R.one(), det)]];
  return Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => {
      // (A⁻¹)ᵢⱼ = Cⱼᵢ / det
      const minor = m.filter((_, r) => r !== j).map((r) => r.filter((_, k) => k !== i));
      const c = gDetExpand(R, minor);
      return R.div((i + j) % 2 ? R.neg(c) : c, det);
    }),
  );
}

function gPow<T>(R: Ring<T>, m: Grid<T>, k: bigint): Grid<T> {
  requireSquare(m, "A matrix power");
  if (k < 0n) return gPow(R, gInv(R, m), -k);
  if (k > 1n << 20n) throw new EvalError("The matrix power is too large");
  let acc = identity(R, m.length),
    base = m;
  while (k > 0n) {
    if (k & 1n) acc = gMul(R, acc, base);
    k >>= 1n;
    if (k) base = gMul(R, base, base);
  }
  return acc;
}

/** Coefficients of det(x·I − A), constant first (Faddeev–LeVerrier: only divides by whole numbers). */
function gCharPoly<T>(R: Ring<T>, a: Grid<T>): T[] {
  requireSquare(a, "charPoly");
  const n = a.length;
  const c: T[] = new Array(n + 1);
  c[n] = R.one();
  let m: Grid<T> = a.map((r) => r.map(() => R.zero()));
  const I = identity(R, n);
  for (let k = 1; k <= n; k++) {
    m = gMul(R, a, m).map((r, i) => r.map((x, j) => R.add(x, R.mul(c[n - k + 1], I[i][j]))));
    const am = gMul(R, a, m);
    let tr = R.zero();
    for (let i = 0; i < n; i++) tr = R.add(tr, am[i][i]);
    c[n - k] = R.neg(R.div(tr, R.fromInt(k)));
  }
  return c;
}

/** Scalar s and matrix m: s·I + m and friends, as the Nspire reads 2+[[1,2][3,4]]. */
function scalarAsMatrix<T>(R: Ring<T>, s: T, n: number): Grid<T> {
  return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? s : R.zero())));
}

type MV<T> = { m: Grid<T> } | { s: T };

function gArith<T>(R: Ring<T>, op: BinOp, a: MV<T>, b: MV<T>): MV<T> {
  const elementwise = (x: Grid<T>, f: (u: T) => T) => x.map((r) => r.map(f));
  if ("m" in a && "m" in b) {
    switch (op) {
      case "add":
      case "sub":
        if (rowsOf(a.m) !== rowsOf(b.m) || colsOf(a.m) !== colsOf(b.m))
          throw new EvalError(`Dimension mismatch: cannot add ${dimText(a.m)} and ${dimText(b.m)}`);
        return { m: a.m.map((r, i) => r.map((x, j) => (op === "add" ? R.add : R.sub)(x, b.m[i][j]))) };
      case "mul":
        return { m: gMul(R, a.m, b.m) };
      case "div":
        throw new EvalError("Cannot divide by a matrix: multiply by its inverse (^-1), or use ./ for each element");
      case "pow":
        throw new EvalError("A matrix power needs a number as the exponent");
    }
  }
  if ("m" in a && "s" in b) {
    const s = b.s;
    switch (op) {
      case "add":
      case "sub":
        if (!isSquare(a.m))
          throw new EvalError(
            `Matrix ${op === "add" ? "+" : "-"} number needs a square matrix (it adds to the diagonal): use .${op === "add" ? "+" : "-"} for each element`,
          );
        return gArith(R, op, a, { m: scalarAsMatrix(R, s, a.m.length) });
      case "mul":
        return { m: elementwise(a.m, (x) => R.mul(x, s)) };
      case "div":
        return { m: elementwise(a.m, (x) => R.div(x, s)) };
      case "pow": {
        const k = R.int(s);
        if (k === null) throw new EvalError("A matrix power needs a whole number exponent");
        return { m: gPow(R, a.m, k) };
      }
    }
  }
  if ("s" in a && "m" in b) {
    const s = a.s;
    switch (op) {
      case "add":
      case "sub":
        if (!isSquare(b.m))
          throw new EvalError(
            `Number ${op === "add" ? "+" : "-"} matrix needs a square matrix (it adds to the diagonal): use .${op === "add" ? "+" : "-"} for each element`,
          );
        return gArith(R, op, { m: scalarAsMatrix(R, s, b.m.length) }, b);
      case "mul":
        return { m: elementwise(b.m, (x) => R.mul(s, x)) };
      case "div":
        return { m: elementwise(gInv(R, b.m), (x) => R.mul(s, x)) };
      case "pow":
        throw new EvalError("A number to a matrix power is only defined for e^(matrix) and positive bases");
    }
  }
  const x = (a as { s: T }).s,
    y = (b as { s: T }).s;
  switch (op) {
    case "add":
      return { s: R.add(x, y) };
    case "sub":
      return { s: R.sub(x, y) };
    case "mul":
      return { s: R.mul(x, y) };
    case "div":
      return { s: R.div(x, y) };
    case "pow":
      throw new EvalError("Unexpected power");
  }
}

// ---------------------------------------------------------------- decimal linear algebra

type F = number[][];

const fIdentity = (n: number): F =>
  Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => +(i === j)));
const fMul = (a: F, b: F): F => a.map((r) => b[0].map((_, j) => r.reduce((s, x, k) => s + x * b[k][j], 0)));
const fAdd = (a: F, b: F, k = 1): F => a.map((r, i) => r.map((x, j) => x + k * b[i][j]));
const fScale = (a: F, k: number): F => a.map((r) => r.map((x) => x * k));
const fNorm1 = (a: F): number => Math.max(...a[0].map((_, j) => a.reduce((s, r) => s + Math.abs(r[j]), 0)));

function fInv(a: F): F {
  const n = a.length;
  const m = a.map((r, i) => [...r, ...fIdentity(n)[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-300) throw new EvalError("Singular matrix");
    [m[c], m[p]] = [m[p], m[c]];
    const pv = m[c][c];
    m[c] = m[c].map((x) => x / pv);
    for (let r = 0; r < n; r++) {
      if (r === c || m[r][c] === 0) continue;
      const f = m[r][c];
      m[r] = m[r].map((x, j) => x - f * m[c][j]);
    }
  }
  return m.map((r) => r.slice(n));
}

/** Decimal entries of a real, unitless matrix. */
function toF(m: Mat, what: string): F {
  return m.rows.map((r) =>
    r.map((x) => {
      if (x.k === "q" && isDimless(x.dim)) return N.toF(x.num);
      if (x.k === "c") throw new EvalError(`${what} is not available for complex matrices`);
      throw new EvalError(`${what} needs a matrix of numbers`);
    }),
  );
}

const fromF = (m: F): Mat => ({ k: "mat", rows: m.map((r) => r.map((x) => q(N.fl(Math.abs(x) < 1e-15 ? 0 : x)))) });

function fExp(a: F): F {
  const n = a.length;
  const norm = fNorm1(a);
  const s = norm > 0.5 ? Math.ceil(Math.log2(norm / 0.5)) : 0;
  const x = fScale(a, 2 ** -s);
  let term = fIdentity(n),
    sum = fIdentity(n);
  for (let k = 1; k <= 30; k++) {
    term = fScale(fMul(term, x), 1 / k);
    sum = fAdd(sum, term);
    if (fNorm1(term) < 1e-17 * fNorm1(sum)) break;
  }
  for (let i = 0; i < s; i++) sum = fMul(sum, sum);
  return sum;
}

/** sin A and cos A by Taylor series on A/2^s, then the double-angle formulas. */
function fSinCos(a: F): [F, F] {
  const n = a.length;
  const norm = fNorm1(a);
  const s = norm > 0.5 ? Math.ceil(Math.log2(norm / 0.5)) : 0;
  const x = fScale(a, 2 ** -s);
  const x2 = fMul(x, x);
  let sinT = x,
    cosT = fIdentity(n);
  let sin = x,
    cos = fIdentity(n);
  for (let k = 1; k <= 20; k++) {
    sinT = fScale(fMul(sinT, x2), -1 / (2 * k * (2 * k + 1)));
    cosT = fScale(fMul(cosT, x2), -1 / ((2 * k - 1) * (2 * k)));
    sin = fAdd(sin, sinT);
    cos = fAdd(cos, cosT);
  }
  for (let i = 0; i < s; i++) {
    const s2 = fScale(fMul(sin, cos), 2);
    cos = fAdd(fScale(fMul(cos, cos), 2), fIdentity(n), -1);
    sin = s2;
  }
  return [sin, cos];
}

/** Principal square root (Denman–Beavers iteration). */
function fSqrt(a: F): F {
  try {
    return fSqrtRaw(a);
  } catch {
    // Denman–Beavers needs an invertible matrix: a singular one can still have a root through its eigenvalues.
    const r = fSqrtEigen(a);
    if (r) return r;
    throw new EvalError("The matrix square root has no real value");
  }
}

/** V·√D·V⁻¹ for a diagonalizable matrix with real eigenvalues ≥ 0 (zero allowed), else null. */
function fSqrtEigen(a: F): F | null {
  const n = a.length;
  const scale = Math.max(1, fNorm1(a));
  // Eigenvalues are only off by rounding (a few ε·‖A‖): anything more negative is a real negative eigenvalue, not
  // noise around zero, even when a large entry elsewhere makes ‖A‖ huge.
  const noise = 64 * Number.EPSILON * scale;
  const root = (l: number) => (l < -noise ? NaN : Math.sqrt(Math.max(0, l)));
  const ok = (y: F) => y.every((r) => r.every(Number.isFinite)) && fNorm1(fAdd(fMul(y, y), a, -1)) <= 1e-12 * scale;
  try {
    if (isSymmetric(a)) {
      const { values, vectors } = jacobi(a);
      const d = values.map(root);
      const y = fMul(
        vectors.map((r) => r.map((x, j) => x * d[j])),
        transpose(vectors),
      );
      return ok(y) ? y : null;
    }
    const ls = eigenvalues(a);
    if (ls.some((l) => Math.abs(l[1]) > noise)) return null;
    const sorted = ls.map((c) => c[0]).sort((p, q) => p - q);
    const I = fIdentity(n);
    // Sylvester: √A = Σ √λᵢ·Π (A − λⱼI)/(λᵢ − λⱼ) over the distinct eigenvalues. Exact for a diagonalizable A, with
    // no eigenvectors needed, so a repeated eigenvalue (rank-deficient A) is fine; the check rejects the rest.
    // A repeated eigenvalue comes back from hqr as copies up to about √ε·‖A‖ apart, yet close eigenvalues can also be
    // genuinely distinct: merge within the smallest window whose result checks out, starting with rounding noise only.
    for (const window of [noise, 1e-10 * scale, 1e-8 * scale, 1e-6 * scale]) {
      const groups: number[][] = [];
      for (const l of sorted) {
        const g = groups[groups.length - 1];
        if (g && l - g[g.length - 1] <= window) g.push(l);
        else groups.push([l]);
      }
      const distinct = groups.map((g) => g.reduce((x, v) => x + v, 0) / g.length);
      let y: F = a.map((r) => r.map(() => 0));
      for (const li of distinct) {
        let term = fScale(I, root(li));
        for (const lj of distinct) if (lj !== li) term = fScale(fMul(term, fAdd(a, fScale(I, lj), -1)), 1 / (li - lj));
        y = fAdd(y, term);
      }
      if (ok(y)) return y;
      if (groups.length === 1) break; // Coarser windows cannot merge any further.
    }
  } catch {
    // no eigen-based root
  }
  return null;
}

function fSqrtRaw(a: F): F {
  const n = a.length;
  let y = a,
    z = fIdentity(n);
  for (let k = 0; k < 100; k++) {
    const yi = fInv(y),
      zi = fInv(z);
    const yn = fScale(fAdd(y, zi), 0.5);
    z = fScale(fAdd(z, yi), 0.5);
    const done = fNorm1(fAdd(yn, y, -1)) <= 1e-15 * fNorm1(yn);
    y = yn;
    if (done) break;
  }
  if (
    fNorm1(fAdd(fMul(y, y), a, -1)) > 1e-8 * Math.max(1, fNorm1(a)) ||
    y.some((r) => r.some((x) => !Number.isFinite(x)))
  )
    throw new EvalError("The matrix square root has no real value");
  return y;
}

/** Principal logarithm: square roots until A is near I, then the series of ln(I+X). */
function fLog(a: F): F {
  const n = a.length;
  let x = a,
    k = 0;
  while (fNorm1(fAdd(x, fIdentity(n), -1)) > 0.25) {
    if (++k > 50) throw new EvalError("The matrix logarithm has no real value");
    try {
      x = fSqrtRaw(x);
    } catch {
      throw new EvalError("The matrix logarithm has no real value");
    }
  }
  const d = fAdd(x, fIdentity(n), -1);
  let term = fIdentity(n),
    sum = d.map((r) => r.map(() => 0));
  for (let j = 1; j <= 60; j++) {
    term = fMul(term, d);
    sum = fAdd(sum, term, (j % 2 ? 1 : -1) / j);
  }
  const out = fScale(sum, 2 ** k);
  if (fNorm1(fAdd(fExp(out), a, -1)) > 1e-7 * Math.max(1, fNorm1(a)))
    throw new EvalError("The matrix logarithm has no real value");
  return out;
}

/** Functions of a square matrix, as on the Nspire (not the function of each element). */
function matrixFunction(name: string, a: F, env: Env): F | undefined {
  const k = ANGLE_FACTOR[env.settings.angle];
  switch (name) {
    case "exp":
      return fExp(a);
    case "ln":
      return fLog(a);
    case "log":
      return fScale(fLog(a), 1 / Math.LN10);
    case "sqrt":
      return fSqrt(a);
    case "sin":
    case "cos":
    case "tan": {
      const [s, c] = fSinCos(fScale(a, k));
      return name === "sin" ? s : name === "cos" ? c : fMul(s, fInv(c));
    }
    case "sinh":
    case "cosh":
    case "tanh": {
      const e = fExp(a),
        ei = fExp(fScale(a, -1));
      const sh = fScale(fAdd(e, ei, -1), 0.5),
        ch = fScale(fAdd(e, ei), 0.5);
      return name === "sinh" ? sh : name === "cosh" ? ch : fMul(sh, fInv(ch));
    }
  }
  return undefined;
}

/** Inverse trig and the like of a square matrix: the Nspire takes them as matrix functions too, which we don't. */
const UNSUPPORTED_MATRIX_FUNCS = new Set([
  "arcsin",
  "arccos",
  "arctan",
  "arcsinh",
  "arccosh",
  "arctanh",
  "sec",
  "csc",
  "cot",
  "sech",
  "csch",
  "coth",
  "root",
]);

// ---------------------------------------------------------------- eigenvalues and eigenvectors

type Cx = [number, number];
const cxMul = (a: Cx, b: Cx): Cx => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const cxDiv = (a: Cx, b: Cx): Cx => {
  const d = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};
const cxAbs = (a: Cx) => Math.hypot(a[0], a[1]);

/** Eigenvalues of a real matrix: reduction to Hessenberg form, then the shifted QR algorithm (hqr). */
function eigenvalues(src: F): Cx[] {
  const n = src.length;
  // 1-based copy, as in the classic formulation.
  const a: number[][] = Array.from({ length: n + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i && j ? src[i - 1][j - 1] : 0)),
  );
  // Hessenberg form by elimination with pivoting (elmhes).
  for (let m = 2; m < n; m++) {
    let x = 0,
      i = m;
    for (let j = m; j <= n; j++) {
      if (Math.abs(a[j][m - 1]) > Math.abs(x)) {
        x = a[j][m - 1];
        i = j;
      }
    }
    if (i !== m) {
      for (let j = m - 1; j <= n; j++) [a[i][j], a[m][j]] = [a[m][j], a[i][j]];
      for (let j = 1; j <= n; j++) [a[j][i], a[j][m]] = [a[j][m], a[j][i]];
    }
    if (x) {
      for (i = m + 1; i <= n; i++) {
        let y = a[i][m - 1];
        if (y) {
          y /= x;
          a[i][m - 1] = y;
          for (let j = m; j <= n; j++) a[i][j] -= y * a[m][j];
          for (let j = 1; j <= n; j++) a[j][m] += y * a[j][i];
        }
      }
    }
  }
  for (let i = 3; i <= n; i++) for (let j = 1; j < i - 1; j++) a[i][j] = 0;

  const wr = new Array(n + 1).fill(0),
    wi = new Array(n + 1).fill(0);
  let anorm = 0;
  for (let i = 1; i <= n; i++) for (let j = Math.max(i - 1, 1); j <= n; j++) anorm += Math.abs(a[i][j]);
  let nn = n,
    t = 0;
  let p = 0,
    q2 = 0,
    r = 0,
    s = 0,
    w = 0,
    x = 0,
    y = 0,
    z = 0;
  while (nn >= 1) {
    let its = 0,
      l: number;
    do {
      for (l = nn; l >= 2; l--) {
        s = Math.abs(a[l - 1][l - 1]) + Math.abs(a[l][l]);
        if (s === 0) s = anorm;
        if (Math.abs(a[l][l - 1]) <= Number.EPSILON * s) {
          a[l][l - 1] = 0;
          break;
        }
      }
      x = a[nn][nn];
      if (l === nn) {
        wr[nn] = x + t;
        wi[nn--] = 0;
      } else {
        y = a[nn - 1][nn - 1];
        w = a[nn][nn - 1] * a[nn - 1][nn];
        if (l === nn - 1) {
          p = 0.5 * (y - x);
          q2 = p * p + w;
          z = Math.sqrt(Math.abs(q2));
          x += t;
          if (q2 >= 0) {
            z = p + (p >= 0 ? Math.abs(z) : -Math.abs(z));
            wr[nn - 1] = wr[nn] = x + z;
            if (z) wr[nn] = x - w / z;
            wi[nn - 1] = wi[nn] = 0;
          } else {
            wr[nn - 1] = wr[nn] = x + p;
            wi[nn - 1] = -(wi[nn] = z);
          }
          nn -= 2;
        } else {
          if (its === 60) throw new EvalError("eigVl: the eigenvalues did not converge");
          if (its === 10 || its === 20) {
            t += x;
            for (let i = 1; i <= nn; i++) a[i][i] -= x;
            s = Math.abs(a[nn][nn - 1]) + Math.abs(a[nn - 1][nn - 2]);
            y = x = 0.75 * s;
            w = -0.4375 * s * s;
          }
          ++its;
          let m: number;
          for (m = nn - 2; m >= l; m--) {
            z = a[m][m];
            r = x - z;
            s = y - z;
            p = (r * s - w) / a[m + 1][m] + a[m][m + 1];
            q2 = a[m + 1][m + 1] - z - r - s;
            r = a[m + 2][m + 1];
            s = Math.abs(p) + Math.abs(q2) + Math.abs(r);
            p /= s;
            q2 /= s;
            r /= s;
            if (m === l) break;
            const u = Math.abs(a[m][m - 1]) * (Math.abs(q2) + Math.abs(r));
            const v = Math.abs(p) * (Math.abs(a[m - 1][m - 1]) + Math.abs(z) + Math.abs(a[m + 1][m + 1]));
            if (u <= Number.EPSILON * v) break;
          }
          for (let i = m + 2; i <= nn; i++) {
            a[i][i - 2] = 0;
            if (i !== m + 2) a[i][i - 3] = 0;
          }
          for (let k = m; k <= nn - 1; k++) {
            if (k !== m) {
              p = a[k][k - 1];
              q2 = a[k + 1][k - 1];
              r = 0;
              if (k !== nn - 1) r = a[k + 2][k - 1];
              if ((x = Math.abs(p) + Math.abs(q2) + Math.abs(r)) !== 0) {
                p /= x;
                q2 /= x;
                r /= x;
              }
            }
            const sq = Math.sqrt(p * p + q2 * q2 + r * r);
            if ((s = p >= 0 ? sq : -sq) !== 0) {
              if (k === m) {
                if (l !== m) a[k][k - 1] = -a[k][k - 1];
              } else a[k][k - 1] = -s * x;
              p += s;
              x = p / s;
              y = q2 / s;
              z = r / s;
              q2 /= p;
              r /= p;
              for (let j = k; j <= nn; j++) {
                p = a[k][j] + q2 * a[k + 1][j];
                if (k !== nn - 1) {
                  p += r * a[k + 2][j];
                  a[k + 2][j] -= p * z;
                }
                a[k + 1][j] -= p * y;
                a[k][j] -= p * x;
              }
              const mmin = nn < k + 3 ? nn : k + 3;
              for (let i = l; i <= mmin; i++) {
                p = x * a[i][k] + y * a[i][k + 1];
                if (k !== nn - 1) {
                  p += z * a[i][k + 2];
                  a[i][k + 2] -= p * r;
                }
                a[i][k + 1] -= p * q2;
                a[i][k] -= p;
              }
            }
          }
        }
      }
    } while (l < nn - 1);
  }
  const out: Cx[] = [];
  for (let i = 1; i <= n; i++) out.push([wr[i], wi[i]]);
  return sortEigen(out);
}

/** Largest first; a complex pair with the positive imaginary part first. */
function sortEigen(xs: Cx[]): Cx[] {
  return xs.sort((a, b) => cxAbs(b) - cxAbs(a) || b[0] - a[0] || b[1] - a[1]);
}

const isSymmetric = (a: F) => a.every((r, i) => r.every((x, j) => Math.abs(x - a[j][i]) <= 1e-12 * (Math.abs(x) + 1)));

/** Eigenvalues and orthonormal eigenvectors (columns of v) of a symmetric matrix, by Jacobi rotations. */
function jacobi(src: F): { values: number[]; vectors: F } {
  const n = src.length;
  const a = src.map((r) => [...r]);
  const v = fIdentity(n);
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] * a[i][j];
    if (off < 1e-30) break;
    for (let p = 0; p < n; p++) {
      for (let r = p + 1; r < n; r++) {
        if (Math.abs(a[p][r]) < 1e-300) continue;
        const theta = (a[r][r] - a[p][p]) / (2 * a[p][r]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1),
          s = t * c;
        for (let k = 0; k < n; k++) {
          const akp = a[k][p],
            akr = a[k][r];
          a[k][p] = c * akp - s * akr;
          a[k][r] = s * akp + c * akr;
        }
        for (let k = 0; k < n; k++) {
          const apk = a[p][k],
            ark = a[r][k];
          a[p][k] = c * apk - s * ark;
          a[r][k] = s * apk + c * ark;
        }
        for (let k = 0; k < n; k++) {
          const vkp = v[k][p],
            vkr = v[k][r];
          v[k][p] = c * vkp - s * vkr;
          v[k][r] = s * vkp + c * vkr;
        }
      }
    }
  }
  const order = a.map((_, i) => i).sort((i, j) => Math.abs(a[j][j]) - Math.abs(a[i][i]) || a[j][j] - a[i][i]);
  return { values: order.map((i) => a[i][i]), vectors: v.map((row) => order.map((i) => row[i])) };
}

/** An eigenvector for λ by inverse iteration on A − μI, with μ just off λ. */
function eigenvector(a: F, lambda: Cx): Cx[] {
  const n = a.length;
  const scale = Math.max(1, fNorm1(a));
  const mu: Cx = [lambda[0] + 1e-10 * scale, lambda[1] + (lambda[1] ? 1e-10 * scale : 0)];
  let x: Cx[] = Array.from({ length: n }, (_, i) => [1 + i * 0.137, 0.05 * i] as Cx);
  for (let it = 0; it < 4; it++) {
    // Solve (A − μI) y = x by Gaussian elimination with partial pivoting.
    const m: Cx[][] = a.map((r, i) => [...r.map((v, j): Cx => (i === j ? [v - mu[0], -mu[1]] : [v, 0])), x[i]]);
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (cxAbs(m[r][c]) > cxAbs(m[p][c])) p = r;
      [m[c], m[p]] = [m[p], m[c]];
      if (cxAbs(m[c][c]) < 1e-300) m[c][c] = [1e-300, 0];
      for (let r = c + 1; r < n; r++) {
        const f = cxDiv(m[r][c], m[c][c]);
        for (let j = c; j <= n; j++) {
          const t = cxMul(f, m[c][j]);
          m[r][j] = [m[r][j][0] - t[0], m[r][j][1] - t[1]];
        }
      }
    }
    const y: Cx[] = new Array(n);
    for (let i = n - 1; i >= 0; i--) {
      let s: Cx = m[i][n];
      for (let j = i + 1; j < n; j++) {
        const t = cxMul(m[i][j], y[j]);
        s = [s[0] - t[0], s[1] - t[1]];
      }
      y[i] = cxDiv(s, m[i][i]);
    }
    x = normalizeVector(y);
  }
  return x;
}

/** Unit length, with the largest component turned real and positive. */
function normalizeVector(v: Cx[]): Cx[] {
  const norm = Math.sqrt(v.reduce((s, z) => s + z[0] * z[0] + z[1] * z[1], 0));
  let big = v[0];
  for (const z of v) if (cxAbs(z) > cxAbs(big) * (1 + 1e-9)) big = z;
  const phase: Cx = [big[0] / cxAbs(big), -big[1] / cxAbs(big)];
  return v.map((z) => {
    const r = cxMul(z, phase);
    return [r[0] / norm, r[1] / norm];
  });
}

const cxValue = (z: Cx): Value => {
  const snap = (x: number, ref: number) => (Math.abs(x) < 1e-13 * Math.max(1, ref) ? 0 : x);
  const ref = cxAbs(z);
  return cplx(N.fl(snap(z[0], ref)), N.fl(snap(z[1], ref)));
};

// ---------------------------------------------------------------- QR

/** Householder QR: Q (m×m, orthogonal) and R (m×n, upper triangular with a non-negative diagonal). */
function householderQR(a: F): { Q: F; R: F } {
  const m = a.length,
    n = a[0].length;
  const R = a.map((r) => [...r]);
  let Q = fIdentity(m);
  for (let k = 0; k < Math.min(m - 1, n); k++) {
    const x = R.slice(k).map((r) => r[k]);
    const norm = Math.hypot(...x);
    if (norm < 1e-300) continue;
    const alpha = x[0] > 0 ? -norm : norm;
    const v = x.map((xi, i) => (i === 0 ? xi - alpha : xi));
    const vn = Math.hypot(...v);
    if (vn < 1e-300) continue;
    const u = v.map((vi) => vi / vn);
    // R ← H R, Q ← Q H with H = I − 2uuᵀ on rows/cols k..m-1
    for (let j = 0; j < n; j++) {
      const d = u.reduce((s, ui, i) => s + ui * R[k + i][j], 0);
      u.forEach((ui, i) => (R[k + i][j] -= 2 * ui * d));
    }
    Q = Q.map((row) => {
      const d = u.reduce((s, ui, i) => s + row[k + i] * ui, 0);
      const out = [...row];
      u.forEach((ui, i) => (out[k + i] -= 2 * d * ui));
      return out;
    });
  }
  // Make the diagonal of R non-negative.
  for (let k = 0; k < Math.min(m, n); k++) {
    if (R[k][k] < 0) {
      R[k] = R[k].map((x) => -x);
      for (let i = 0; i < m; i++) Q[i][k] = -Q[i][k];
    }
  }
  for (let i = 0; i < m; i++) for (let j = 0; j < Math.min(i, n); j++) R[i][j] = 0;
  return { Q, R };
}

// ---------------------------------------------------------------- helpers on values

export const isMat = (v: Value): v is Mat => v.k === "mat";
const mat = (rows: Value[][]): Mat => ({ k: "mat", rows });
const list = (items: Value[]): Value => ({ k: "list", items });

function asMat(v: Value, what: string): Mat {
  if (v.k === "mat") return v;
  throw new EvalError(`${what} needs a matrix`);
}

function posInt(v: Value, what: string, max = 1e6): number {
  const k = valueRing({} as Env).int(v);
  if (k === null || k < 1n || k > BigInt(max)) throw new EvalError(`${what} needs a whole number from 1 to ${max}`);
  return Number(k);
}

/** The entries of a vector: a list, a row matrix or a column matrix. */
function vectorItems(v: Value, what: string): Value[] {
  if (v.k === "list") return v.items;
  if (v.k === "mat") {
    if (v.rows.length === 1) return v.rows[0];
    if (v.rows[0].length === 1) return v.rows.map((r) => r[0]);
    throw new EvalError(`${what} needs a vector (one row or one column)`);
  }
  throw new EvalError(`${what} needs a vector`);
}

/** Back into the shape of `like`: a list, a row or a column. */
function likeVector(like: Value, items: Value[]): Value {
  if (like.k === "mat" && like.rows.length > 1) return mat(items.map((x) => [x]));
  if (like.k === "mat") return mat([items]);
  return list(items);
}

/** Calls a function on values (bound to hidden local names). */
function callV(name: string, vals: Value[], env: Env): Value {
  const locals = new Map(env.locals ?? []);
  const args = vals.map((v, i) => {
    locals.set(`#m${i}`, v);
    return { type: "var", name: `#m${i}` } as Node;
  });
  return evaluate({ type: "call", name, args }, { ...env, locals });
}

/** The Nspire's default tolerance for decimal matrices: 5E-14·max(dim)·rowNorm. */
function defaultTol(m: Mat, tolArg?: Value): number {
  if (tolArg) {
    const t = magOf(tolArg);
    if (t === null) throw new EvalError("The tolerance must be a number");
    return t;
  }
  const hasFloat = m.rows.some((r) =>
    r.some((x) => (x.k === "q" && !x.num.e) || (x.k === "c" && (!x.re.e || !x.im.e))),
  );
  if (!hasFloat) return 0;
  const rowNorm = Math.max(...m.rows.map((r) => r.reduce((s, x) => s + (magOf(x) ?? 0), 0)));
  return 5e-14 * Math.max(m.rows.length, m.rows[0].length) * rowNorm;
}

const hasExpr = (m: Mat) => m.rows.some((r) => r.some((x) => x.k === "expr"));

/** Snaps decimals within the tolerance to 0 (rref, ref, det of decimal matrices). */
function cleanTol(v: Value, tol: number): Value {
  if (tol > 0 && v.k === "q" && !v.num.e && Math.abs(v.num.v) <= tol) return { ...v, num: N.fl(0) };
  return v;
}

/** abs of a value (|z| for complex numbers). */
const absV = (v: Value, env: Env) => callV("abs", [v], env);

/** The algebra layer for values that are expressions. */
function viaAlgebra<T>(env: Env, m: Mat, f: (R: Ring<Frac>, g: Grid<Frac>, alg: Algebra) => T): T {
  const alg = new Algebra(env);
  const g = m.rows.map((r) => r.map((x) => fracOfValue(alg, x, env)));
  return f(fracRing(alg), g, alg);
}

function fracOfValue(alg: Algebra, v: Value, env: Env): Frac {
  if (v.k === "expr") return alg.from(v.node);
  if (v.k === "mat" || v.k === "list") throw new EvalError("A matrix element must be a single value");
  return alg.from(valueToNode(v, { ...env.settings, mode: "exact" }));
}

const exprValue = (alg: Algebra, f: Frac): Value => ({ k: "expr", node: alg.toNode(f) });

/**
 * A decimal result of an exact matrix, made exact again when every entry is a simple fraction (√[[4,0][0,9]] is
 * [[2,0][0,3]], as on the Nspire).
 */
function exactIfSimple(src: Mat, r: F): Mat {
  const exact = src.rows.every((row) => row.every((x) => x.k === "q" && x.num.e));
  if (!exact) return fromF(r);
  const snapped = r.map((row) =>
    row.map((x) => {
      const k = N.toRat(x, 1000);
      return k && Math.abs(N.toF(k) - x) <= 1e-11 * Math.max(1, Math.abs(x)) ? k : null;
    }),
  );
  if (snapped.some((row) => row.some((x) => !x))) return fromF(r);
  return mat(snapped.map((row) => row.map((x) => q(x!))));
}

// ---------------------------------------------------------------- arithmetic hooks

function matArith(op: BinOp, a: Value, b: Value, env: Env): Value {
  // e^A, 2^A: exp(ln(b)·A)
  if (op === "pow" && b.k === "mat") {
    if (a.k !== "q" || !isDimless(a.dim) || N.sign(a.num) <= 0)
      throw new EvalError("A number to a matrix power needs a positive base");
    const B = toF(b, "A matrix exponential");
    requireSquare(B, "A matrix exponential");
    return exactIfSimple(a.num.e ? b : mat([[q(N.fl(0))]]), fExp(fScale(B, Math.log(N.toF(a.num)))));
  }
  if (op === "pow" && a.k === "mat" && b.k !== "mat") {
    const R = valueRing(env);
    if (R.int(b) === null) {
      // A^r = exp(r·ln A) for a real exponent.
      if (b.k !== "q" || !isDimless(b.dim)) throw new EvalError("A matrix power needs a number as the exponent");
      const A = toF(a, "A fractional matrix power");
      requireSquare(A, "A matrix power");
      const r = N.toF(b.num);
      return exactIfSimple(a, r === 0.5 ? fSqrt(A) : fExp(fScale(fLog(A), r)));
    }
  }
  if (op === "div" && b.k === "mat" && a.k !== "mat" && hasExpr(b)) {
    return symbolicOp(op, a, b, env);
  }
  if ((a.k === "mat" && hasExpr(a)) || (b.k === "mat" && hasExpr(b))) {
    if (op !== "add" && op !== "sub" && op !== "mul") return symbolicOp(op, a, b, env);
  }
  const R = valueRing(env, Math.max(a.k === "mat" ? defaultTol(a) : 0, b.k === "mat" ? defaultTol(b) : 0));
  const wrap = (v: Value): MV<Value> => (v.k === "mat" ? { m: v.rows } : { s: v });
  const r = gArith(R, op, wrap(a), wrap(b));
  if ("m" in r && op === "mul" && a.k === "mat" && b.k === "mat") return cleanProduct(a.rows, b.rows, r.m);
  return "m" in r ? mat(r.m) : r.s;
}

/**
 * Decimal entries of a product that are only rounding noise next to the terms they came from become 0
 * (Qᵀ·Q of an orthogonal Q is the identity, not 1, -3.3ᴇ-16, …).
 */
function cleanProduct(a: Value[][], b: Value[][], p: Value[][]): Mat {
  return mat(
    p.map((row, i) =>
      row.map((x, j) => {
        if (x.k !== "q" || x.num.e) return x;
        let scale = 0;
        for (let k = 0; k < b.length; k++) scale += (magOf(a[i][k]) ?? 0) * (magOf(b[k][j]) ?? 0);
        return Math.abs(x.num.v) <= 1e-14 * scale ? { ...x, num: N.fl(0) } : x;
      }),
    ),
  );
}

/** Arithmetic on matrices holding expressions, through the algebra layer. */
function symbolicOp(op: BinOp, a: Value, b: Value, env: Env): Value {
  const alg = new Algebra(env);
  const R = fracRing(alg);
  const wrap = (v: Value): MV<Frac> =>
    v.k === "mat" ? { m: v.rows.map((r) => r.map((x) => fracOfValue(alg, x, env))) } : { s: fracOfValue(alg, v, env) };
  const r = gArith(R, op, wrap(a), wrap(b));
  return "m" in r ? mat(r.m.map((row) => row.map((x) => exprValue(alg, x)))) : exprValue(alg, r.s);
}

setMatrixOps({
  arith: matArith,
  func(name, m, env) {
    if (!m.rows.length || m.rows.length !== m.rows[0].length) return undefined;
    if (UNSUPPORTED_MATRIX_FUNCS.has(name))
      throw new EvalError(`${name} of a square matrix is not supported: use a list for each element`);
    const A = m.rows.length && matrixFunctionNames.has(name) ? toF(m, `${name} of a matrix`) : null;
    if (!A) return undefined;
    const r = matrixFunction(name, A, env);
    if (!r) return undefined;
    if (r.some((row) => row.some((x) => !Number.isFinite(x)))) throw new EvalError("Non-real or undefined result");
    env.notes?.push(`${name} of a square matrix is the matrix function, not ${name} of each element`);
    return exactIfSimple(m, r);
  },
});

const matrixFunctionNames = new Set(["exp", "ln", "log", "sqrt", "sin", "cos", "tan", "sinh", "cosh", "tanh"]);

// ---------------------------------------------------------------- matrix functions (values)

const ev = (n: Node, env: Env) => evaluate(n, env);

function usage(args: Node[] | Value[], min: number, max: number, text: string) {
  if (args.length < min || args.length > max) throw new EvalError(`Usage: ${text}`);
}

/** A function on evaluated arguments. */
function define(name: string, min: number, max: number, text: string, f: (vals: Value[], env: Env) => Value) {
  registerFunction(name, (args, env) => {
    usage(args, min, max, text);
    return f(
      args.map((a) => ev(a, env)),
      env,
    );
  });
}

define("det", 1, 2, "det(squareMatrix[, tolerance])", ([v, tol], env) => {
  const m = asMat(v, "det");
  requireSquare(m.rows, "det");
  if (hasExpr(m)) return viaAlgebra(env, m, (R, g, alg) => exprValue(alg, gDet(R, g)));
  const t = defaultTol(m, tol);
  return cleanTol(gDet(valueRing(env, t), m.rows), t);
});

define("identity", 1, 1, "identity(size)", ([n], env) => mat(identity(valueRing(env), posInt(n, "identity", 100))));

define("newmat", 2, 2, "newMat(rows, columns)", ([r, c]) => {
  const rows = posInt(r, "newMat", 1000),
    cols = posInt(c, "newMat", 1000);
  return mat(Array.from({ length: rows }, () => Array.from({ length: cols }, () => q(N.ZERO))));
});

define("newlist", 1, 1, "newList(size)", ([n]) =>
  list(Array.from({ length: posInt(n, "newList", 10000) }, () => q(N.ZERO))),
);

define("randmat", 2, 2, "randMat(rows, columns)", ([r, c]) => {
  const rows = posInt(r, "randMat", 1000),
    cols = posInt(c, "randMat", 1000);
  return mat(
    Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => q(N.int(Math.floor(Math.random() * 19) - 9))),
    ),
  );
});

define("diag", 1, 1, "diag(list or matrix)", ([v]) => {
  if (v.k === "mat" && v.rows.length === v.rows[0].length && v.rows.length > 1)
    return mat([v.rows.map((r, i) => r[i])]);
  const items = v.k === "mat" && v.rows.length === 1 && v.rows[0].length === 1 ? v.rows[0] : vectorItems(v, "diag");
  return mat(items.map((x, i) => items.map((_, j) => (i === j ? x : q(N.ZERO)))));
});

define("trace", 1, 1, "trace(squareMatrix)", ([v], env) => {
  const m = asMat(v, "trace");
  requireSquare(m.rows, "trace");
  const R = valueRing(env);
  return m.rows.reduce((acc, r, i) => R.add(acc, r[i]), R.zero());
});

define("transpose", 1, 1, "Matrixᵀ", ([v]) => {
  if (v.k === "list") return mat(v.items.map((x) => [x]));
  return mat(transpose(asMat(v, "ᵀ (transpose)").rows));
});

define("rowdim", 1, 1, "rowDim(matrix)", ([v]) => q(N.int(asMat(v, "rowDim").rows.length)));
define("coldim", 1, 1, "colDim(matrix)", ([v]) => q(N.int(asMat(v, "colDim").rows[0].length)));

function sumAbs(xs: Value[], env: Env): Value {
  return xs.reduce((acc, x) => binop("add", acc, absV(x, env), env), q(N.ZERO) as Value);
}
function maxOf(xs: Value[], env: Env): Value {
  return callV("max", [list(xs)], env);
}
define("rownorm", 1, 1, "rowNorm(matrix)", ([v], env) =>
  maxOf(
    asMat(v, "rowNorm").rows.map((r) => sumAbs(r, env)),
    env,
  ),
);
define("colnorm", 1, 1, "colNorm(matrix)", ([v], env) =>
  maxOf(
    transpose(asMat(v, "colNorm").rows).map((r) => sumAbs(r, env)),
    env,
  ),
);

function echelon(reduced: boolean) {
  return ([v, tol]: Value[], env: Env): Value => {
    const m = asMat(v, reduced ? "rref" : "ref");
    if (hasExpr(m))
      return viaAlgebra(env, m, (R, g, alg) =>
        mat(gEchelon(R, g, reduced).map((r) => r.map((x) => exprValue(alg, x)))),
      );
    const t = defaultTol(m, tol);
    return mapMat(mat(gEchelon(valueRing(env, t), m.rows, reduced)), (x) => cleanTol(x, t));
  };
}
define("rref", 1, 2, "rref(matrix[, tolerance])", echelon(true));
define("ref", 1, 2, "ref(matrix[, tolerance])", echelon(false));

function rowIndex(v: Value, m: Mat, what: string): number {
  const k = posInt(v, what, m.rows.length);
  return k - 1;
}

define("rowswap", 3, 3, "rowSwap(matrix, row1, row2)", ([v, a, b]) => {
  const m = asMat(v, "rowSwap");
  const i = rowIndex(a, m, "rowSwap"),
    j = rowIndex(b, m, "rowSwap");
  const rows = [...m.rows];
  [rows[i], rows[j]] = [rows[j], rows[i]];
  return mat(rows);
});

define("rowadd", 3, 3, "rowAdd(matrix, row1, row2)", ([v, a, b], env) => {
  const m = asMat(v, "rowAdd");
  const i = rowIndex(a, m, "rowAdd"),
    j = rowIndex(b, m, "rowAdd");
  return mat(m.rows.map((r, k) => (k === j ? r.map((x, c) => binop("add", m.rows[i][c], x, env)) : r)));
});

define("mrow", 3, 3, "mRow(value, matrix, row)", ([s, v, a], env) => {
  const m = asMat(v, "mRow");
  const i = rowIndex(a, m, "mRow");
  return mat(m.rows.map((r, k) => (k === i ? r.map((x) => binop("mul", s, x, env)) : r)));
});

define("mrowadd", 4, 4, "mRowAdd(value, matrix, row1, row2)", ([s, v, a, b], env) => {
  const m = asMat(v, "mRowAdd");
  const i = rowIndex(a, m, "mRowAdd"),
    j = rowIndex(b, m, "mRowAdd");
  return mat(
    m.rows.map((r, k) => (k === j ? r.map((x, c) => binop("add", binop("mul", s, m.rows[i][c], env), x, env)) : r)),
  );
});

define("submat", 1, 5, "subMat(matrix[, startRow, startColumn, endRow, endColumn])", ([v, r0, c0, r1, c1]) => {
  const m = asMat(v, "subMat");
  const rows = m.rows.length,
    cols = m.rows[0].length;
  const a = r0 ? posInt(r0, "subMat", rows) : 1,
    b = c0 ? posInt(c0, "subMat", cols) : 1,
    c = r1 ? posInt(r1, "subMat", rows) : rows,
    d = c1 ? posInt(c1, "subMat", cols) : cols;
  if (c < a || d < b) throw new EvalError("subMat: the end must not come before the start");
  return mat(m.rows.slice(a - 1, c).map((r) => r.slice(b - 1, d)));
});

define("colaugment", 2, 2, "colAugment(matrix1, matrix2)", ([a, b]) => {
  const x = asMat(a, "colAugment"),
    y = asMat(b, "colAugment");
  if (x.rows[0].length !== y.rows[0].length)
    throw new EvalError("colAugment: the matrices need the same number of columns");
  return mat([...x.rows, ...y.rows]);
});

define("list►mat", 1, 2, "list►mat(list[, elementsPerRow])", ([l, per]) => {
  if (l.k !== "list") throw new EvalError("list►mat needs a list");
  if (!l.items.length) throw new EvalError("list►mat needs a non-empty list");
  const n = per ? posInt(per, "list►mat", 10000) : l.items.length;
  const rows: Value[][] = [];
  for (let i = 0; i < l.items.length; i += n)
    rows.push(Array.from({ length: n }, (_, j) => l.items[i + j] ?? q(N.ZERO)));
  return mat(rows);
});

define("mat►list", 1, 1, "mat►list(matrix)", ([v]) => list(asMat(v, "mat►list").rows.flat()));

registerFunction("constructmat", (args, env) => {
  usage(args, 5, 5, "constructMat(expression, rowVariable, columnVariable, rows, columns)");
  const [e, rv, cv] = args;
  if (rv.type !== "var" || cv.type !== "var") throw new EvalError("constructMat: give the row and column variables");
  const rows = posInt(ev(args[3], env), "constructMat", 1000),
    cols = posInt(ev(args[4], env), "constructMat", 1000);
  return mat(
    Array.from({ length: rows }, (_, i) =>
      Array.from({ length: cols }, (_, j) => {
        const locals = new Map(env.locals ?? []);
        locals.set(rv.name, q(N.int(i + 1)));
        locals.set(cv.name, q(N.int(j + 1)));
        const x = ev(e, { ...env, locals });
        if (x.k === "list" || x.k === "mat") throw new EvalError("A matrix element must be a single value");
        return x;
      }),
    ),
  );
});

define("eigvl", 1, 1, "eigVl(squareMatrix)", ([v]) => {
  const A = toF(asMat(v, "eigVl"), "eigVl");
  requireSquare(A, "eigVl");
  if (isSymmetric(A)) return list(jacobi(A).values.map((x) => cxValue([x, 0])));
  return list(eigenvalues(A).map(cxValue));
});

define("eigvc", 1, 1, "eigVc(squareMatrix)", ([v]) => {
  const A = toF(asMat(v, "eigVc"), "eigVc");
  requireSquare(A, "eigVc");
  if (isSymmetric(A)) {
    const { vectors } = jacobi(A);
    const cols = transpose(vectors).map((c) => normalizeVector(c.map((x): Cx => [x, 0])));
    return mat(transpose(cols.map((c) => c.map(cxValue))));
  }
  const cols = eigenvalues(A).map((l) => eigenvector(A, l).map(cxValue));
  return mat(transpose(cols));
});

define("simult", 2, 3, "simult(coefficientMatrix, constantVector[, tolerance])", ([a, b, tol], env) => {
  const A = asMat(a, "simult");
  requireSquare(A.rows, "simult");
  const B = b.k === "list" ? mat(b.items.map((x) => [x])) : asMat(b, "simult");
  if (B.rows.length !== A.rows.length) throw new EvalError("simult: the constants need one row per equation");
  const n = A.rows.length;
  const aug = mat(A.rows.map((r, i) => [...r, ...B.rows[i]]));
  const solve = <T>(R: Ring<T>, g: Grid<T>, out: (x: T) => Value) => {
    const red = gEchelon(R, g, true);
    for (let i = 0; i < n; i++) if (R.isZero(red[i][i])) throw new EvalError("Singular matrix");
    return mat(red.map((r) => r.slice(n).map(out)));
  };
  if (hasExpr(A) || hasExpr(B)) return viaAlgebra(env, aug, (R, g, alg) => solve(R, g, (x) => exprValue(alg, x)));
  const t = defaultTol(aug, tol);
  return solve(valueRing(env, t), aug.rows, (x) => cleanTol(x, t));
});

registerFunction("charpoly", (args, env) => {
  usage(args, 2, 2, "charPoly(squareMatrix, variable)");
  return { k: "expr", node: charPolyNode(args, env) } as Value;
});

function charPolyNode(args: Node[], env: Env): Node {
  const x = args[1];
  if (x.type !== "var") throw new EvalError("charPoly: the second argument must be a variable");
  const env2 = withoutVar(env, x.name);
  const alg = new Algebra(env2, new Set([x.name]));
  const g = symbolicMatrix(args[0], env2, alg);
  const R = fracRing(alg);
  const c = gCharPoly(R, g);
  const X = alg.from(x);
  let acc = R.zero();
  for (let k = c.length - 1; k >= 0; k--) acc = R.add(R.mul(acc, X), c[k]);
  return alg.toNode(acc);
}

function withoutVar(env: Env, name: string): Env {
  if (!env.vars.has(name) && !env.locals?.has(name)) return env;
  const vars = new Map(env.vars);
  vars.delete(name);
  const locals = new Map(env.locals ?? []);
  locals.delete(name);
  return { ...env, vars, locals };
}

registerFunction("corrmat", (args, env) => {
  if (args.length < 2) throw new EvalError("Usage: corrMat(list1, list2[, …])");
  const lists = args.map((a) => {
    const v = ev(a, env);
    if (v.k !== "list") throw new EvalError("corrMat needs lists");
    return v.items.map((x) => {
      if (x.k !== "q") throw new EvalError("corrMat needs lists of numbers");
      return N.toF(x.num);
    });
  });
  const n = lists[0].length;
  if (n < 2 || lists.some((l) => l.length !== n))
    throw new EvalError("corrMat: the lists need the same length (2 or more)");
  const mean = lists.map((l) => l.reduce((s, x) => s + x, 0) / n);
  const cov = (i: number, j: number) => lists[i].reduce((s, x, k) => s + (x - mean[i]) * (lists[j][k] - mean[j]), 0);
  return fromF(lists.map((_, i) => lists.map((_, j) => (i === j ? 1 : cov(i, j) / Math.sqrt(cov(i, i) * cov(j, j))))));
});

// m[i,j], m[i], list[i]
registerFunction("#index", (args, env) => {
  if (args.length < 2 || args.length > 3) throw new EvalError("Index a matrix as m[row,column] or m[row]");
  const v = ev(args[0], env);
  if (v.k === "list") {
    if (args.length !== 2) throw new EvalError("Index a list as list[position]");
    return v.items[posInt(ev(args[1], env), "The position", v.items.length) - 1];
  }
  const m = asMat(v, "Indexing");
  const i = posInt(ev(args[1], env), "The row", m.rows.length) - 1;
  if (args.length === 2) return mat([m.rows[i]]);
  const j = posInt(ev(args[2], env), "The column", m.rows[0].length) - 1;
  return m.rows[i][j];
});

// The elementwise ("dot") operators.
const DOT_BINOPS: Record<string, BinOp> = { ".+": "add", ".-": "sub", ".*": "mul", "./": "div", ".^": "pow" };
for (const [name, op] of Object.entries(DOT_BINOPS)) {
  registerFunction(name, (args, env) => {
    const [a, b] = args.map((x) => ev(x, env));
    const one = (x: Value, y: Value) => binop(op, x, y, env);
    return a.k === "mat" || b.k === "mat" ? zipMat(a, b, one) : one(a, b);
  });
}

// ---------------------------------------------------------------- existing functions on matrices

const columns = (m: Mat) => transpose(m.rows).map((c) => list(c));

/** Statistics of each column, as a row (the Nspire's mean(matrix), sum(matrix), …). */
for (const name of ["sum", "product", "mean", "median", "stdevsamp", "stdevpop", "varsamp", "varpop"]) {
  registerMatrixHook(
    name,
    ([m], env) => (m.k === "mat" ? mat([columns(m).map((c) => callV(name, [c], env))]) : undefined),
    [1],
  );
}

registerMatrixHook(
  "cumsum",
  ([m], env) => {
    if (m.k !== "mat") return undefined;
    const cols = columns(m).map((c) => callV("cumsum", [c], env) as { k: "list"; items: Value[] });
    return mat(m.rows.map((_, i) => cols.map((c) => c.items[i])));
  },
  [1],
);

for (const name of ["max", "min"]) {
  registerMatrixHook(name, (vals, env) => {
    if (vals.length === 1 && vals[0].k === "mat") return mat([columns(vals[0]).map((c) => callV(name, [c], env))]);
    if (vals.length === 2) return zipMat(vals[0], vals[1], (x, y) => callV(name, [x, y], env));
    return undefined;
  });
}

registerMatrixHook(
  "dim",
  ([m]) => (m.k === "mat" ? list([q(N.int(m.rows.length)), q(N.int(m.rows[0].length))]) : undefined),
  [1],
);

registerMatrixHook(
  "augment",
  ([a, b]) => {
    const x = asMat(a, "augment with a matrix"),
      y = asMat(b, "augment with a matrix");
    if (x.rows.length !== y.rows.length) throw new EvalError("augment: the matrices need the same number of rows");
    return mat(x.rows.map((r, i) => [...r, ...y.rows[i]]));
  },
  [2],
);

registerMatrixHook(
  "dotp",
  ([a, b], env) => {
    const x = vectorItems(a, "dotP"),
      y = vectorItems(b, "dotP");
    if (x.length !== y.length) throw new EvalError("dotP: vectors must have the same length");
    return x.reduce((acc, xi, i) => binop("add", acc, binop("mul", xi, y[i], env), env), q(N.ZERO) as Value);
  },
  [2],
);

registerMatrixHook(
  "crossp",
  ([a, b], env) => {
    const pad = (v: Value[]) => (v.length === 2 ? [...v, q(N.ZERO)] : v);
    const x = pad(vectorItems(a, "crossP")),
      y = pad(vectorItems(b, "crossP"));
    if (x.length !== 3 || y.length !== 3) throw new EvalError("crossP needs 2- or 3-element vectors");
    const c = (i: number, j: number) => binop("sub", binop("mul", x[i], y[j], env), binop("mul", x[j], y[i], env), env);
    return likeVector(a, [c(1, 2), c(2, 0), c(0, 1)]);
  },
  [2],
);

/** √(Σ|aᵢⱼ|²): the length of a vector, the Frobenius norm of a matrix. */
function frobenius(xs: Value[], env: Env): Value {
  const ss = xs.reduce(
    (acc, x) => {
      const a = x.k === "c" ? absV(x, env) : x;
      return binop("add", acc, binop("mul", a, a, env), env);
    },
    q(N.ZERO) as Value,
  );
  return callV("sqrt", [ss], env);
}

registerMatrixHook("norm", ([m], env) => (m.k === "mat" ? frobenius(m.rows.flat(), env) : undefined), [1]);

registerMatrixHook(
  "unitv",
  ([v], env) => {
    const items = vectorItems(v, "unitV");
    const n = frobenius(items, env);
    return likeVector(
      v,
      items.map((x) => binop("div", x, n, env)),
    );
  },
  [1],
);

// ---------------------------------------------------------------- LU and QR

/** LU m,l,u,p: l·u = p·m, with partial pivoting. */
export function luDecompose(m: Mat, env: Env): { L: Mat; U: Mat; P: Mat } {
  if (hasExpr(m)) throw new EvalError("LU needs a matrix of numbers");
  const R = valueRing(env, defaultTol(m));
  const rows = m.rows.length,
    cols = m.rows[0].length;
  const U = copy(m.rows);
  const L = identity(R, rows);
  const perm = Array.from({ length: rows }, (_, i) => i);
  for (let c = 0, r = 0; c < cols && r < rows; c++) {
    const p = pivotRow(R, U, c, r);
    if (p < 0) continue;
    if (p !== r) {
      [U[r], U[p]] = [U[p], U[r]];
      [perm[r], perm[p]] = [perm[p], perm[r]];
      for (let k = 0; k < r; k++) [L[r][k], L[p][k]] = [L[p][k], L[r][k]];
    }
    for (let i = r + 1; i < rows; i++) {
      if (R.isZero(U[i][c])) {
        U[i][c] = R.zero();
        continue;
      }
      const f = R.div(U[i][c], U[r][c]);
      L[i][r] = f;
      U[i] = U[i].map((x, j) => (j === c ? R.zero() : j < c ? x : R.sub(x, R.mul(f, U[r][j]))));
    }
    r++;
  }
  const P = perm.map((pi) => Array.from({ length: rows }, (_, j) => q(N.int(pi === j ? 1 : 0))));
  return { L: mat(L), U: mat(U), P: mat(P) };
}

/** QR m,q,r: m = q·r with q orthogonal and r upper triangular (decimals). */
export function qrDecompose(m: Mat): { Q: Mat; R: Mat } {
  const { Q, R } = householderQR(toF(m, "QR"));
  return { Q: fromF(Q), R: fromF(R) };
}

// ---------------------------------------------------------------- matrices with unknowns

/** Functions that build a matrix from numbers, so an expression using them is a matrix expression. */
const MATRIX_MAKERS = new Set([
  "identity",
  "newmat",
  "randmat",
  "constructmat",
  "list►mat",
  "diag",
  "transpose",
  "eigvc",
  "simult",
  "rref",
  "ref",
  "submat",
  "colaugment",
  "rowadd",
  "rowswap",
  "mrow",
  "mrowadd",
  "#index",
  "corrmat",
]);

/**
 * A matrix equation as equations between the entries: [[1,2][3,4]]*[[x][y]]=[[5][6]] is x+2y=5 and 3x+4y=6.
 * Null when neither side is a matrix.
 */
export function matrixEquations(n: Node, env: Env): Node[] | null {
  if (n.type !== "rel" || n.op !== "=" || !(containsMatrix(n.l, env) || containsMatrix(n.r, env))) return null;
  const alg = new Algebra(env);
  const ev = new SymbolicMatrices(env, alg);
  const l = ev.ev(n.l),
    r = ev.ev(n.r);
  if (!("m" in l) && !("m" in r)) return null; // det(…)=0 is an ordinary equation
  if (!("m" in l) || !("m" in r)) throw new EvalError("Both sides of a matrix equation must be matrices");
  if (l.m.length !== r.m.length || l.m[0].length !== r.m[0].length)
    throw new EvalError(`Dimension mismatch: ${dimText(l.m)} = ${dimText(r.m)}`);
  return l.m.flatMap((row, i) =>
    row.map((x, j): Node => ({ type: "rel", op: "=", l: alg.toNode(x), r: alg.toNode(r.m[i][j]) })),
  );
}

/** Whether an expression involves a matrix (written out, stored, or built by a matrix function). */
export function containsMatrix(n: Node, env: Env): boolean {
  let found = false;
  walk(n, (x) => {
    if (found) return;
    if (x.type === "matrix") found = true;
    else if (x.type === "call" && MATRIX_MAKERS.has(x.name)) found = true;
    else if (x.type === "var") {
      const v = lookupVar(x.name, env);
      if (v?.k === "mat" || (v?.k === "expr" && containsMatrix(v.node, env))) found = true;
    }
  });
  return found;
}

/** Simplifies an expression with unknowns that involves matrices: [[a,b][c,d]]^-1, det(…), d([[x^2]],x), … */
export function simplifyMatrixExpr(n: Node, env: Env): Node {
  const alg = new Algebra(env);
  // factor(matrix), propFrac(matrix), …: each element keeps the form the function gives it.
  const sf = n.type === "call" ? SYMBOLIC_FUNCTIONS.get(n.name) : undefined;
  if (n.type === "call" && sf?.keepForm && n.args[0] && containsMatrix(n.args[0], env)) {
    const m = symbolicMatrix(n.args[0], env, alg);
    return {
      type: "matrix",
      rows: m.map((row) => row.map((x) => sf.fn([alg.toNode(x), ...n.args.slice(1)], env))),
    };
  }
  const r = new SymbolicMatrices(env, alg).ev(n);
  return "m" in r ? { type: "matrix", rows: r.m.map((row) => row.map((x) => alg.toNode(x))) } : alg.toNode(r.s);
}

/** The matrix an argument stands for, as algebra fractions. */
function symbolicMatrix(n: Node, env: Env, alg: Algebra): Grid<Frac> {
  const r = new SymbolicMatrices(env, alg).ev(n);
  if (!("m" in r)) throw new EvalError("Expected a matrix");
  return r.m;
}

class SymbolicMatrices {
  private R: Ring<Frac>;
  constructor(
    private env: Env,
    private alg: Algebra,
  ) {
    this.R = fracRing(alg);
  }

  private fromValue(v: Value): MV<Frac> {
    if (v.k === "mat") return { m: v.rows.map((r) => r.map((x) => fracOfValue(this.alg, x, this.env))) };
    return { s: fracOfValue(this.alg, v, this.env) };
  }

  private mat(n: Node, what: string): Grid<Frac> {
    const r = this.ev(n);
    if (!("m" in r)) throw new EvalError(`${what} needs a matrix`);
    return r.m;
  }

  private scalar(n: Node): Frac {
    const r = this.ev(n);
    if ("m" in r) throw new EvalError("Expected a single value, not a matrix");
    return r.s;
  }

  private int(n: Node, what: string): number {
    const k = this.R.int(this.scalar(n));
    if (k === null || k < 1n || k > 10000n) throw new EvalError(`${what} needs a whole number`);
    return Number(k);
  }

  ev(n: Node): MV<Frac> {
    if (!containsMatrix(n, this.env)) {
      // Plain numbers and stored values: evaluate them when that works (matrix makers with numbers, …).
      return { s: this.alg.from(n) };
    }
    const R = this.R;
    switch (n.type) {
      case "matrix":
        return { m: n.rows.map((r) => r.map((x) => this.scalar(x))) };
      case "var": {
        const v = lookupVar(n.name, this.env);
        if (v?.k === "expr") return this.ev(v.node);
        if (v) return this.fromValue(v);
        return { s: this.alg.from(n) };
      }
      case "add":
      case "sub":
      case "mul":
      case "div":
        return gArith(R, n.type, this.ev(n.l), this.ev(n.r));
      case "pow": {
        const base = this.ev(n.l);
        // A^T with no variable T: the transpose.
        if ("m" in base && n.r.type === "var" && n.r.name === "T" && !lookupVar("T", this.env))
          return { m: transpose(base.m) };
        return gArith(R, "pow", base, this.ev(n.r));
      }
      case "neg": {
        const a = this.ev(n.arg);
        return "m" in a ? { m: a.m.map((r) => r.map((x) => R.neg(x))) } : { s: R.neg(a.s) };
      }
      case "call":
        return this.call(n);
      default:
        throw new EvalError("Cannot simplify this matrix expression");
    }
  }

  private call(n: Extract<Node, { type: "call" }>): MV<Frac> {
    const R = this.R;
    const a = n.args;
    const uf = this.env.funcs.get(n.name);
    if (uf && uf.params.length === a.length) {
      const map = new Map(uf.params.map((p, i) => [p, a[i]] as [string, Node]));
      return this.ev(substituteVars(uf.body, map));
    }
    // Matrix makers with plain numbers: the numeric version.
    if (MATRIX_MAKERS.has(n.name) && !a.some((x) => containsMatrix(x, this.env)) && n.name !== "#index") {
      try {
        return this.fromValue(evaluate(n, this.env));
      } catch {
        // Unknowns among the arguments: handled below.
      }
    }
    switch (n.name) {
      case "det":
        return { s: gDet(R, this.mat(a[0], "det")) };
      case "trace": {
        const m = this.mat(a[0], "trace");
        requireSquare(m, "trace");
        return { s: m.reduce((acc, r, i) => R.add(acc, r[i]), R.zero()) };
      }
      case "transpose":
        return { m: transpose(this.mat(a[0], "ᵀ (transpose)")) };
      case "charpoly":
        return { s: this.alg.from(charPolyNode(a, this.env)) };
      case "rref":
      case "ref":
        return { m: gEchelon(R, this.mat(a[0], n.name), n.name === "rref") };
      case "dim": {
        const m = this.mat(a[0], "dim");
        throw new EvalError(`dim of a matrix with unknowns: {${rowsOf(m)},${colsOf(m)}}`);
      }
      case "rowdim":
        return { s: R.fromInt(rowsOf(this.mat(a[0], "rowDim"))) };
      case "coldim":
        return { s: R.fromInt(colsOf(this.mat(a[0], "colDim"))) };
      case "#index": {
        const m = this.mat(a[0], "Indexing");
        const i = this.int(a[1], "The row") - 1;
        if (i >= m.length) throw new EvalError("The row is out of range");
        if (a.length === 2) return { m: [m[i]] };
        const j = this.int(a[2], "The column") - 1;
        if (j >= m[0].length) throw new EvalError("The column is out of range");
        return { s: m[i][j] };
      }
      case "submat": {
        const m = this.mat(a[0], "subMat");
        const [r0, c0, r1, c1] = [1, 2, 3, 4].map((k, idx) =>
          a[k] ? this.int(a[k], "subMat") : idx < 2 ? 1 : idx === 2 ? m.length : m[0].length,
        );
        return { m: m.slice(r0 - 1, r1).map((r) => r.slice(c0 - 1, c1)) };
      }
      case "augment":
      case "colaugment": {
        const x = this.mat(a[0], n.name),
          y = this.mat(a[1], n.name);
        if (n.name === "augment") {
          if (x.length !== y.length) throw new EvalError("augment: the matrices need the same number of rows");
          return { m: x.map((r, i) => [...r, ...y[i]]) };
        }
        if (x[0].length !== y[0].length)
          throw new EvalError("colAugment: the matrices need the same number of columns");
        return { m: [...x, ...y] };
      }
      case "dotp": {
        const x = this.mat(a[0], "dotP").flat(),
          y = this.mat(a[1], "dotP").flat();
        if (x.length !== y.length) throw new EvalError("dotP: vectors must have the same length");
        return { s: x.reduce((acc, xi, i) => R.add(acc, R.mul(xi, y[i])), R.zero()) };
      }
      case "crossp": {
        const m = this.mat(a[0], "crossP");
        const pad = (v: Frac[]) => (v.length === 2 ? [...v, R.zero()] : v);
        const x = pad(m.flat()),
          y = pad(this.mat(a[1], "crossP").flat());
        if (x.length !== 3 || y.length !== 3) throw new EvalError("crossP needs 2- or 3-element vectors");
        const c = (i: number, j: number) => R.sub(R.mul(x[i], y[j]), R.mul(x[j], y[i]));
        const out = [c(1, 2), c(2, 0), c(0, 1)];
        return { m: m.length > 1 ? out.map((v) => [v]) : [out] };
      }
      case "norm": {
        const x = this.mat(a[0], "norm").flat();
        const ss = x.reduce((acc, xi) => R.add(acc, R.mul(xi, xi)), R.zero());
        return { s: this.alg.powRational(ss, N.rat(1n, 2n)) };
      }
      case "mrow":
      case "mrowadd":
      case "rowadd":
      case "rowswap": {
        const mi = n.name === "mrow" || n.name === "mrowadd" ? 1 : 0;
        const m = copy(this.mat(a[mi], n.name));
        const i = this.int(a[mi + 1], n.name) - 1;
        const j = a[mi + 2] ? this.int(a[mi + 2], n.name) - 1 : i;
        if (i >= m.length || j >= m.length) throw new EvalError(`${n.name}: the row is out of range`);
        if (n.name === "rowswap") [m[i], m[j]] = [m[j], m[i]];
        else if (n.name === "rowadd") m[j] = m[j].map((x, c) => R.add(m[i][c], x));
        else {
          const s = this.scalar(a[0]);
          if (n.name === "mrow") m[i] = m[i].map((x) => R.mul(s, x));
          else m[j] = m[j].map((x, c) => R.add(R.mul(s, m[i][c]), x));
        }
        return { m };
      }
    }
    if (n.name in DOT_BINOPS) {
      const op = DOT_BINOPS[n.name];
      const x = this.ev(a[0]),
        y = this.ev(a[1]);
      const one = (u: Frac, v: Frac): Frac => {
        if (op !== "pow") return (gArith(R, op, { s: u }, { s: v }) as { s: Frac }).s;
        return this.alg.from({ type: "pow", l: this.alg.toNode(u), r: this.alg.toNode(v) });
      };
      if ("m" in x && "m" in y) {
        if (x.m.length !== y.m.length || x.m[0].length !== y.m[0].length)
          throw new EvalError("Dimension mismatch (matrix sizes)");
        return { m: x.m.map((r, i) => r.map((u, j) => one(u, y.m[i][j]))) };
      }
      if ("m" in x) return { m: x.m.map((r) => r.map((u) => one(u, (y as { s: Frac }).s))) };
      if ("m" in y) return { m: y.m.map((r) => r.map((v) => one((x as { s: Frac }).s, v))) };
      return { s: one(x.s, (y as { s: Frac }).s) };
    }
    // Any other function of a matrix (d, ∫, expand, factor, approx, sin, …) works on each element.
    const first = this.ev(a[0]);
    if (!("m" in first)) {
      if (a.slice(1).some((x) => containsMatrix(x, this.env)))
        throw new EvalError(`${n.name}() does not take a matrix there`);
      return { s: this.alg.from({ ...n, args: [this.alg.toNode(first.s), ...a.slice(1)] }) };
    }
    if (["exp", "ln", "log", "sqrt", "sin", "cos", "tan", "sinh", "cosh", "tanh"].includes(n.name) && isSquare(first.m))
      throw new EvalError(`${n.name} of a square matrix with unknowns is not supported`);
    return {
      m: first.m.map((r) => r.map((x) => this.alg.from({ ...n, args: [this.alg.toNode(x), ...a.slice(1)] }))),
    };
  }
}

function substituteVars(n: Node, map: Map<string, Node>): Node {
  if (n.type === "var") return map.get(n.name) ?? n;
  const rec = (x: Node) => substituteVars(x, map);
  switch (n.type) {
    case "add":
    case "sub":
    case "mul":
    case "div":
    case "pow":
    case "rel":
    case "and":
    case "or":
    case "convert":
    case "with":
      return { ...n, l: rec(n.l), r: rec(n.r) } as Node;
    case "neg":
    case "fact":
    case "pct":
    case "not":
      return { ...n, arg: rec(n.arg) } as Node;
    case "call":
      return { ...n, args: n.args.map(rec) };
    case "list":
      return { ...n, items: n.items.map(rec) };
    case "matrix":
      return { ...n, rows: n.rows.map((r) => r.map(rec)) };
    default:
      return n;
  }
}

// det, trace and charPoly inside other algebra: solve(det([[x,1][1,x]])=0,x).
for (const name of ["det", "trace", "charpoly"]) {
  SYMBOLIC_FUNCTIONS.set(name, {
    fn: (args, env) => {
      if (!args[0] || !containsMatrix(args[0], env)) throw new EvalError(`${name} needs a matrix`);
      return simplifyMatrixExpr({ type: "call", name, args }, env);
    },
    keepForm: false,
  });
}

/** solve(A*[[x][y]]=b, {x,y}): a matrix equation is the system of equations between its entries. */
function expandMatrixEquations(n: Node, env: Env): Node | null {
  const direct = matrixEquations(n, env);
  if (direct) return { type: "list", items: direct };
  if (n.type === "and" || n.type === "list") {
    const parts = n.type === "and" ? [n.l, n.r] : n.items;
    const expanded = parts.map((p) => expandMatrixEquations(p, env));
    if (expanded.every((e) => !e)) return null;
    return { type: "list", items: parts.map((p, i) => expanded[i] ?? p) };
  }
  return null;
}

for (const name of ["solve", "nsolve"]) {
  registerFunction(name, (args, env) => {
    const eqs = args[0] && expandMatrixEquations(args[0], env);
    return eqs ? evaluate({ type: "call", name, args: [eqs, ...args.slice(1)] }, env) : undefined;
  });
}
