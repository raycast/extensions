// Calculus on the TI-Nspire CAS model: integrals, limits, Taylor series and the curve helpers built on them.

import { Node, containsVar, walk } from "./ast";
import {
  IPoly,
  V,
  add,
  call,
  constOf,
  defineCas,
  div,
  factorIntPolyRaw,
  freeEnv,
  iDivExact,
  mul,
  neg,
  nodeKey,
  num,
  numberOf,
  polyOf,
  pow,
  simplify,
  sub,
  substitute,
  usage,
  variableOf,
} from "./cas";
import { Env, EvalError, Value, evaluate, q, registerFunction } from "./evaluate";
import * as N from "./num";
import { Num } from "./num";
import { freeVars, recognize } from "./solve";
import { Algebra, SYMBOLIC_FUNCTIONS, derivative } from "./symbolic";
import { numericIntegral } from "./functions";

const has = (n: Node, x: string) => containsVar(n, new Set([x]));
const isNum = (n: Node, k?: number) => n.type === "num" && (k === undefined || N.toF(n.value) === k);

/** Simplified with x kept symbolic, shown as a sum of terms. */
function tidy(n: Node, x: string, env: Env): Node {
  const alg = new Algebra(freeEnv(env, [x]), new Set([x]));
  return alg.toTermsNode(alg.from(n));
}

function D(n: Node, x: string, env: Env): Node {
  return new Algebra(freeEnv(env, [x]), new Set([x])).simplifyNode(derivative(n, x, env.settings.angle));
}

/** Radians per plain number in degree or gradian mode (π/180, π/200), or null in radian mode. */
function angleK(env: Env): Node | null {
  const a = env.settings.angle;
  return a === "rad" ? null : div({ type: "const", name: "π" }, num(a === "deg" ? 180 : 200));
}
const FORWARD_TRIG = new Set(["sin", "cos", "tan", "sec", "csc", "cot"]);
/** The inner slope of a trig argument, times the angle-mode factor. */
function trigCoef(u: Node, x: string, env: Env): Node | null {
  const a = linearCoef(u, x, env);
  const k = angleK(env);
  let unit = false;
  walk(u, (m) => {
    if (m.type === "unit") unit = true;
  });
  return a && k && !unit ? mul(a, k) : a;
}

/** a when u = a·x + b with a constant and non-zero, else null. */
function linearCoef(u: Node, x: string, env: Env): Node | null {
  if (!has(u, x)) return null;
  try {
    const d = D(u, x, env);
    if (has(d, x)) return null;
    if (d.type === "num" && N.isZero(d.value)) return null;
    return d;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- integration

const LN = (u: Node) => call("ln", u);
const ABS = (u: Node) => call("abs", u);

/** ∫f(u) du for the basic functions of u. */
function tableIntegral(name: string, u: Node, extra: Node[]): Node | null {
  switch (name) {
    case "sin":
      return neg(call("cos", u));
    case "cos":
      return call("sin", u);
    case "tan":
      return neg(LN(ABS(call("cos", u))));
    case "exp":
      return call("exp", u);
    case "sqrt":
      return mul(div(num(2), num(3)), pow(u, div(num(3), num(2))));
    case "ln":
      return sub(mul(u, LN(u)), u);
    case "log":
      return div(sub(mul(u, LN(u)), u), LN(extra[0] ?? num(10)));
    case "sinh":
      return call("cosh", u);
    case "cosh":
      return call("sinh", u);
    case "tanh":
      return LN(call("cosh", u));
    case "arctan":
      return sub(mul(u, call("arctan", u)), div(LN(add(num(1), pow(u, num(2)))), num(2)));
    case "arcsin":
      return add(mul(u, call("arcsin", u)), call("sqrt", sub(num(1), pow(u, num(2)))));
    case "arccos":
      return sub(mul(u, call("arccos", u)), call("sqrt", sub(num(1), pow(u, num(2)))));
    case "abs":
      return div(mul(u, ABS(u)), num(2));
    case "sec":
      return LN(ABS(add(call("sec", u), call("tan", u))));
    case "csc":
      return neg(LN(ABS(add(call("csc", u), call("cot", u)))));
    case "cot":
      return LN(ABS(call("sin", u)));
  }
  return null;
}

/** The factors of a product, flattened (numeric coefficients included). */
function factorsOf(n: Node): Node[] {
  if (n.type === "mul") return [...factorsOf(n.l), ...factorsOf(n.r)];
  return [n];
}

/** Degree of a polynomial in x with constant coefficients, or -1. */
function polyDegree(n: Node, x: string, env: Env): number {
  try {
    const alg = new Algebra(freeEnv(env, [x]), new Set([x]));
    return polyOf(alg, n, x).length - 1;
  } catch {
    return -1;
  }
}

type RawPoly = Num[];

function rTrim(p: RawPoly): RawPoly {
  const r = [...p];
  while (r.length && N.isZero(r[r.length - 1])) r.pop();
  return r;
}
function rDivmod(a: RawPoly, b: RawPoly): [RawPoly, RawPoly] {
  let r = rTrim(a);
  const quot: RawPoly = new Array(Math.max(0, r.length - b.length + 1)).fill(N.ZERO);
  while (r.length >= b.length && r.length) {
    const k = r.length - b.length;
    const c = N.div(r[r.length - 1], b[b.length - 1]);
    quot[k] = c;
    const next = [...r];
    b.forEach((bc, i) => (next[i + k] = N.sub(next[i + k], N.mul(c, bc))));
    next.pop();
    r = rTrim(next);
  }
  return [rTrim(quot), r];
}
function rMul(a: RawPoly, b: RawPoly): RawPoly {
  if (!a.length || !b.length) return [];
  const r: RawPoly = new Array(a.length + b.length - 1).fill(N.ZERO);
  a.forEach((x, i) => b.forEach((y, j) => (r[i + j] = N.add(r[i + j], N.mul(x, y)))));
  return r;
}
const fromInt = (p: IPoly): RawPoly => p.map((c) => N.rat(c));

function rawPolyNode(p: RawPoly, x: string): Node {
  let acc: Node = num(0);
  p.forEach((c, k) => {
    if (!N.isZero(c)) acc = add(acc, mul(num(c), k === 0 ? num(1) : pow(V(x), num(k))));
  });
  return acc;
}

/** Solves a square linear system over exact rationals; null if singular. */
function solveLinear(M: Num[][], b: Num[]): Num[] | null {
  const n = b.length;
  const A = M.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    const p = A.findIndex((r, i) => i >= col && !N.isZero(r[col]));
    if (p < 0) return null;
    [A[col], A[p]] = [A[p], A[col]];
    const pv = A[col][col];
    A[col] = A[col].map((v) => N.div(v, pv));
    for (let r = 0; r < n; r++) {
      if (r === col || N.isZero(A[r][col])) continue;
      const f = A[r][col];
      A[r] = A[r].map((v, k) => N.sub(v, N.mul(f, A[col][k])));
    }
  }
  return A.map((r) => r[n]);
}

/** ∫N/D dx for polynomials with rational coefficients, by partial fractions. */
function rationalIntegral(Nn: RawPoly, Dn: RawPoly, x: string): Node | null {
  const X = V(x);
  const [quot, rem] = rDivmod(Nn, Dn);
  const terms: Node[] = [];
  quot.forEach((c, k) => {
    if (!N.isZero(c)) terms.push(mul(num(N.div(c, N.int(k + 1))), pow(X, num(k + 1))));
  });
  if (rem.length) {
    // D = lead · Π factors^mult over the rationals.
    let L = 1n;
    for (const c of Dn) if (c.e) L = (L / N.bgcd(L, c.d)) * c.d;
    const { content, factors } = factorIntPolyRaw(Dn.map((c) => (c.e ? (c.n * L) / c.d : 0n)));
    if (factors.some((f) => f.poly.length > 3)) return null;
    // Unknowns: A_k for linear factors, B_k·x + C_k for quadratic ones.
    const basis: { num: RawPoly; f: IPoly; k: number; quad: boolean; x: boolean }[] = [];
    const iMul = (a: IPoly, b: IPoly): IPoly => {
      const r: IPoly = new Array(a.length + b.length - 1).fill(0n);
      a.forEach((u, i) => b.forEach((w, j) => (r[i + j] += u * w)));
      return r;
    };
    const iPow = (a: IPoly, k: number): IPoly => {
      let r: IPoly = [1n];
      for (let i = 0; i < k; i++) r = iMul(r, a);
      return r;
    };
    const Dint = factors.reduce((acc, f) => iMul(acc, iPow(f.poly, f.mult)), [1n] as IPoly);
    for (const f of factors) {
      for (let k = 1; k <= f.mult; k++) {
        const cof = iDivExact(Dint, iPow(f.poly, k));
        if (!cof) return null;
        const base = fromInt(cof);
        if (f.poly.length === 3) {
          basis.push({ num: rMul(base, [N.ZERO, N.ONE]), f: f.poly, k, quad: true, x: true });
          basis.push({ num: base, f: f.poly, k, quad: true, x: false });
        } else basis.push({ num: base, f: f.poly, k, quad: false, x: false });
      }
    }
    const n = basis.length;
    // rem / Dn = rem·(L/content) / Dint
    const target = rem.map((c) => N.mul(c, N.rat(L, content)));
    const M: Num[][] = [];
    const b: Num[] = [];
    for (let row = 0; row < n; row++) {
      M.push(basis.map((bs) => bs.num[row] ?? N.ZERO));
      b.push(target[row] ?? N.ZERO);
    }
    const sol = solveLinear(M, b);
    if (!sol) return null;
    for (let i = 0; i < n; i++) {
      const bs = basis[i];
      const A = sol[i];
      if (bs.quad) {
        if (!bs.x) continue;
        const B = A,
          C = sol[i + 1];
        if (N.isZero(B) && N.isZero(C)) continue;
        if (bs.k > 1) return null;
        const [r0, q0, p0] = bs.f.map((c) => N.rat(c));
        const Q = rawPolyNode([r0, q0, p0], x);
        // (Bx+C)/Q = B/(2p)·Q'/Q + (C - Bq/(2p))/Q
        const half = N.div(B, N.mul(N.int(2), p0));
        if (!N.isZero(half)) terms.push(mul(num(half), LN(Q)));
        const E = N.sub(C, N.mul(half, q0));
        if (!N.isZero(E)) {
          const disc = N.sub(N.mul(N.mul(N.int(4), p0), r0), N.mul(q0, q0)); // 4pr - q² > 0
          const sq = call("sqrt", num(disc));
          terms.push(
            mul(div(mul(num(2), num(E)), sq), call("arctan", div(add(mul(num(N.mul(N.int(2), p0)), X), num(q0)), sq))),
          );
        }
      } else {
        if (N.isZero(A)) continue;
        const [b0, a0] = bs.f.map((c) => N.rat(c));
        const lin = add(mul(num(a0), X), num(b0));
        if (bs.k === 1) terms.push(mul(num(N.div(A, a0)), LN(ABS(lin))));
        else terms.push(mul(num(N.div(A, N.mul(a0, N.int(1 - bs.k)))), pow(lin, num(1 - bs.k))));
      }
    }
  }
  return terms.length ? terms.reduce(add) : num(0);
}

/** n-th antiderivative of exp/sin/cos/sinh/cosh of a linear argument. */
function repeatedIntegral(g: Node, k: number, x: string, env: Env): Node | null {
  let cur: Node = g;
  for (let i = 0; i < k; i++) {
    const r = integ(cur, x, env, 20);
    if (!r) return null;
    cur = simplify(r, freeEnv(env, [x]), [x]);
  }
  return cur;
}

function isLinearTranscendental(f: Node, x: string, env: Env): boolean {
  if (f.type === "call" && ["exp", "sin", "cos", "sinh", "cosh"].includes(f.name))
    return !!linearCoef(f.args[0], x, env);
  if (f.type === "pow" && !has(f.l, x)) return !!linearCoef(f.r, x, env);
  return false;
}
const INVERSE_LIKE = new Set(["ln", "log", "arctan", "arcsin", "arccos"]);

/** An antiderivative of f (unsimplified), or null. */
function integ(f: Node, x: string, env: Env, depth = 0): Node | null {
  if (depth > 24) return null;
  const I = (g: Node) => integ(g, x, env, depth + 1);
  const X = V(x);
  if (!has(f, x)) return mul(f, X);
  switch (f.type) {
    case "var":
      return div(pow(X, num(2)), num(2));
    case "add":
    case "sub": {
      const a = I(f.l),
        b = I(f.r);
      return a && b ? { type: f.type, l: a, r: b } : null;
    }
    case "neg": {
      const a = I(f.arg);
      return a && neg(a);
    }
    case "mul":
      if (!has(f.l, x)) {
        const r = I(f.r);
        return r && mul(f.l, r);
      }
      if (!has(f.r, x)) {
        const r = I(f.l);
        return r && mul(f.r, r);
      }
      break;
    case "div":
      if (!has(f.r, x)) {
        const r = I(f.l);
        return r && div(r, f.r);
      }
      // c/cos²(u) → c·tan(u), c/sin²(u) → -c·cot(u)
      if (
        !has(f.l, x) &&
        f.r.type === "pow" &&
        isNum(f.r.r, 2) &&
        f.r.l.type === "call" &&
        (f.r.l.name === "cos" || f.r.l.name === "sin")
      ) {
        const a = trigCoef(f.r.l.args[0], x, env);
        if (a)
          return mul(f.l, div(f.r.l.name === "cos" ? call("tan", f.r.l.args[0]) : neg(call("cot", f.r.l.args[0])), a));
      }
      // A/ℯ^u = A·ℯ^(-u)
      if (f.r.type === "pow" && f.r.l.type === "const" && f.r.l.name === "e")
        return I(mul(f.l, pow(f.r.l, neg(f.r.r))));
      break;
    case "pow": {
      // sec²(u) → tan(u), csc²(u) → -cot(u)
      if (isNum(f.r, 2) && f.l.type === "call" && (f.l.name === "sec" || f.l.name === "csc")) {
        const a = trigCoef(f.l.args[0], x, env);
        if (a) return div(f.l.name === "sec" ? call("tan", f.l.args[0]) : neg(call("cot", f.l.args[0])), a);
      }
      if (!has(f.r, x)) {
        const a = linearCoef(f.l, x, env);
        if (a) {
          const e = numberOf(f.r, env);
          if (e === -1) return div(LN(ABS(f.l)), a);
          return div(pow(f.l, add(f.r, num(1))), mul(add(f.r, num(1)), a));
        }
      } else if (!has(f.l, x)) {
        const a = linearCoef(f.r, x, env);
        if (a) return div(f, mul(LN(f.l), a));
      }
      break;
    }
    case "call": {
      const u = f.args[0];
      const a =
        u && f.args.slice(1).every((e) => !has(e, x))
          ? FORWARD_TRIG.has(f.name)
            ? trigCoef(u, x, env)
            : linearCoef(u, x, env)
          : null;
      if (a) {
        const t = tableIntegral(f.name, u, f.args.slice(1));
        if (t) return div(t, a);
      }
      break;
    }
  }
  // Rational functions with numeric coefficients: partial fractions.
  try {
    const alg = new Algebra(freeEnv(env, [x]), new Set([x]));
    const fr = alg.from(f);
    const one = alg.from(num(1)).n;
    const top = polyOf(alg, alg.toNode({ n: fr.n, d: one }), x),
      bottom = polyOf(alg, alg.toNode({ n: fr.d, d: one }), x);
    const tn = top.map(constOf),
      bn = bottom.map(constOf);
    if (bottom.length > 1 && tn.every((c) => c?.e) && bn.every((c) => c?.e)) {
      const r = rationalIntegral(tn as Num[], bn as Num[], x);
      if (r) return r;
    } else if (bottom.length === 1 && top.length) {
      // A polynomial with symbolic coefficients: term by term.
      const c0 = alg.toNode(alg.div(fracOne(alg), { n: fr.d, d: one }));
      return mul(c0, top.map((c, k) => mul(alg.toNode(c), div(pow(X, num(k + 1)), num(k + 1)))).reduce(add));
    }
  } catch {
    // not rational in x
  }
  const fs = factorsOf(f);
  // ℯ^(au+…)·sin(bu+…) and ·cos: the closed form of the cyclic integration by parts.
  {
    const consts = fs.filter((g) => !has(g, x));
    const vars = fs.filter((g) => has(g, x));
    if (vars.length === 2) {
      const ex = vars.find(
        (g) =>
          (g.type === "pow" && g.l.type === "const" && g.l.name === "e") || (g.type === "call" && g.name === "exp"),
      );
      const tr = vars.find((g) => g.type === "call" && (g.name === "sin" || g.name === "cos"));
      if (ex && tr && tr.type === "call") {
        const eu = ex.type === "pow" ? ex.r : (ex as Extract<Node, { type: "call" }>).args[0];
        const a = linearCoef(eu, x, env),
          b = trigCoef(tr.args[0], x, env);
        if (a && b) {
          const S = call("sin", tr.args[0]),
            C = call("cos", tr.args[0]);
          // ∫e·sin = e(a·sin - b·cos)/(a²+b²); ∫e·cos = e(a·cos + b·sin)/(a²+b²)
          const top = tr.name === "sin" ? sub(mul(a, S), mul(b, C)) : add(mul(a, C), mul(b, S));
          const res = div(mul(ex, top), add(pow(a, num(2)), pow(b, num(2))));
          return consts.length ? mul(consts.reduce(mul), res) : res;
        }
      }
    }
  }
  // Polynomial × exp/sin/cos of a linear argument: repeated integration by parts (tabular method).
  {
    const trans = fs.filter((g) => has(g, x) && polyDegree(g, x, env) < 0);
    const poly = fs.filter((g) => !trans.includes(g));
    if (trans.length === 1 && isLinearTranscendental(trans[0], x, env)) {
      const P = poly.length ? poly.reduce(mul) : num(1);
      const deg = polyDegree(P, x, env);
      if (deg >= 0 && deg <= 12) {
        const parts: Node[] = [];
        let Pk = P;
        for (let j = 0; j <= deg; j++) {
          const G = repeatedIntegral(trans[0], j + 1, x, env);
          if (!G) return null;
          parts.push(j % 2 ? neg(mul(Pk, G)) : mul(Pk, G));
          Pk = D(Pk, x, env);
        }
        return parts.reduce(add);
      }
    }
    // Polynomial × ln/arctan/…: ∫P·L = Q·L - ∫Q·L′ with Q = ∫P.
    if (trans.length === 1 && trans[0].type === "call" && INVERSE_LIKE.has(trans[0].name) && poly.length) {
      const P = poly.reduce(mul);
      if (polyDegree(P, x, env) >= 0) {
        const Q = I(P);
        if (Q) {
          const rest = I(simplify(mul(Q, D(trans[0], x, env)), freeEnv(env, [x]), [x]));
          if (rest) return sub(mul(Q, trans[0]), rest);
        }
      }
    }
  }
  // c/√(αx²+βx+γ): arcsin or ln after completing the square.
  {
    const r = inverseSqrtQuadratic(f, x, env) ?? sqrtQuadratic(f, x, env);
    if (r) return r;
  }
  // Substitution: f = g(u)·u′ for an inner expression u.
  const sub0 = substitution(f, x, env, depth);
  if (sub0) return sub0;
  // Products and powers of sines and cosines: rewrite as a sum of single sines and cosines.
  if (onlyTrig(f, x, env)) {
    const tc = SYMBOLIC_FUNCTIONS.get("tcollect");
    if (tc) {
      const lin = tc.fn([f], env);
      if (nodeKey(lin) !== nodeKey(f) && !onlyTrigProducts(lin)) return I(lin);
    }
  }
  return null;
}

/** ∫√(αx²+βx+γ) dx by completing the square. */
function sqrtQuadratic(f: Node, x: string, env: Env): Node | null {
  let c: Node = num(1),
    rad: Node;
  if (f.type === "call" && f.name === "sqrt") rad = f.args[0];
  else if (f.type === "mul" && !has(f.l, x) && f.r.type === "call" && f.r.name === "sqrt")
    [c, rad] = [f.l, f.r.args[0]];
  else return null;
  const alg = new Algebra(freeEnv(env, [x]), new Set([x]));
  let p;
  try {
    p = polyOf(alg, rad, x).map(constOf);
  } catch {
    return null;
  }
  if (p.length !== 3 || p.some((v) => !v)) return null;
  const [g, b, a] = p as Num[];
  const X = V(x);
  const Q = call("sqrt", rad);
  const lin = add(mul(num(N.mul(N.int(2), a)), X), num(b)); // 2ax + b
  const disc = N.sub(N.mul(N.mul(N.int(4), a), g), N.mul(b, b)); // 4ac - b²
  const first = div(mul(lin, Q), num(N.mul(N.int(4), a)));
  if (N.sign(a) > 0) {
    const sa = call("sqrt", num(a));
    const second = mul(div(num(disc), mul(num(N.mul(N.int(8), a)), sa)), LN(ABS(add(lin, mul(mul(num(2), sa), Q)))));
    return mul(c, add(first, second));
  }
  // a < 0: … + (4ac-b²)/(8a·√|a|)·arcsin((2|a|x - b)/√(b²-4ac))
  const A = N.neg(a);
  const sA = call("sqrt", num(A));
  const second = mul(
    div(num(N.neg(disc)), mul(num(N.mul(N.int(8), A)), sA)),
    call("arcsin", div(sub(mul(num(N.mul(N.int(2), A)), X), num(b)), call("sqrt", num(N.neg(disc))))),
  );
  return mul(c, add(first, second));
}

function inverseSqrtQuadratic(f: Node, x: string, env: Env): Node | null {
  let c: Node, rad: Node;
  if (f.type === "div" && !has(f.l, x) && f.r.type === "call" && f.r.name === "sqrt") [c, rad] = [f.l, f.r.args[0]];
  else if (
    f.type === "div" &&
    f.r.type === "mul" &&
    !has(f.r.l, x) &&
    f.r.r.type === "call" &&
    f.r.r.name === "sqrt" &&
    !has(f.l, x)
  )
    [c, rad] = [div(f.l, f.r.l), f.r.r.args[0]];
  else return null;
  const alg = new Algebra(freeEnv(env, [x]), new Set([x]));
  let p;
  try {
    p = polyOf(alg, rad, x).map(constOf);
  } catch {
    return null;
  }
  if (p.length !== 3 || p.some((v) => !v)) return null;
  const [g, b, a] = p as Num[];
  const X = V(x);
  if (N.sign(a) < 0) {
    // -|a|(x-h)² + k: (1/√|a|)·arcsin((x-h)/√(k/|a|))
    const A = N.neg(a);
    const h = N.div(b, N.mul(N.int(2), A));
    const k = N.add(g, N.div(N.mul(b, b), N.mul(N.int(4), A)));
    if (N.sign(k) <= 0) return null;
    return mul(div(c, call("sqrt", num(A))), call("arcsin", div(sub(X, num(h)), call("sqrt", num(N.div(k, A))))));
  }
  // (1/√a)·ln|2a·x + b + 2√a·√Q|
  const sa = call("sqrt", num(a));
  return mul(
    div(c, sa),
    LN(ABS(add(add(mul(num(N.mul(N.int(2), a)), X), num(b)), mul(mul(num(2), sa), call("sqrt", rad))))),
  );
}

function fracOne(alg: Algebra) {
  return alg.from(num(1));
}

/** Whether x appears only inside sin/cos of linear arguments. */
function onlyTrig(f: Node, x: string, env: Env): boolean {
  let ok = true,
    any = false;
  const rec = (m: Node) => {
    if (m.type === "call" && (m.name === "sin" || m.name === "cos")) {
      if (!linearCoef(m.args[0], x, env)) ok = false;
      any = true;
      return;
    }
    if (m.type === "var" && m.name === x) ok = false;
    for (const k of ["l", "r", "arg"] as const) {
      const c = (m as Record<string, unknown>)[k];
      if (c && typeof c === "object") rec(c as Node);
    }
    if (m.type === "call") m.args.forEach(rec);
  };
  rec(f);
  return ok && any;
}
function onlyTrigProducts(n: Node): boolean {
  let prod = false;
  walk(n, (m) => {
    if (
      m.type === "mul" &&
      [m.l, m.r].filter((s) => s.type === "call" && (s.name === "sin" || s.name === "cos")).length === 2
    )
      prod = true;
  });
  return prod;
}

/** u-substitution: for an inner expression u with f/u′ a function of u alone. */
function substitution(f: Node, x: string, env: Env, depth: number): Node | null {
  const fe = freeEnv(env, [x]);
  const cands = new Map<string, Node>();
  walk(f, (m) => {
    if (m.type === "call") {
      for (const a of m.args) if (has(a, x) && !linearCoef(a, x, env)) cands.set(nodeKey(a), a);
      if (has(m, x)) cands.set(nodeKey(m), m);
    }
    if (m.type === "pow") {
      if (has(m.l, x) && !linearCoef(m.l, x, env)) cands.set(nodeKey(m.l), m.l);
      if (has(m.r, x) && !linearCoef(m.r, x, env)) cands.set(nodeKey(m.r), m.r);
      if (has(m.l, x) && m.l.type === "call") cands.set(nodeKey(m.l), m.l);
    }
  });
  const U = "u​";
  for (const u0 of cands.values()) {
    try {
      const u = simplify(u0, fe, [x]);
      const du = D(u, x, env);
      if (isNum(du, 0)) continue;
      const qn = simplify(div(f, du), fe, [x]);
      const key = nodeKey(u);
      const replace = (m: Node): Node => {
        if (nodeKey(m) === key) return V(U);
        if (m.type === "var") return m;
        switch (m.type) {
          case "add":
          case "sub":
          case "mul":
          case "div":
          case "pow":
            return { ...m, l: replace(m.l), r: replace(m.r) } as Node;
          case "neg":
            return { ...m, arg: replace(m.arg) };
          case "call":
            return { ...m, args: m.args.map(replace) };
          default:
            return m;
        }
      };
      const g = replace(qn);
      if (has(g, x)) continue;
      const G = integ(g, U, env, depth + 1);
      if (G) return substitute(G, U, u);
    } catch {
      // try the next candidate
    }
  }
  return null;
}

/** Checks F′ = f numerically at a few points. */
function verifyAntiderivative(F: Node, f: Node, x: string, env: Env): boolean {
  const pts = [0.37, 0.83, 1.41, 2.29, -0.61, -1.73, 3.7];
  let ok = 0,
    tried = 0;
  for (const t of pts) {
    const at = (n: Node, v: number) => {
      const e = { ...env, locals: new Map([...(env.locals ?? []), [x, q(N.fl(v))] as [string, Value]]) };
      const r = evaluate(n, e);
      return r.k === "q" ? N.toF(r.num) : NaN;
    };
    try {
      const h = 1e-5 * Math.max(1, Math.abs(t));
      const d = (at(F, t + h) - at(F, t - h)) / (2 * h);
      const fv = at(f, t);
      if (!Number.isFinite(d) || !Number.isFinite(fv)) continue;
      tried++;
      if (Math.abs(d - fv) <= 1e-5 * Math.max(1, Math.abs(fv))) ok++;
    } catch {
      // undefined here
    }
  }
  return tried > 0 && ok === tried;
}

/** A verified antiderivative of f, simplified; null if none was found. */
export function antiderivative(f: Node, x: string, env: Env): Node | null {
  const fe = freeEnv(env, [x]);
  let body: Node;
  try {
    body = simplify(f, fe, [x]);
  } catch {
    body = f;
  }
  const F = integ(body, x, fe) ?? (nodeKey(body) !== nodeKey(f) ? integ(f, x, fe) : null);
  if (!F) return null;
  let out: Node;
  try {
    out = tidy(F, x, fe);
  } catch {
    out = F;
  }
  // Parameters get test values so the check can run numerically.
  const params = freeVars(add(out, body), fe).filter((v) => v !== x);
  const testEnv: Env = {
    ...fe,
    locals: new Map([...(fe.locals ?? []), ...params.map((p, i) => [p, q(N.fl(1.3 + 0.7 * i))] as [string, Value])]),
  };
  if (verifyAntiderivative(out, body, x, testEnv)) return out;
  // In degree or gradian mode, inverse trig functions from the formulas (arctan, arcsin) give angles in that mode:
  // scale them back to radians.
  const k = angleK(env);
  if (k) {
    const scaled = scaleInverseTrig(out, k);
    let tidied: Node;
    try {
      tidied = tidy(scaled, x, fe);
    } catch {
      tidied = scaled;
    }
    if (verifyAntiderivative(tidied, body, x, testEnv)) return tidied;
  }
  return null;
}

function scaleInverseTrig(n: Node, k: Node): Node {
  const rec = (m: Node): Node => {
    if (m.type === "call" && ["arcsin", "arccos", "arctan"].includes(m.name)) return mul(k, m);
    switch (m.type) {
      case "add":
      case "sub":
      case "mul":
      case "div":
      case "pow":
        return { ...m, l: rec(m.l), r: rec(m.r) } as Node;
      case "neg":
        return { ...m, arg: rec(m.arg) };
      default:
        return m;
    }
  };
  return rec(n);
}

function integralFn(args: Node[], env: Env): Node {
  usage(args, 2, 4, "∫(expression, variable[, lower, upper])");
  if (args.length === 3) throw new EvalError("Usage: ∫(expression, variable[, lower, upper])");
  const x = variableOf(args[1], args[0], env, "∫");
  const F = antiderivative(args[0], x, env);
  if (args.length === 2) {
    if (!F) throw new EvalError("Unable to find an antiderivative; give bounds for a numeric integral");
    return F;
  }
  const [a, b] = [args[2], args[3]];
  const symbolicBounds = freeVars(add(a, b), env).length > 0;
  if (F) {
    const fe = freeEnv(env, [x]);
    const at = (v: Node) => simplify(substitute(F, x, v), fe);
    try {
      const exact = simplify(sub(at(b), at(a)), env);
      if (symbolicBounds) return exact;
      // Cross-check with the numeric integral (catches singularities inside the interval).
      const nv = numericIntegral(args, env);
      const ev = numberOf(exact, env);
      const nvv = nv.k === "q" ? N.toF(nv.num) : nv.k === "expr" ? numberOf(nv.node, env) : null;
      if (ev !== null && nvv !== null && Math.abs(ev - nvv) <= 1e-6 * Math.max(1, Math.abs(nvv))) return exact;
      if (nv.k === "q") return num(nv.num);
      if (nv.k === "expr") return nv.node;
    } catch {
      // fall through to the numeric integral
    }
  }
  if (symbolicBounds) throw new EvalError("Unable to find an antiderivative for symbolic bounds");
  const nv = numericIntegral(args, env);
  if (nv.k === "expr") return nv.node;
  if (nv.k === "q" && Object.values(nv.dim).every((d) => d === 0)) return num(nv.num);
  throw new UnitIntegral(nv);
}

/** Integrals with units are left to the numeric integrator. */
class UnitIntegral extends Error {
  constructor(public value: Value) {
    super("unit integral");
  }
}

defineCas("integral", integralFn);
// The evaluator path keeps units: fall back to the numeric integral for them.
registerFunction("integral", (args, env) => {
  try {
    const node = integralFn(args, env);
    if (!freeVars(node, env).length) {
      try {
        const v = evaluate(node, env);
        if (v.k === "q" && v.num.e) return v;
      } catch {
        // keep the expression
      }
    }
    return { k: "expr", node };
  } catch (e) {
    if (e instanceof UnitIntegral) return e.value;
    throw e;
  }
});

// ---------------------------------------------------------------- limits

const INF: Node = { type: "const", name: "∞" };
const isInfNode = (n: Node): boolean =>
  (n.type === "const" && n.name === "∞") || (n.type === "neg" && isInfNode(n.arg));
const UNDEF: Node = { type: "var", name: "undef" };

interface Lim {
  node: Node;
  /** Numeric value: ±Infinity, NaN when undefined, or null when symbolic. */
  v: number | null;
}

function limValue(node: Node, env: Env): Lim {
  if (isInfNode(node)) return { node, v: node.type === "neg" ? -Infinity : Infinity };
  return { node, v: freeVars(node, env).length ? null : numberOf(node, env) };
}
const infLim = (sign: number): Lim => (sign > 0 ? { node: INF, v: Infinity } : { node: neg(INF), v: -Infinity });

/** One-sided numeric estimate of the limit at a finite point (dir ±1) or at ±∞ (a = ±Infinity). */
function numericLimit(f: Node, x: string, a: number, dir: number, env: Env): number {
  const at = (t: number) => {
    try {
      const e = { ...env, locals: new Map([...(env.locals ?? []), [x, q(N.fl(t))] as [string, Value]]) };
      const r = evaluate(f, e);
      return r.k === "q" ? N.toF(r.num) : NaN;
    } catch {
      return NaN;
    }
  };
  const vals: number[] = [];
  for (let k = 2; k <= 8; k++) {
    const h = 10 ** -k;
    vals.push(at(a + dir * h * Math.max(1, Math.abs(a))));
  }
  const last = vals[vals.length - 1],
    prev = vals[vals.length - 2];
  if (!Number.isFinite(last)) return last;
  // Growing without bound: same sign, magnitudes increasing fast.
  if (Math.abs(last) > 1e5 && Math.abs(last) > 5 * Math.abs(prev) && Math.sign(last) === Math.sign(prev))
    return Math.sign(last) * Infinity;
  // Richardson extrapolation on steps h and h/10 (error ~ c·h), from the more stable middle of the sequence.
  const ext: number[] = [];
  for (let i = 0; i + 1 < vals.length; i++) ext.push((10 * vals[i + 1] - vals[i]) / 9);
  for (let i = 2; i + 1 < ext.length; i++) {
    if (Math.abs(ext[i] - ext[i + 1]) <= 1e-7 * Math.max(1, Math.abs(ext[i]))) return ext[i + 1];
  }
  if (Math.abs(last - prev) <= 1e-6 * Math.max(1, Math.abs(last))) return last;
  return NaN;
}

function limit(f: Node, x: string, a: Node, dir: number, env: Env, depth = 0): Lim {
  if (depth > 10) throw new EvalError("limit: unable to determine the limit");
  const fe = freeEnv(env, [x]);
  let g: Node;
  try {
    g = simplify(f, fe, [x]);
  } catch {
    g = f;
  }
  if (!has(g, x)) return limValue(simplify(g, env), env);
  // At ±∞: substitute x = ±1/t and approach t → 0⁺.
  if (isInfNode(a)) {
    const sgn = a.type === "neg" ? -1 : 1;
    const T = "t​";
    const h = substitute(g, x, div(num(sgn), V(T)));
    return limit(h, T, num(0), 1, env, depth + 1);
  }
  // Direct substitution when the expression is defined there (not across jumps of sign, floor, …).
  const jumps = hasJump(g);
  if (!jumps)
    try {
      const val = simplify(substitute(g, x, a), env);
      const lv = limValue(val, env);
      if (lv.v === null ? !hasUndefined(val) : Number.isFinite(lv.v)) return lv;
    } catch {
      // not defined at the point
    }
  const others = freeVars(g, fe).filter((v) => v !== x);
  // Two-sided limits whose one-sided limits differ do not exist (|x|/x, 1/x at 0).
  if (!dir && !others.length) {
    const av = numberOf(a, env);
    if (av !== null) {
      const l = numericLimit(g, x, av, -1, env),
        r = numericLimit(g, x, av, 1, env);
      const differ =
        (Number.isFinite(l) || Number.isFinite(r) ? Math.abs(l - r) > 1e-4 * Math.max(1, Math.abs(l)) : l !== r) &&
        !Number.isNaN(l) &&
        !Number.isNaN(r);
      if (differ) return { node: UNDEF, v: NaN };
    }
  }
  // Quotients: limits of numerator and denominator, L'Hôpital for 0/0 and ∞/∞.
  const alg = new Algebra(fe, new Set([x]));
  if (jumps && !others.length) return numericOnly(g, x, a, dir, env);
  const fr = alg.from(g);
  const one = alg.from(num(1)).n;
  const Nn = alg.toNode({ n: fr.n, d: one }),
    Dn = alg.toNode({ n: fr.d, d: one });
  if (has(Dn, x)) {
    const ln = limit(Nn, x, a, dir, env, depth + 1),
      ld = limit(Dn, x, a, dir, env, depth + 1);
    const zero = (l: Lim) => l.v === 0;
    const inf = (l: Lim) => l.v !== null && !Number.isFinite(l.v) && !Number.isNaN(l.v);
    if ((zero(ln) && zero(ld)) || (inf(ln) && inf(ld))) {
      return limit(div(D(Nn, x, env), D(Dn, x, env)), x, a, dir, env, depth + 1);
    }
    if (ld.v !== null && Number.isFinite(ld.v) && ld.v !== 0 && ln.v !== null && !Number.isNaN(ln.v)) {
      if (!Number.isFinite(ln.v)) return infLim(Math.sign(ln.v) * Math.sign(ld.v));
      return limValue(simplify(div(ln.node, ld.node), env), env);
    }
    if (ld.v !== null && Number.isFinite(ld.v) && ld.v !== 0 && ln.v === null)
      return limValue(simplify(div(ln.node, ld.node), env), env);
    if (zero(ld) && ln.v !== null && ln.v !== 0 && !others.length) {
      // c/0: infinite, signed by the side of approach.
      const s = numericLimit(g, x, numberOf(a, env) ?? 0, dir || 1, env);
      if (!Number.isFinite(s) && !Number.isNaN(s)) return infLim(Math.sign(s));
    }
  }
  // u^v with v depending on x: exp(lim v·ln u).
  if (g.type === "pow" && has(g.r, x)) {
    const inner = limit(mul(g.r, LN(g.l)), x, a, dir, env, depth + 1);
    if (inner.v === -Infinity) return limValue(num(0), env);
    if (inner.v === Infinity) return infLim(1);
    if (inner.v === null || Number.isFinite(inner.v)) {
      const E: Node = { type: "const", name: "e" };
      const node = isNum(inner.node, 0) ? num(1) : isNum(inner.node, 1) ? E : pow(E, inner.node);
      return { node, v: inner.v === null ? null : Math.exp(inner.v) };
    }
  }
  // 0·∞: u·v = u / (1/v).
  if (g.type === "mul" && has(g.l, x) && has(g.r, x)) {
    const l1 = limit(g.l, x, a, dir, env, depth + 1);
    const l2 = limit(g.r, x, a, dir, env, depth + 1);
    const inf = (l: Lim) => l.v !== null && !Number.isFinite(l.v) && !Number.isNaN(l.v);
    if ((l1.v === 0 && inf(l2)) || (inf(l1) && l2.v === 0)) {
      const [z, w] = l1.v === 0 ? [g.l, g.r] : [g.r, g.l];
      return limit(div(z, div(num(1), w)), x, a, dir, env, depth + 1);
    }
    if (l1.v !== null && l2.v !== null && Number.isFinite(l1.v) && Number.isFinite(l2.v))
      return limValue(simplify(mul(l1.node, l2.node), env), env);
  }
  if (others.length) throw new EvalError("limit: unable to determine the limit");
  // Numeric estimate, recognized as an exact number when possible.
  const av = numberOf(a, env);
  if (av === null) throw new EvalError("limit: the point must be a number or ±∞");
  const side = (s: number) => numericLimit(g, x, av, s, env);
  const v = dir
    ? side(dir)
    : (() => {
        const l = side(-1),
          r = side(1);
        if (Number.isNaN(l) || Number.isNaN(r)) return NaN;
        if (l === r) return l;
        return Math.abs(l - r) <= 1e-6 * Math.max(1, Math.abs(l)) ? (l + r) / 2 : NaN;
      })();
  if (Number.isNaN(v)) return { node: UNDEF, v: NaN };
  if (!Number.isFinite(v)) return infLim(Math.sign(v));
  return { node: recognize(Number(v.toPrecision(8))) ?? num(N.fl(v)), v };
}

const JUMPS = new Set([
  "sign",
  "floor",
  "ceiling",
  "ipart",
  "fpart",
  "round",
  "int",
  "when",
  "piecewise",
  "mod",
  "remain",
]);
function hasJump(n: Node): boolean {
  let j = false;
  walk(n, (m) => {
    if (m.type === "call" && JUMPS.has(m.name)) j = true;
  });
  return j;
}

function numericOnly(g: Node, x: string, a: Node, dir: number, env: Env): Lim {
  const av = numberOf(a, env);
  if (av === null) throw new EvalError("limit: the point must be a number or ±∞");
  const v = dir
    ? numericLimit(g, x, av, dir, env)
    : (() => {
        const l = numericLimit(g, x, av, -1, env),
          r = numericLimit(g, x, av, 1, env);
        return Math.abs(l - r) <= 1e-6 * Math.max(1, Math.abs(l)) ? r : NaN;
      })();
  if (Number.isNaN(v)) return { node: UNDEF, v: NaN };
  if (!Number.isFinite(v)) return infLim(Math.sign(v));
  return { node: recognize(Number(v.toPrecision(8))) ?? num(N.fl(v)), v };
}

function hasUndefined(n: Node): boolean {
  let bad = false;
  walk(n, (m) => {
    if (m.type === "num" && !m.value.e && !Number.isFinite(m.value.v)) bad = true;
    if (m.type === "const" && m.name === "∞") bad = true;
  });
  return bad;
}

defineCas("limit", (args, env) => {
  usage(args, 3, 4, "limit(expression, variable, point[, direction])");
  const x = variableOf(args[1], args[0], env, "limit");
  const dirV = args[3] ? numberOf(args[3], env) : 0;
  if (dirV === null) throw new EvalError("limit: the direction must be a number (-1, 0 or 1)");
  return limit(args[0], x, args[2], Math.sign(dirV), env).node;
});

// ---------------------------------------------------------------- Taylor series

/** Coefficients c_k of (x-a)^k for k = 0…order. */
function taylorCoeffs(f: Node, x: string, order: number, a: Node, env: Env): Node[] {
  const fe = freeEnv(env, [x]);
  const out: Node[] = [];
  let Dk = simplify(f, fe, [x]);
  let fact = 1n;
  for (let k = 0; k <= order; k++) {
    if (k > 0) {
      Dk = D(Dk, x, env);
      fact *= BigInt(k);
    }
    const at = limit(Dk, x, a, 0, env);
    if (at.v !== null && !Number.isFinite(at.v))
      throw new EvalError("taylor: the function is not analytic at this point");
    out.push(simplify(div(at.node, num(fact)), env));
  }
  return out;
}

/** Σ c_k (x-a)^(k+shift), highest power first, each term on its own. */
function seriesNode(cs: Node[], x: string, a: Node, shift: number, env: Env): Node {
  const base = isNum(a, 0) ? V(x) : sub(V(x), a);
  const terms: Node[] = [];
  cs.forEach((c, k) => {
    if (isNum(c, 0)) return;
    const e = k + shift;
    const xp = e === 0 ? null : e === 1 ? base : pow(base, num(e));
    terms.push(xp ? (isNum(a, 0) ? tidy(mul(c, xp), x, env) : scaled(c, xp)) : c);
  });
  if (!terms.length) return num(0);
  return terms.reverse().reduce((acc, t) => (t.type === "neg" ? sub(acc, t.arg) : add(acc, t)));
}

/** c·t written like the Nspire: t, -t, t/2, -(t)/2, 3·t, c·t. */
function scaled(c: Node, t: Node): Node {
  const v = c.type === "num" ? c.value : c.type === "neg" && c.arg.type === "num" ? N.neg(c.arg.value) : null;
  if (!v || !v.e) return mul(c, t);
  const negative = v.n < 0n;
  const n = negative ? -v.n : v.n;
  let out: Node = n === 1n ? t : mul(num(n), t);
  if (v.d !== 1n) out = div(out, num(v.d));
  return negative ? neg(out) : out;
}

function orderArg(n: Node, env: Env, what: string): number {
  const k = numberOf(n, env);
  if (k === null || !Number.isInteger(k) || k < 0 || k > 30)
    throw new EvalError(`${what}: the order must be a whole number from 0 to 30`);
  return k;
}

defineCas(
  "taylor",
  (args, env) => {
    usage(args, 3, 4, "taylor(expression, variable, order[, point])");
    const x = variableOf(args[1], args[0], env, "taylor");
    const order = orderArg(args[2], env, "taylor");
    const a = args[3] ?? num(0);
    return seriesNode(taylorCoeffs(args[0], x, order, a, env), x, a, 0, env);
  },
  true,
);

/** Laurent series: (x-a)^m·f is analytic for the pole order m. */
function laurent(f: Node, x: string, order: number, a: Node, env: Env): { cs: Node[]; shift: number } {
  const base = isNum(a, 0) ? V(x) : sub(V(x), a);
  for (let m = 0; m <= 12; m++) {
    const g = m ? mul(pow(base, num(m)), f) : f;
    const l = limit(g, x, a, 0, env);
    if (l.v === null || Number.isFinite(l.v)) {
      try {
        return { cs: taylorCoeffs(g, x, order + m, a, env), shift: -m };
      } catch {
        // try a higher pole order
      }
    }
  }
  throw new EvalError("series: unable to expand at this point");
}

defineCas(
  "series",
  (args, env) => {
    usage(args, 3, 4, "series(expression, variable, order[, point])");
    const x = variableOf(args[1], args[0], env, "series");
    const order = orderArg(args[2], env, "series");
    const a = args[3] ?? num(0);
    const { cs, shift } = laurent(args[0], x, order, a, env);
    return seriesNode(cs.slice(0, order - shift + 1), x, a, shift, env);
  },
  true,
);

defineCas(
  "dominantterm",
  (args, env) => {
    usage(args, 2, 3, "dominantTerm(expression, variable[, point])");
    const x = variableOf(args[1], args[0], env, "dominantTerm");
    const a = args[2] ?? num(0);
    if (isInfNode(a)) {
      // At ±∞ the dominant term is the lowest-order term in t = 1/x.
      const T = "t​";
      const sgn = a.type === "neg" ? -1 : 1;
      const { cs, shift } = laurent(substitute(args[0], x, div(num(sgn), V(T))), T, 12, num(0), env);
      const k = cs.findIndex((c) => !isNum(c, 0));
      if (k < 0) return num(0);
      const e = k + shift;
      return tidy(mul(cs[k], pow(div(num(sgn), V(x)), num(e))), x, env);
    }
    const { cs, shift } = laurent(args[0], x, 12, a, env);
    const k = cs.findIndex((c) => !isNum(c, 0));
    if (k < 0) return num(0);
    return seriesNode([cs[k]], x, a, k + shift, env);
  },
  true,
);

// ---------------------------------------------------------------- curve helpers

/** f with x set to v, simplified. */
function at(f: Node, x: string, v: Node, env: Env): Node {
  return simplify(substitute(f, x, v), env);
}

/** The point given as x=value in the variable argument, or by a stored value of x. */
function pointOf(arg: Node, x: string, env: Env): Node | null {
  if (arg.type === "rel" && arg.op === "=") return arg.r;
  const v = env.locals?.get(x) ?? env.vars.get(x);
  if (v?.k === "q") return num(v.num);
  return null;
}

function differenceQuotient(kind: "avg" | "central") {
  return (args: Node[], env: Env): Node => {
    usage(args, 2, 3, `${kind === "avg" ? "avgRC" : "centralDiff"}(expression, variable[=value][, step])`);
    const x = variableOf(args[1], args[0], env, kind === "avg" ? "avgRC" : "centralDiff");
    const h = args[2] ?? num(N.fl(0.001));
    const p = pointOf(args[1], x, env);
    const fe = freeEnv(env, [x]);
    const X = V(x);
    const expr =
      kind === "avg"
        ? div(sub(substitute(args[0], x, add(X, h)), args[0]), h)
        : div(sub(substitute(args[0], x, add(X, h)), substitute(args[0], x, sub(X, h))), mul(num(2), h));
    if (p) return at(expr, x, p, env);
    return simplify(expr, fe, [x]);
  };
}
defineCas("avgrc", differenceQuotient("avg"));
defineCas("centraldiff", differenceQuotient("central"));

defineCas("tangentline", (args, env) => {
  usage(args, 3, 3, "tangentLine(expression, variable, point)");
  const x = variableOf(args[1], args[0], env, "tangentLine");
  const a = args[2];
  const fe = freeEnv(env, [x]);
  const slope = at(D(args[0], x, env), x, a, env);
  return tidy(add(at(args[0], x, a, env), mul(slope, sub(V(x), a))), x, fe);
});

defineCas("normalline", (args, env) => {
  usage(args, 3, 3, "normalLine(expression, variable, point)");
  const x = variableOf(args[1], args[0], env, "normalLine");
  const a = args[2];
  const fe = freeEnv(env, [x]);
  const slope = at(D(args[0], x, env), x, a, env);
  const y0 = at(args[0], x, a, env);
  if (isNum(slope, 0)) return { type: "rel", op: "=", l: V(x), r: a };
  return tidy(sub(y0, div(sub(V(x), a), slope)), x, fe);
});

/** dy/dx of an implicit curve F(x,y)=0: -F_x/F_y, and higher orders by differentiating again. */
defineCas("impdif", (args, env) => {
  usage(args, 3, 4, "impDif(equation, variable, dependent variable[, order])");
  const x = variableOf(args[1], args[0], env, "impDif");
  if (args[2].type !== "var") throw new EvalError("impDif: the third argument must be the dependent variable");
  const y = args[2].name;
  const order = args[3] ? orderArg(args[3], env, "impDif") : 1;
  if (order < 1) throw new EvalError("impDif: the order must be at least 1");
  const e = args[0];
  const F = e.type === "rel" ? sub(e.l, e.r) : e;
  const fe = freeEnv(env, [x, y]);
  const dyx = simplify(neg(div(D(F, x, fe), D(F, y, fe))), fe, [x, y]);
  let cur = dyx;
  for (let k = 2; k <= order; k++) {
    // d/dx of an expression in x and y(x): ∂/∂x + ∂/∂y · y′
    cur = simplify(add(D(cur, x, fe), mul(D(cur, y, fe), dyx)), fe, [x, y]);
  }
  return cur;
});

function arcLength(args: Node[], env: Env): Node {
  usage(args, 4, 4, "arcLen(expression, variable, start, end)");
  const x = variableOf(args[1], args[0], env, "arcLen");
  const fe = freeEnv(env, [x]);
  const integrand = simplify(call("sqrt", add(num(1), pow(D(args[0], x, env), num(2)))), fe, [x]);
  return integralFn([integrand, V(x), args[2], args[3]], env);
}
defineCas("arclen", arcLength);

function numericExtremum(kind: "min" | "max") {
  return (args: Node[], env: Env): Node => {
    usage(args, 2, 4, `nf${kind === "min" ? "Min" : "Max"}(expression, variable[, lower, upper])`);
    const r = evaluate(call(kind === "min" ? "fmin" : "fmax", ...args), env);
    if (r.k === "expr" && r.node.type === "rel") {
      const v = numberOf(r.node.r, env);
      if (v !== null) return num(N.fl(v));
    }
    throw new EvalError("No extremum found");
  };
}
defineCas("nfmin", numericExtremum("min"));
defineCas("nfmax", numericExtremum("max"));

export { integ, limit };

// ---------------------------------------------------------------- domain

/** Points where pieces of the expression may stop being defined: zeros of denominators, root and log arguments. */
function criticalExpressions(f: Node, x: string): Node[] {
  const out: Node[] = [];
  walk(f, (m) => {
    if (!has(m, x)) return;
    if (m.type === "div") out.push(m.r);
    if (m.type === "pow" && has(m.l, x)) out.push(m.l);
    if (m.type === "call") {
      const u = m.args[0];
      if (!u || !has(u, x)) return;
      if (["sqrt", "ln", "log", "root"].includes(m.name)) out.push(u);
      if (["arcsin", "arccos", "arctanh"].includes(m.name)) out.push(sub(u, num(1)), add(u, num(1)));
      if (["arccosh"].includes(m.name)) out.push(sub(u, num(1)));
      if (["arcsec", "arccsc", "arccoth"].includes(m.name)) out.push(sub(u, num(1)), add(u, num(1)), u);
    }
  });
  return out;
}

defineCas(
  "domain",
  (args, env) => {
    usage(args, 2, 2, "domain(expression, variable)");
    const x = variableOf(args[1], args[0], env, "domain");
    let periodic = false;
    walk(args[0], (m) => {
      if (m.type === "call" && ["tan", "sec", "csc", "cot"].includes(m.name) && has(m, x)) periodic = true;
    });
    // Restrictions on a periodic function (ln(sin(x)), √(cos(x))) repeat forever.
    for (const e of criticalExpressions(args[0], x))
      walk(e, (m) => {
        if (m.type === "call" && ["sin", "cos", "tan", "sec", "csc", "cot"].includes(m.name) && has(m, x))
          periodic = true;
      });
    if (periodic) throw new EvalError("domain: restrictions that repeat periodically are not supported");
    const fe = freeEnv(env, [x]);
    // Critical points, exact where solve finds them.
    const pts: { v: number; node: Node }[] = [];
    for (const e of criticalExpressions(args[0], x)) {
      try {
        const z = evaluate(call("zeros", e, V(x)), fe);
        if (z.k !== "expr" || z.node.type !== "list") continue;
        for (const r of z.node.items) {
          const v = numberOf(r, fe);
          if (v !== null && Number.isFinite(v) && !pts.some((p) => Math.abs(p.v - v) < 1e-9)) pts.push({ v, node: r });
        }
      } catch {
        // no zeros found
      }
    }
    pts.sort((a, b) => a.v - b.v);
    const defined = (t: number) => {
      try {
        const e = { ...fe, locals: new Map([...(fe.locals ?? []), [x, q(N.fl(t))] as [string, Value]]) };
        const r = evaluate(args[0], e);
        return r.k === "q" ? Number.isFinite(N.toF(r.num)) : r.k === "list";
      } catch {
        return false;
      }
    };
    // Pieces: (-∞,p1), p1, (p1,p2), …, (pn,∞), each tested at a sample point.
    type Piece = { lo: Lim; hi: Lim; open: boolean; inside: boolean };
    const pieces: Piece[] = [];
    const ninf: Lim = { node: neg(INF), v: -Infinity },
      pinf: Lim = { node: INF, v: Infinity };
    const bounds = [ninf, ...pts.map((p) => ({ node: p.node, v: p.v })), pinf];
    for (let i = 0; i + 1 < bounds.length; i++) {
      const lo = bounds[i],
        hi = bounds[i + 1];
      const mid =
        !Number.isFinite(lo.v!) && !Number.isFinite(hi.v!)
          ? 0.5
          : !Number.isFinite(lo.v!)
            ? hi.v! - 1
            : !Number.isFinite(hi.v!)
              ? lo.v! + 1
              : (lo.v! + hi.v!) / 2;
      pieces.push({ lo, hi, open: true, inside: defined(mid) });
      if (i + 1 < bounds.length - 1) pieces.push({ lo: hi, hi, open: false, inside: defined(hi.v!) });
    }
    // Merge neighbouring defined pieces into intervals.
    type Interval = { lo: Lim; hi: Lim; loIn: boolean; hiIn: boolean };
    const intervals: Interval[] = [];
    let cur = null as Interval | null;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      if (!p.inside) {
        if (cur) intervals.push(cur);
        cur = null;
        continue;
      }
      if (!p.open) {
        // A single point: closes the current interval or starts the next one.
        if (cur) cur = { lo: cur.lo, loIn: cur.loIn, hi: p.lo, hiIn: true };
        else cur = { lo: p.lo, hi: p.lo, loIn: true, hiIn: true };
        continue;
      }
      if (cur) cur = { lo: cur.lo, loIn: cur.loIn, hi: p.hi, hiIn: false };
      else cur = { lo: p.lo, hi: p.hi, loIn: false, hiIn: false };
    }
    if (cur) intervals.push(cur);
    if (!intervals.length) return { type: "bool", value: false };
    const X = V(x);
    const parts = intervals.map((iv): Node => {
      if (iv.lo.v === iv.hi.v) return { type: "rel", op: "=", l: X, r: iv.lo.node };
      const left: Node = { type: "rel", op: iv.loIn ? "≤" : "<", l: iv.lo.node, r: X };
      const right: Node = { type: "rel", op: iv.hiIn ? "≤" : "<", l: X, r: iv.hi.node };
      return { type: "and", l: left, r: right };
    });
    return parts.reduce((a, b) => ({ type: "or", l: a, r: b }));
  },
  true,
);

// ---------------------------------------------------------------- piecewise

/** piecewise(expr1, cond1, expr2, cond2, …[, otherwise]): the first expression whose condition holds. */
registerFunction("piecewise", (args, env) => {
  if (!args.length)
    throw new EvalError("Usage: piecewise(expression1, condition1[, expression2, condition2, …][, otherwise])");
  for (let i = 0; i < args.length; i += 2) {
    if (i + 1 >= args.length) return evaluate(args[i], env);
    const c = evaluate(args[i + 1], env);
    if (c.k !== "bool") throw new EvalError("piecewise: conditions must be true or false");
    if (c.v) return evaluate(args[i], env);
  }
  throw new EvalError("piecewise: no condition holds (undef)");
});

// ---------------------------------------------------------------- numeric ODE solutions

/**
 * euler/rk23(expr, t, y, {t0, tMax}, y0, step[, extra]): a table of t and y values, as a matrix with t in the first
 * row and y in the next ([[t0,t1,…][y0,y1,…]]). Systems take lists for expr, y and y0.
 */
function odeTable(kind: "euler" | "rk23") {
  return (args: Node[], env: Env): Value => {
    const name = kind === "euler" ? "euler" : "rk23";
    if (args.length < 6 || args.length > 7)
      throw new EvalError(
        `Usage: ${name}(expression, variable, dependent variable, {start, end}, initial value, step[, ${kind === "euler" ? "euler steps" : "tolerance"}])`,
      );
    const exprs = args[0].type === "list" ? args[0].items : [args[0]];
    if (args[1].type !== "var") throw new EvalError(`${name}: the second argument must be the independent variable`);
    const t = args[1].name;
    const ys = args[2].type === "list" ? args[2].items : [args[2]];
    if (ys.some((y) => y.type !== "var") || ys.length !== exprs.length)
      throw new EvalError(`${name}: give one dependent variable per expression`);
    const yNames = ys.map((y) => (y as { name: string }).name);
    const range = evaluate(args[3], env);
    if (range.k !== "list" || range.items.length !== 2) throw new EvalError(`${name}: the range must be {start, end}`);
    const [t0, t1] = range.items.map((v) => (v.k === "q" ? N.toF(v.num) : NaN));
    const y0v = evaluate(args[4], env);
    const y0 = (y0v.k === "list" ? y0v.items : y0v.k === "mat" ? y0v.rows.flat() : [y0v]).map((v) =>
      v.k === "q" ? N.toF(v.num) : NaN,
    );
    const h = numberOf(args[5], env);
    if (!h || h <= 0 || ![t0, t1, ...y0].every(Number.isFinite) || y0.length !== yNames.length)
      throw new EvalError(`${name}: the range, initial values and step must be numbers`);
    let sub = 1;
    let tol = 0.001;
    if (args[6]) {
      const extra = numberOf(args[6], env);
      if (kind === "euler") {
        if (extra === null || !Number.isInteger(extra) || extra < 1)
          throw new EvalError("euler: the number of Euler steps must be a positive whole number");
        sub = extra;
      } else {
        if (extra === null || !Number.isFinite(extra) || extra <= 0)
          throw new EvalError("rk23: the tolerance must be a positive number");
        tol = extra;
      }
    }
    const F = (tv: number, yv: number[]): number[] => {
      const locals = new Map(env.locals ?? []);
      locals.set(t, q(N.fl(tv)));
      yNames.forEach((n, i) => locals.set(n, q(N.fl(yv[i]))));
      return exprs.map((e) => {
        const r = evaluate(e, { ...env, locals });
        if (r.k !== "q") throw new EvalError(`${name}: the expression must give numbers`);
        return N.toF(r.num);
      });
    };
    const steps = Math.round((t1 - t0) / h);
    if (steps < 0 || steps > 10000) throw new EvalError(`${name}: too many steps`);
    // Every step evaluates the expression: cap the total work so a huge step count cannot hang.
    const MAX_SUBSTEPS = 1_000_000;
    let budget = MAX_SUBSTEPS;
    const spend = (n: number) => {
      budget -= n;
      if (budget < 0) throw new EvalError(`${name}: too many steps`);
    };
    if (kind === "euler") spend(steps * sub);
    /** Classical Runge–Kutta from (ta, ya) over `span` in n equal sub-steps. */
    const rk4 = (ta: number, ya: number[], span: number, n: number): number[] => {
      spend(n);
      const dt = span / n;
      let yv = ya;
      for (let k = 0; k < n; k++) {
        const tk = ta + k * dt;
        const k1 = F(tk, yv);
        const k2 = F(
          tk + dt / 2,
          yv.map((v, i) => v + (dt / 2) * k1[i]),
        );
        const k3 = F(
          tk + dt / 2,
          yv.map((v, i) => v + (dt / 2) * k2[i]),
        );
        const k4 = F(
          tk + dt,
          yv.map((v, i) => v + dt * k3[i]),
        );
        yv = yv.map((v, i) => v + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
      }
      return yv;
    };
    const ts = [t0];
    const rows = y0.map((v) => [v]);
    let y = [...y0];
    for (let s = 0; s < steps; s++) {
      const ta = t0 + s * h;
      if (kind === "euler") {
        const dt = h / sub;
        for (let k = 0; k < sub; k++) {
          const d = F(ta + k * dt, y);
          y = y.map((v, i) => v + dt * d[i]);
        }
      } else {
        // Step doubling: halve the sub-step until two runs agree within the tolerance.
        let n = 4;
        let coarse = rk4(ta, y, h, n);
        for (;;) {
          const fine = rk4(ta, y, h, 2 * n);
          const err = Math.max(...fine.map((v, i) => Math.abs(v - coarse[i]) / Math.max(1, Math.abs(v))));
          coarse = fine;
          n *= 2;
          if (!Number.isFinite(err)) throw new EvalError("rk23: the solution is not finite");
          if (err <= tol) break;
          if (n >= 65536) throw new EvalError("rk23: unable to reach the tolerance");
        }
        y = coarse;
      }
      ts.push(t0 + (s + 1) * h);
      y.forEach((v, i) => rows[i].push(v));
    }
    // Like the Nspire: a matrix whose first row is t and the next rows are the solution values.
    return { k: "mat", rows: [ts, ...rows].map((r) => r.map((v) => q(N.fl(v)))) };
  };
}
registerFunction("euler", odeTable("euler"));
registerFunction("rk23", odeTable("rk23"));
