// TI-Nspire CAS functions: polynomial algebra, factoring, limits, series, integrals and other calculus helpers.
//
// Each function builds an expression (a Node). Registered in SYMBOLIC_FUNCTIONS, the algebra layer can use it inside
// larger expressions; registered as an evaluator function, it also works on plain numbers.

import { Node, containsVar, walk } from "./ast";
import { Env, EvalError, Value, evaluate, q, registerFunction } from "./evaluate";
import { complexNode } from "./format";
import * as N from "./num";
import { Num } from "./num";
import { exactPolyRoots, floatPolyRoots, freeVars, recognize, symbolicRoots } from "./solve";
import { Algebra, Frac, SYMBOLIC_FUNCTIONS, fracOf, isZeroFrac } from "./symbolic";

// ---------------------------------------------------------------- registration

/** Turns an expression into the value of a call: numbers when it has no unknowns, else the expression. */
function asValue(node: Node, env: Env, keepForm: boolean): Value {
  if (!keepForm && !freeVars(node, env).length) {
    try {
      const v = evaluate(node, env);
      if (v.k !== "expr") return v;
    } catch {
      // Keep the expression.
    }
  }
  return { k: "expr", node };
}

export function defineCas(name: string, fn: (args: Node[], env: Env) => Node, keepForm = false) {
  SYMBOLIC_FUNCTIONS.set(name, { fn, keepForm });
  registerFunction(name, (args, env) => asValue(fn(args, env), env, keepForm));
}

// ---------------------------------------------------------------- small helpers

export const num = (k: number | bigint | Num): Node => ({
  type: "num",
  value: typeof k === "object" ? k : N.int(k),
});
const V = (name: string): Node => ({ type: "var", name });
const add = (l: Node, r: Node): Node => ({ type: "add", l, r });
const sub = (l: Node, r: Node): Node => ({ type: "sub", l, r });
const mul = (l: Node, r: Node): Node => ({ type: "mul", l, r });
const div = (l: Node, r: Node): Node => ({ type: "div", l, r });
const pow = (l: Node, r: Node): Node => ({ type: "pow", l, r });
const neg = (arg: Node): Node => ({ type: "neg", arg });
const call = (name: string, ...args: Node[]): Node => ({ type: "call", name, args });

export function usage(args: Node[], min: number, max: number, text: string) {
  if (args.length < min || args.length > max) throw new EvalError(`Usage: ${text}`);
}

/** The variable named by an argument (x or x=value), or the expression's only unknown when it is left out. */
export function variableOf(arg: Node | undefined, expr: Node, env: Env, what: string): string {
  if (arg?.type === "var") return arg.name;
  if (arg?.type === "rel" && arg.l.type === "var") return arg.l.name;
  if (arg) throw new EvalError(`${what}: expected a variable name`);
  const fv = freeVars(expr, env);
  if (fv.length === 1) return fv[0];
  if (!fv.length) throw new EvalError(`${what}: the expression has no variable`);
  throw new EvalError(`${what}: give the variable (the expression has ${fv.join(", ")})`);
}

/** env with a variable kept symbolic even if it has a stored value. */
export function freeEnv(env: Env, names: string[]): Env {
  if (!names.some((n) => env.locals?.has(n) || env.vars.has(n))) return env;
  const vars = new Map(env.vars);
  const locals = new Map(env.locals ?? []);
  for (const n of names) {
    vars.delete(n);
    locals.delete(n);
  }
  return { ...env, vars, locals };
}

/** The expression simplified with the algebra layer, keeping `keep` symbolic. */
export function simplify(n: Node, env: Env, keep: string[] = []): Node {
  const alg = new Algebra(env, new Set(keep));
  return alg.toNode(alg.from(n));
}

export function substitute(n: Node, x: string, by: Node): Node {
  const rec = (m: Node): Node => {
    if (m.type === "var") return m.name === x ? by : m;
    switch (m.type) {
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
        return { ...m, l: rec(m.l), r: rec(m.r) } as Node;
      case "neg":
      case "fact":
      case "pct":
      case "not":
        return { ...m, arg: rec(m.arg) } as Node;
      case "call":
        return { ...m, args: m.args.map(rec) };
      case "list":
        return { ...m, items: m.items.map(rec) };
      case "matrix":
        return { ...m, rows: m.rows.map((row) => row.map(rec)) };
      default:
        return m;
    }
  };
  return rec(n);
}

/** A numeric value of a constant expression, or null. */
export function numberOf(n: Node, env: Env): number | null {
  try {
    const v = evaluate(n, env);
    if (v.k === "q") return N.toF(v.num);
  } catch {
    // not numeric
  }
  return null;
}

const nodeKey = (n: Node) => JSON.stringify(n, (_k, v) => (typeof v === "bigint" ? v.toString() : v));

// ---------------------------------------------------------------- polynomials in one variable

/** Coefficients by degree (index = power of x) over fractions in the other symbols; throws if not a polynomial. */
export function polyOf(alg: Algebra, expr: Node, x: string, what = "Polynomial"): Frac[] {
  const fr = alg.from(expr);
  const co = alg.coefficients(fr, x);
  if (!co) throw new EvalError(`${what}: not a polynomial in ${x}`);
  const den: Frac = { n: fr.d, d: fracOf(N.ONE).n };
  const out: Frac[] = [];
  for (const { e, c } of co.values()) {
    if (!e.e || e.d !== 1n || e.n < 0n || e.n > 200n) throw new EvalError(`${what}: not a polynomial in ${x}`);
    const k = Number(e.n);
    const term = alg.div(c, den);
    out[k] = out[k] ? alg.add(out[k], term) : term;
  }
  for (let i = 0; i < out.length; i++) out[i] ??= fracOf(N.ZERO);
  return trim(out);
}

function trim(p: Frac[]): Frac[] {
  const r = [...p];
  while (r.length && isZeroFrac(r[r.length - 1])) r.pop();
  return r;
}

export function polyNode(alg: Algebra, p: Frac[], x: string): Node {
  let acc = fracOf(N.ZERO);
  const xf = alg.from(V(x));
  p.forEach((c, k) => {
    if (!isZeroFrac(c)) acc = alg.add(acc, alg.mul(c, alg.powInt(xf, k)));
  });
  return alg.toNode(acc);
}

function polyDivmod(alg: Algebra, a: Frac[], b: Frac[]): [Frac[], Frac[]] {
  b = trim(b);
  if (!b.length) throw new EvalError("Division by zero polynomial");
  let r = trim(a);
  const qd = Math.max(0, r.length - b.length + 1);
  const quot: Frac[] = Array.from({ length: qd }, () => fracOf(N.ZERO));
  const lead = b[b.length - 1];
  while (r.length >= b.length) {
    const k = r.length - b.length;
    const c = alg.div(r[r.length - 1], lead);
    quot[k] = c;
    const next = [...r];
    b.forEach((bc, i) => (next[i + k] = alg.sub(next[i + k], alg.mul(c, bc))));
    next.pop();
    r = trim(next);
  }
  return [trim(quot), r];
}

/** Monic gcd of two polynomials in x. */
function polyGcd(alg: Algebra, a: Frac[], b: Frac[]): Frac[] {
  a = trim(a);
  b = trim(b);
  while (b.length) {
    const [, r] = polyDivmod(alg, a, b);
    a = b;
    b = r;
  }
  if (!a.length) return a;
  const lead = a[a.length - 1];
  return a.map((c) => alg.div(c, lead));
}

/** The exact rational value of a constant fraction, or null. */
export function constOf(fr: Frac): Num | null {
  if (fr.d.size !== 1 || !fr.d.has("")) return null;
  const d = fr.d.get("")!.c;
  if (fr.n.size === 0) return N.ZERO;
  if (fr.n.size !== 1 || !fr.n.has("")) return null;
  return N.div(fr.n.get("")!.c, d);
}

function numericCoeffs(p: Frac[]): Num[] | null {
  const out: Num[] = [];
  for (const c of p) {
    const v = constOf(c);
    if (!v) return null;
    out.push(v);
  }
  return out;
}

// ---------------------------------------------------------------- numeric roots

/** All complex roots of a polynomial (coefficients low to high) by Durand–Kerner, polished with Newton. */
export function complexRoots(c: number[]): [number, number][] {
  while (c.length > 1 && c[c.length - 1] === 0) c = c.slice(0, -1);
  const n = c.length - 1;
  if (n < 1) return [];
  const lead = c[n];
  const a = c.map((x) => x / lead);
  const evalP = (zr: number, zi: number): [number, number] => {
    let pr = 0,
      pi = 0;
    for (let k = n; k >= 0; k--) {
      [pr, pi] = [pr * zr - pi * zi + a[k], pr * zi + pi * zr];
    }
    return [pr, pi];
  };
  let R = 1;
  for (let k = 0; k < n; k++) R = Math.max(R, 1 + Math.abs(a[k]));
  const z: [number, number][] = Array.from({ length: n }, (_, k) => {
    const t = (2 * Math.PI * k) / n + 0.4;
    return [0.5 * R * Math.cos(t), 0.5 * R * Math.sin(t)];
  });
  for (let iter = 0; iter < 2000; iter++) {
    let moved = 0;
    for (let i = 0; i < n; i++) {
      const [pr, pi] = evalP(z[i][0], z[i][1]);
      let dr = 1,
        di = 0;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const xr = z[i][0] - z[j][0],
          xi = z[i][1] - z[j][1];
        [dr, di] = [dr * xr - di * xi, dr * xi + di * xr];
      }
      const den = dr * dr + di * di || 1e-300;
      const qr = (pr * dr + pi * di) / den,
        qi = (pi * dr - pr * di) / den;
      z[i] = [z[i][0] - qr, z[i][1] - qi];
      moved = Math.max(moved, Math.hypot(qr, qi) / Math.max(1, Math.hypot(z[i][0], z[i][1])));
    }
    if (moved < 1e-15) break;
  }
  return z.map(([re, im]) => {
    const scale = Math.max(1, Math.hypot(re, im));
    return [Math.abs(re) < 1e-12 * scale ? 0 : re, Math.abs(im) < 1e-9 * scale ? 0 : im];
  });
}

/** An exact form of a float when one is recognizable, else the float. */
function exactish(v: number): Node {
  return recognize(v) ?? num(N.fl(v));
}

/** Complex roots as nodes: exact real roots first (sorted), then conjugate pairs a-b·i, a+b·i. */
function rootNodes(coeffs: Num[], complex: boolean): Node[] {
  const exact = coeffs.every((c) => c.e);
  const real = exact
    ? exactPolyRoots(coeffs)
    : floatPolyRoots(coeffs.map(N.toF)).map((v) => ({ v, node: num(N.fl(v)) }));
  real.sort((a, b) => a.v - b.v);
  const out = real.map((r) => r.node);
  if (!complex) return out;
  const pairs = complexRoots(coeffs.map(N.toF))
    .filter(([, im]) => im > 0)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const [re, im] of pairs) {
    const r = exact ? exactish(re) : num(N.fl(re));
    const m = exact ? exactish(im) : num(N.fl(im));
    out.push(complexNode(r, neg(m)), complexNode(r, m));
  }
  return out.map((n) => (n.type === "neg" && n.arg.type === "num" ? num(N.neg(n.arg.value)) : n));
}

// ---------------------------------------------------------------- polynomial functions

/** polyCoeffs(poly[, x]) → coefficients, highest power first. */
defineCas("polycoeffs", (args, env) => {
  usage(args, 1, 2, "polyCoeffs(polynomial[, variable])");
  const x = variableOf(args[1], args[0], env, "polyCoeffs");
  const alg = new Algebra(freeEnv(env, [x]), new Set([x]));
  const p = polyOf(alg, args[0], x, "polyCoeffs");
  if (!p.length) return { type: "list", items: [num(0)] };
  return { type: "list", items: [...p].reverse().map((c) => alg.toNode(c)) };
});

defineCas("polydegree", (args, env) => {
  usage(args, 1, 2, "polyDegree(polynomial[, variable])");
  const fv = freeVars(args[0], env);
  if (!args[1] && !fv.length) {
    const v = numberOf(args[0], env);
    if (v === 0) throw new EvalError("polyDegree(0) is undefined");
    return num(0);
  }
  const x = variableOf(args[1], args[0], env, "polyDegree");
  const alg = new Algebra(freeEnv(env, [x]), new Set([x]));
  const p = polyOf(alg, args[0], x, "polyDegree");
  if (!p.length) throw new EvalError("polyDegree(0) is undefined");
  return num(p.length - 1);
});

/** polyEval({a_n,…,a_0}, x) */
defineCas("polyeval", (args, env) => {
  usage(args, 2, 2, "polyEval(list of coefficients, value)");
  let items: Node[];
  if (args[0].type === "list") items = args[0].items;
  else {
    const v = evaluate(args[0], env);
    if (v.k !== "list") throw new EvalError("polyEval: the first argument must be a list of coefficients");
    items = v.items.map((x) => (x.k === "q" ? num(x.num) : x.k === "expr" ? x.node : num(0)));
  }
  let acc: Node = num(0);
  for (const c of items) acc = add(mul(acc, args[1]), c);
  return simplify(acc, env);
});

function twoPolys(args: Node[], env: Env, what: string) {
  usage(args, 2, 3, `${what}(polynomial1, polynomial2[, variable])`);
  const x = variableOf(args[2], add(args[0], args[1]), env, what);
  const alg = new Algebra(freeEnv(env, [x]), new Set([x]));
  return { x, alg, a: polyOf(alg, args[0], x, what), b: polyOf(alg, args[1], x, what) };
}

defineCas("polyquotient", (args, env) => {
  const { x, alg, a, b } = twoPolys(args, env, "polyQuotient");
  return polyNode(alg, polyDivmod(alg, a, b)[0], x);
});

defineCas("polyremainder", (args, env) => {
  const { x, alg, a, b } = twoPolys(args, env, "polyRemainder");
  return polyNode(alg, polyDivmod(alg, a, b)[1], x);
});

defineCas("polygcd", (args, env) => {
  usage(args, 2, 2, "polyGcd(polynomial1, polynomial2)");
  const fv = freeVars(add(args[0], args[1]), env);
  if (!fv.length) {
    // Numbers: the integer gcd.
    const a = evaluate(args[0], env),
      b = evaluate(args[1], env);
    if (a.k !== "q" || b.k !== "q" || !a.num.e || !b.num.e)
      throw new EvalError("polyGcd: expected polynomials or rational numbers");
    return num(N.rat(N.bgcd(a.num.n * b.num.d, b.num.n * a.num.d), a.num.d * b.num.d));
  }
  const x = fv[0];
  const alg = new Algebra(freeEnv(env, [x]), new Set(fv));
  const g = polyGcd(alg, polyOf(alg, args[0], x, "polyGcd"), polyOf(alg, args[1], x, "polyGcd"));
  // Clear denominators of the monic gcd: x-1/2 → 2*x-1.
  return primitive(alg, polyNode(alg, g, x), fv);
});

/** An expression scaled to integer coefficients with no common factor and a positive leading term. */
function primitive(alg: Algebra, n: Node, keep: string[]): Node {
  const fr = alg.from(n);
  if (fr.d.size !== 1 || !fr.d.has("")) return n;
  let L = 1n,
    G = 0n;
  fr.n.forEach((m) => {
    if (m.c.e) L = (L / N.bgcd(L, m.c.d)) * m.c.d;
  });
  fr.n.forEach((m) => {
    if (m.c.e) G = N.bgcd(G, (m.c.n * L) / m.c.d);
  });
  if (G === 0n) return n;
  const scaled = alg.mul(fr, fracOf(N.rat(L, G)));
  const out = alg.toNode(scaled);
  void keep;
  return out.type === "neg" ? out.arg : out;
}

function realRootsList(args: Node[], env: Env, complex: boolean, what: string): Node {
  usage(args, 1, 2, `${what}(polynomial, variable) or ${what}(list of coefficients)`);
  let coeffs: Num[] | null;
  if (args.length === 1 && args[0].type !== "var" && !freeVars(args[0], env).length) {
    const v = evaluate(args[0], env);
    if (v.k !== "list") throw new EvalError(`${what}: give a polynomial and its variable, or a list of coefficients`);
    coeffs = v.items
      .map((x) => {
        if (x.k !== "q") throw new EvalError(`${what}: coefficients must be numbers`);
        return x.num;
      })
      .reverse();
  } else {
    const x = variableOf(args[1], args[0], env, what);
    const alg = new Algebra(freeEnv(env, [x]), new Set([x]));
    coeffs = numericCoeffs(polyOf(alg, args[0], x, what));
    if (!coeffs) {
      // Symbolic coefficients: the zeros found by solve.
      const z = evaluate(call("zeros", args[0], V(x)), env);
      if (z.k === "expr") return z.node;
      throw new EvalError(`${what}: coefficients must be numbers`);
    }
  }
  while (coeffs.length && N.isZero(coeffs[coeffs.length - 1])) coeffs.pop();
  if (coeffs.length < 2) return { type: "list", items: [] };
  return { type: "list", items: rootNodes(coeffs, complex) };
}

defineCas("polyroots", (args, env) => realRootsList(args, env, false, "polyRoots"), true);
defineCas("cpolyroots", (args, env) => realRootsList(args, { ...env, complex: true }, true, "cPolyRoots"), true);

// ---------------------------------------------------------------- fractions

/** Numerator and denominator with integer coefficients and no common numeric factor. */
function numDen(alg: Algebra, fr: Frac): [Node, Node] {
  let L = 1n;
  for (const p of [fr.n, fr.d]) p.forEach((m) => m.c.e && (L = (L / N.bgcd(L, m.c.d)) * m.c.d));
  const scale = fracOf(N.rat(L));
  const n = alg.mul({ n: fr.n, d: fracOf(N.ONE).n }, scale),
    d = alg.mul({ n: fr.d, d: fracOf(N.ONE).n }, scale);
  let G = 0n;
  for (const p of [n.n, d.n]) p.forEach((m) => m.c.e && (G = N.bgcd(G, m.c.n)));
  const k = fracOf(G > 1n ? N.rat(1n, G) : N.ONE);
  const nn = alg.toNode(alg.mul(n, k)),
    dd = alg.toNode(alg.mul(d, k));
  // Keep the denominator positive.
  if (dd.type === "num" && N.sign(dd.value) < 0) return [simplifyNeg(nn), num(N.neg(dd.value))];
  return [nn, dd];
}
const simplifyNeg = (n: Node): Node => (n.type === "neg" ? n.arg : n.type === "num" ? num(N.neg(n.value)) : neg(n));

defineCas("getnum", (args, env) => {
  usage(args, 1, 1, "getNum(fraction)");
  const alg = new Algebra(env);
  return numDen(alg, alg.from(args[0]))[0];
});
defineCas("getdenom", (args, env) => {
  usage(args, 1, 1, "getDenom(fraction)");
  const alg = new Algebra(env);
  return numDen(alg, alg.from(args[0]))[1];
});

/** comDenom: one fraction over a common denominator. */
defineCas(
  "comdenom",
  (args, env) => {
    usage(args, 1, 2, "comDenom(expression[, variable])");
    const alg = new Algebra(env);
    const [n, d] = numDen(alg, alg.from(args[0]));
    return d.type === "num" && N.cmp(d.value, N.ONE) === 0 ? n : div(n, d);
  },
  true,
);

/** propFrac(7/3) = 2+1/3; propFrac((x^2+1)/x, x) = x+1/x. */
defineCas(
  "propfrac",
  (args, env) => {
    usage(args, 1, 2, "propFrac(expression[, variable])");
    const fv = freeVars(args[0], env);
    if (!fv.length && !args[1]) {
      const v = evaluate(args[0], env);
      if (v.k !== "q" || !v.num.e) return simplify(args[0], env);
      const { n, d } = v.num;
      if (d === 1n) return num(n);
      const whole = n / d,
        rest = n - whole * d;
      if (whole === 0n) return num(v.num);
      const frac = div(num(rest < 0n ? -rest : rest), num(d));
      return rest < 0n ? sub(num(whole), frac) : add(num(whole), frac);
    }
    const x = variableOf(args[1], args[0], env, "propFrac");
    const alg = new Algebra(freeEnv(env, [x]), new Set([x]));
    const fr = alg.from(args[0]);
    const one = fracOf(N.ONE).n;
    const top = polyOf(alg, alg.toNode({ n: fr.n, d: one }), x, "propFrac");
    const bottom = polyOf(alg, alg.toNode({ n: fr.d, d: one }), x, "propFrac");
    if (bottom.length <= 1) return alg.toNode(fr);
    const [quot, rem] = polyDivmod(alg, top, bottom);
    const remNode = alg.toNode(alg.div(alg.from(polyNode(alg, rem, x)), alg.from(polyNode(alg, bottom, x))));
    if (!quot.length) return remNode;
    if (!rem.length) return polyNode(alg, quot, x);
    const qn = polyNode(alg, quot, x);
    return remNode.type === "neg" ? sub(qn, remNode.arg) : add(qn, remNode);
  },
  true,
);

// ---------------------------------------------------------------- factoring

function factorInteger(n: bigint): Node {
  const neg0 = n < 0n;
  if (neg0) n = -n;
  if (n < 2n) return num(neg0 ? -n : n);
  const parts: Node[] = [];
  for (let p = 2n; p * p <= n; p += p === 2n ? 1n : 2n) {
    if (p > 10000000n) throw new EvalError("factor: number too large");
    let k = 0;
    while (n % p === 0n) {
      n /= p;
      k++;
    }
    if (k) parts.push(k === 1 ? num(p) : pow(num(p), num(k)));
  }
  if (n > 1n) parts.push(num(n));
  const node = parts.reduce((a, b) => mul(a, b));
  return neg0 ? neg(node) : node;
}

interface Factor {
  node: Node;
  mult: number;
  /** For sorting linear factors by their root. */
  root?: number;
}

/** Integer polynomial helpers on bigint coefficient arrays (low → high). */
export type IPoly = bigint[];
function iTrim(p: IPoly): IPoly {
  const r = [...p];
  while (r.length > 1 && r[r.length - 1] === 0n) r.pop();
  return r;
}
export function iDivExact(a: IPoly, b: IPoly): IPoly | null {
  a = iTrim(a);
  b = iTrim(b);
  if (b.length > a.length) return null;
  const r = [...a];
  const out: bigint[] = new Array(a.length - b.length + 1).fill(0n);
  const lead = b[b.length - 1];
  for (let k = a.length - b.length; k >= 0; k--) {
    const top = r[k + b.length - 1];
    if (top % lead !== 0n) return null;
    const c = top / lead;
    out[k] = c;
    for (let i = 0; i < b.length; i++) r[i + k] -= c * b[i];
  }
  return r.every((x) => x === 0n) ? iTrim(out) : null;
}

/** p / gcd(p, p′) as a primitive integer polynomial: the same roots, each once. */
function squareFree(p: IPoly): IPoly {
  const toR = (a: IPoly): Num[] => a.map((c) => N.rat(c));
  const trimR = (a: Num[]) => {
    const r = [...a];
    while (r.length && N.isZero(r[r.length - 1])) r.pop();
    return r;
  };
  const divmod = (a: Num[], b: Num[]): [Num[], Num[]] => {
    let r = trimR(a);
    const qt: Num[] = new Array(Math.max(0, r.length - b.length + 1)).fill(N.ZERO);
    while (r.length >= b.length && r.length) {
      const k = r.length - b.length;
      const c = N.div(r[r.length - 1], b[b.length - 1]);
      qt[k] = c;
      const next = [...r];
      b.forEach((bc, i) => (next[i + k] = N.sub(next[i + k], N.mul(c, bc))));
      next.pop();
      r = trimR(next);
    }
    return [qt, r];
  };
  let a = toR(p),
    b = trimR(toR(p.slice(1).map((c, i) => c * BigInt(i + 1))));
  if (!b.length) return p;
  const orig = a;
  while (b.length) {
    const r = divmod(a, b)[1];
    a = b;
    b = r;
  }
  const g = a;
  if (g.length <= 1) return p;
  const sq = divmod(orig, g)[0];
  let L = 1n;
  for (const c of sq) if (c.e) L = (L / N.bgcd(L, c.d)) * c.d;
  const ints = sq.map((c) => (c.e ? (c.n * L) / c.d : 0n));
  const G = ints.reduce((x, y) => N.bgcd(x, y), 0n) || 1n;
  return iTrim(ints.map((c) => c / G));
}

/**
 * Factors a polynomial with integer coefficients (low → high) over the rationals into linear and quadratic factors,
 * as coefficient arrays. A leftover of degree 3 or more that has no rational linear or quadratic factor is returned
 * as one factor.
 */
export function factorIntPolyRaw(p: IPoly): { content: bigint; factors: { poly: IPoly; mult: number }[] } {
  p = iTrim(p);
  let content = p.reduce((g, c) => N.bgcd(g, c), 0n) || 1n;
  if (p[p.length - 1] < 0n) content = -content;
  p = p.map((c) => c / content);
  const factors: { poly: IPoly; mult: number }[] = [];
  const push = (poly: IPoly) => {
    const key = poly.join(",");
    const f = factors.find((g) => g.poly.join(",") === key);
    if (f) f.mult++;
    else factors.push({ poly, mult: 1 });
  };
  while (p.length > 1 && p[0] === 0n) {
    p = p.slice(1);
    push([0n, 1n]);
  }
  if (p.length > 2) {
    for (const [re, im] of complexRoots(squareFree(p).map(Number))) {
      if (im !== 0) continue;
      const r = N.toRat(re, 100000, 1e-7);
      if (!r || !r.e) continue;
      for (let qt = iDivExact(p, [-r.n, r.d]); qt && p.length > 1; qt = iDivExact(p, [-r.n, r.d])) {
        push([-r.n, r.d]);
        p = qt;
      }
    }
  }
  for (let guard = 0; guard < 50 && p.length > 3; guard++) {
    const roots = complexRoots(squareFree(p).map(Number));
    let found = false;
    outer: for (let i = 0; i < roots.length; i++) {
      for (let j = i + 1; j < roots.length; j++) {
        const [ar, ai] = roots[i],
          [br, bi] = roots[j];
        if (Math.abs(ai + bi) > 1e-8 || Math.abs(ar * bi + ai * br) > 1e-8) continue;
        const s = N.toRat(ar + br, 10000, 1e-8),
          m = N.toRat(ar * br - ai * bi, 10000, 1e-8);
        if (!s || !m || !s.e || !m.e) continue;
        const L = (s.d / N.bgcd(s.d, m.d)) * m.d;
        const quad: IPoly = [(m.n * L) / m.d, (-s.n * L) / s.d, L];
        let qt = iDivExact(p, quad);
        if (!qt) continue;
        for (; qt; qt = iDivExact(p, quad)) {
          push(quad);
          p = qt;
        }
        found = true;
        break outer;
      }
    }
    if (!found) break;
  }
  if (p.length > 1) push(p);
  return { content, factors };
}

/** Factors a polynomial with integer coefficients over the rationals (and over the reals/complex if asked). */
function factorIntPoly(
  p: IPoly,
  x: string,
  mode: "rational" | "real" | "complex",
): { content: bigint; factors: Factor[] } {
  p = iTrim(p);
  let content = p.reduce((g, c) => N.bgcd(g, c), 0n);
  if (p[p.length - 1] < 0n) content = -content;
  p = p.map((c) => c / content);
  const factors: Factor[] = [];
  const X = V(x);
  const addFactor = (node: Node, root?: number) => {
    const key = nodeKey(node);
    const f = factors.find((g) => nodeKey(g.node) === key);
    if (f) f.mult++;
    else factors.push({ node, mult: 1, root });
  };
  // x^k
  while (p.length > 1 && p[0] === 0n) {
    p = p.slice(1);
    addFactor(X, -Infinity);
  }
  // Rational roots a/b give factors (b·x - a), as often as they divide. Candidates come from the square-free part,
  // whose roots are simple and so found accurately.
  const linNode = (n: bigint, d: bigint): Node => {
    const xs = d === 1n ? X : mul(num(d), X);
    return n === 0n ? xs : n < 0n ? add(xs, num(-n)) : sub(xs, num(n));
  };
  if (p.length > 2) {
    for (const [re, im] of complexRoots(squareFree(p).map(Number))) {
      if (im !== 0) continue;
      const r = N.toRat(re, 100000, 1e-7);
      if (!r || !r.e) continue;
      for (let qt = iDivExact(p, [-r.n, r.d]); qt && p.length > 1; qt = iDivExact(p, [-r.n, r.d])) {
        addFactor(linNode(r.n, r.d), re);
        p = qt;
      }
    }
  }
  if (p.length === 2) {
    const [a0, a1] = p;
    addFactor(linNode(-a0, a1), -Number(a0) / Number(a1));
    p = [1n];
  }
  // Rational quadratic factors from pairs of roots (x²-2 from ±√2, x²+x+1 from a conjugate pair).
  const remaining: IPoly[] = [];
  for (let guard = 0; guard < 50 && p.length > 4; guard++) {
    const roots = complexRoots(squareFree(p).map(Number));
    let found = false;
    outer: for (let i = 0; i < roots.length; i++) {
      for (let j = i + 1; j < roots.length; j++) {
        const [ar, ai] = roots[i],
          [br, bi] = roots[j];
        const sr = ar + br,
          si = ai + bi;
        const pr = ar * br - ai * bi,
          pi = ar * bi + ai * br;
        if (Math.abs(si) > 1e-8 || Math.abs(pi) > 1e-8) continue;
        const s = N.toRat(sr, 10000, 1e-8),
          m = N.toRat(pr, 10000, 1e-8);
        if (!s || !m || !s.e || !m.e) continue;
        const L = (s.d / N.bgcd(s.d, m.d)) * m.d;
        const quad: IPoly = [(m.n * L) / m.d, (-s.n * L) / s.d, L];
        let qt = iDivExact(p, quad);
        if (qt) {
          for (; qt; qt = iDivExact(p, quad)) {
            p = qt;
            remaining.push(quad);
          }
          found = true;
          break outer;
        }
      }
    }
    if (!found) break;
  }
  if (p.length > 1) remaining.push(p);
  for (const r of remaining.splice(0)) {
    const node = intPolyNode(r, x);
    if (mode === "rational" || r.length !== 3) {
      addFactor(node);
      continue;
    }
    // A quadratic over the reals (or complex): split with the quadratic formula.
    const [c0, c1, c2] = r;
    const disc = c1 * c1 - 4n * c2 * c0;
    if (disc < 0n && mode === "real") {
      addFactor(node);
      continue;
    }
    const rts = rootNodes([N.rat(c0), N.rat(c1), N.rat(c2)], mode === "complex");
    if (rts.length < 2) {
      addFactor(node);
      continue;
    }
    if (c2 !== 1n) content *= c2;
    for (const rt of rts) addFactor(linearFactor(X, rt), numberOfNode(rt));
  }
  return { content, factors };
}

function numberOfNode(n: Node): number | undefined {
  try {
    const v = evaluate(n, { settings: { mode: "auto", angle: "rad", digits: 6 }, vars: new Map(), funcs: new Map() });
    return v.k === "q" ? N.toF(v.num) : v.k === "c" ? N.toF(v.re) + N.toF(v.im) * 1e-6 : undefined;
  } catch {
    return undefined;
  }
}

/** x - r, written x+a when r is negative. */
function linearFactor(X: Node, r: Node): Node {
  if (r.type === "num" && N.isZero(r.value)) return X;
  if (r.type === "num" && N.sign(r.value) < 0) return add(X, num(N.neg(r.value)));
  if (r.type === "neg") return add(X, r.arg);
  if (r.type === "sub" && r.l.type === "num" && N.isZero(r.l.value)) return add(X, r.r);
  // x-(a±b·i) = x-a∓b·i
  if (r.type === "sub") return add(minus(X, r.l), r.r);
  if (r.type === "add") return sub(minus(X, r.l), r.r);
  return sub(X, r);
}

/** X - a, written X+|a| for a negative a. */
function minus(X: Node, a: Node): Node {
  if (a.type === "neg") return add(X, a.arg);
  if (a.type === "num" && N.sign(a.value) < 0) return add(X, num(N.neg(a.value)));
  if (a.type === "div" && a.l.type === "num" && N.sign(a.l.value) < 0) return add(X, div(num(N.neg(a.l.value)), a.r));
  if (a.type === "div" && a.l.type === "neg") return add(X, div(a.l.arg, a.r));
  return sub(X, a);
}

function intPolyNode(p: IPoly, x: string): Node {
  let out: Node | null = null;
  for (let k = p.length - 1; k >= 0; k--) {
    const c = p[k];
    if (c === 0n) continue;
    const mag = c < 0n ? -c : c;
    const xs: Node | null = k === 0 ? null : k === 1 ? V(x) : pow(V(x), num(k));
    const term: Node = !xs ? num(mag) : mag === 1n ? xs : mul(num(mag), xs);
    if (!out) out = c < 0n ? neg(term) : term;
    else out = c < 0n ? sub(out, term) : add(out, term);
  }
  return out ?? num(0);
}

function assemble(content: Num, factors: Factor[]): Node {
  // Like the Nspire: monomials first, then linear factors by decreasing root ((x-1)·(x+1)), then the rest.
  const rank = (f: Factor) => (f.root === -Infinity ? -Infinity : f.root === undefined ? Infinity : -f.root);
  const sorted = [...factors].sort((a, b) => rank(a) - rank(b));
  const parts = sorted.map((f) => (f.mult === 1 ? f.node : pow(f.node, num(f.mult))));
  const negative = N.sign(content) < 0;
  const mag = negative ? N.neg(content) : content;
  let node: Node | null = parts.length ? parts.reduce((a, b) => mul(a, b)) : null;
  if (!node) return num(content);
  if (N.cmp(mag, N.ONE) !== 0) {
    // One flat product: 3*x*(2*x-3), not 3*(x*(2*x-3)).
    const withCoef = (k: Node) => [k, ...parts].reduce((a, b) => mul(a, b));
    if (mag.e && mag.d !== 1n) node = div(mag.n === 1n ? node : withCoef(num(N.rat(mag.n))), num(N.rat(mag.d)));
    else node = withCoef(num(mag));
  }
  return negative ? neg(node) : node;
}

/** Factors a polynomial (as a fraction with constant denominator) in the given variables. */
function factorPoly(
  alg: Algebra,
  env: Env,
  fr: Frac,
  vars: string[],
  mode: "rational" | "real" | "complex",
  main?: string,
): Node {
  const P = alg.toNode(fr);
  if (!vars.length) {
    const v = constOf(fr);
    if (v && v.e) return v.d === 1n ? factorInteger(v.n) : div(factorInteger(v.n), factorInteger(v.d));
    return P;
  }
  const order = main ? [main, ...vars.filter((v) => v !== main)] : vars;
  // Univariate with rational coefficients: the integer-polynomial factorizer.
  if (vars.length === 1) {
    const x = vars[0];
    const coeffs = numericCoeffs(polyOf(alg, P, x, "factor"));
    if (coeffs && coeffs.every((c) => c.e)) {
      let L = 1n;
      for (const c of coeffs) if (c.e) L = (L / N.bgcd(L, c.d)) * c.d;
      const ip = coeffs.map((c) => (c.e ? (c.n * L) / c.d : 0n));
      const { content, factors } = factorIntPoly(ip, x, mode);
      return assemble(N.rat(content, L), factors);
    }
  }
  // Several variables: pull out the numeric and monomial content, then linear factors found by solving for each
  // variable in turn (x²-y² = (x-y)·(x+y)).
  const one = fracOf(N.ONE).n;
  let rest: Frac = fr;
  const factors: Factor[] = [];
  let content: Num = N.ONE;
  {
    let L = 1n,
      G = 0n;
    rest.n.forEach((m) => m.c.e && (L = (L / N.bgcd(L, m.c.d)) * m.c.d));
    rest.n.forEach((m) => m.c.e && (G = N.bgcd(G, (m.c.n * L) / m.c.d)));
    if (G > 0n) {
      content = N.rat(G, L);
      rest = alg.div(rest, fracOf(content));
    }
  }
  // Monomial content: the lowest power of each variable present in every term.
  for (const v of vars) {
    let min = Infinity;
    rest.n.forEach((m) => (min = Math.min(min, N.toF(m.f.get(v) ?? N.ZERO))));
    if (min >= 1 && Number.isInteger(min)) {
      for (let i = 0; i < min; i++) factors.push({ node: V(v), mult: 1, root: -Infinity });
      rest = alg.div(rest, alg.powInt(alg.from(V(v)), min));
    }
  }
  for (let guard = 0; guard < 20; guard++) {
    let found = false;
    for (const x of order) {
      const co = alg.coefficients(rest, x);
      if (!co || [...co.values()].every((t) => N.isZero(t.e))) continue;
      let roots: Node[] | true;
      try {
        roots = symbolicRoots(
          new Algebra(env, new Set(vars)),
          { type: "rel", op: "=", l: alg.toNode(rest), r: num(0) },
          x,
        );
      } catch {
        continue;
      }
      if (roots === true) continue;
      for (const r of roots) {
        let polynomialRoot = true;
        walk(r, (m) => {
          if (
            m.type === "call" ||
            m.type === "div" ||
            (m.type === "pow" && !(m.r.type === "num" && N.isInt(m.r.value)))
          )
            polynomialRoot = false;
        });
        if (!polynomialRoot) continue;
        const cand = alg.from(sub(V(x), r));
        const qt = alg.div(rest, cand);
        if (qt.d.size === 1 && qt.d.has("")) {
          const node = primitive(alg, alg.toNode(cand), vars);
          const scaleBack = alg.div(cand, alg.from(node));
          rest = alg.mul(qt, scaleBack);
          const key = nodeKey(node);
          const f = factors.find((g) => nodeKey(g.node) === key);
          if (f) f.mult++;
          else factors.push({ node, mult: 1 });
          found = true;
          break;
        }
      }
      if (found) break;
    }
    if (!found) break;
  }
  const leftover = constOf(rest);
  if (leftover) content = N.mul(content, leftover);
  else factors.push({ node: alg.toNode({ n: rest.n, d: one }), mult: 1 });
  return assemble(content, factors);
}

function factorFn(mode: "rational" | "complex") {
  return (args: Node[], env: Env): Node => {
    const what = mode === "complex" ? "cFactor" : "factor";
    usage(args, 1, 2, `${what}(expression[, variable])`);
    const fv = freeVars(args[0], env);
    if (args[1] && args[1].type !== "var") throw new EvalError(`${what}: the second argument must be a variable`);
    const main = args[1]?.type === "var" ? args[1].name : undefined;
    if (!fv.length && !main) {
      const v = evaluate(args[0], env);
      if (v.k === "q" && v.num.e)
        return v.num.d === 1n ? factorInteger(v.num.n) : div(factorInteger(v.num.n), factorInteger(v.num.d));
      if (v.k === "q") return num(v.num);
    }
    const algEnv = main ? freeEnv(env, [main]) : env;
    const alg = new Algebra(algEnv, new Set(main ? [main] : []));
    let fr = alg.from(args[0]);
    const one = fracOf(N.ONE).n;
    const vars = main ? [...new Set([main, ...fv])] : fv;
    // Cancel a common polynomial factor of numerator and denominator first: (x²-1)/(x+1)² = (x-1)/(x+1).
    if (vars.length === 1 && !(fr.d.size === 1 && fr.d.has(""))) {
      try {
        const x = vars[0];
        const top = polyOf(alg, alg.toNode({ n: fr.n, d: one }), x),
          bottom = polyOf(alg, alg.toNode({ n: fr.d, d: one }), x);
        const g = polyGcd(alg, top, bottom);
        if (g.length > 1) {
          const nq = polyDivmod(alg, top, g)[0],
            dq = polyDivmod(alg, bottom, g)[0];
          fr = alg.div(alg.from(polyNode(alg, nq, x)), alg.from(polyNode(alg, dq, x)));
        }
      } catch {
        // Not polynomials in x: factor as it is.
      }
    }
    // With a variable, factor over the reals (irrational roots); cFactor also splits off complex roots.
    const fm = mode === "complex" ? "complex" : main && vars.length === 1 ? "real" : "rational";
    const top = factorPoly(alg, algEnv, { n: fr.n, d: one }, vars, fm, main);
    if (fr.d.size === 1 && fr.d.has("")) {
      const k = fr.d.get("")!.c;
      return N.cmp(k, N.ONE) === 0 ? top : div(top, num(k));
    }
    const bottom = factorPoly(alg, algEnv, { n: fr.d, d: one }, vars, fm, main);
    return div(top, bottom);
  };
}
defineCas("factor", factorFn("rational"), true);
defineCas("cfactor", (args, env) => factorFn("complex")(args, { ...env, complex: true }), true);

// ---------------------------------------------------------------- completeSquare, approxRational, randPoly

defineCas(
  "completesquare",
  (args, env) => {
    usage(args, 2, 2, "completeSquare(expression or equation, variable)");
    const x = variableOf(args[1], args[0], env, "completeSquare");
    const one = (e: Node): Node => {
      const alg = new Algebra(freeEnv(env, [x]), new Set([x]));
      const p = polyOf(alg, e, x, "completeSquare");
      if (p.length !== 3) return alg.toNode(alg.from(e));
      const [c, b, a] = p;
      // a(x + b/(2a))² + c - b²/(4a)
      const h = alg.toNode(alg.div(b, alg.mul(fracOf(N.int(2)), a)));
      const k = alg.sub(c, alg.div(alg.mul(b, b), alg.mul(fracOf(N.int(4)), a)));
      const sq = pow(isZeroNode(h) ? V(x) : h.type === "neg" ? sub(V(x), h.arg) : add(V(x), h), num(2));
      const aNode = alg.toNode(a);
      const lead =
        aNode.type === "num" && N.cmp(aNode.value, N.ONE) === 0
          ? sq
          : aNode.type === "num" && N.cmp(aNode.value, N.int(-1)) === 0
            ? neg(sq)
            : mul(aNode, sq);
      if (isZeroFrac(k)) return lead;
      const kn = alg.toNode(k);
      return kn.type === "neg"
        ? sub(lead, kn.arg)
        : kn.type === "num" && N.sign(kn.value) < 0
          ? sub(lead, num(N.neg(kn.value)))
          : add(lead, kn);
    };
    const e = args[0];
    if (e.type === "rel") return { ...e, l: one(e.l), r: one(e.r) };
    return one(e);
  },
  true,
);
const isZeroNode = (n: Node) => n.type === "num" && N.isZero(n.value);

/** Simplest fraction within an absolute tolerance (continued fractions). */
function bestRational(x: number, tol: number): Num {
  if (!Number.isFinite(x)) return N.fl(x);
  let h0 = 0n,
    h1 = 1n,
    k0 = 1n,
    k1 = 0n;
  let v = x;
  for (let i = 0; i < 64; i++) {
    const a = BigInt(Math.floor(v));
    [h0, h1] = [h1, a * h1 + h0];
    [k0, k1] = [k1, a * k1 + k0];
    if (Math.abs(Number(h1) / Number(k1) - x) <= tol) break;
    const frac = v - Math.floor(v);
    if (frac < 1e-18) break;
    v = 1 / frac;
  }
  return N.rat(h1, k1);
}

defineCas(
  "approxrational",
  (args, env) => {
    usage(args, 1, 2, "approxRational(expression[, tolerance])");
    const tol = args[1] ? (numberOf(args[1], env) ?? 5e-14) : 5e-14;
    const rec = (n: Node): Node => {
      if (n.type === "num") return n.value.e ? n : num(bestRational(n.value.v, tol));
      if (n.type === "list") return { ...n, items: n.items.map(rec) };
      const v = freeVars(n, env).length ? null : numberOf(n, env);
      if (v !== null) return num(bestRational(v, tol));
      return n;
    };
    const v = freeVars(args[0], env).length ? null : evaluate(args[0], env);
    if (v?.k === "q") return num(v.num.e ? v.num : bestRational(v.num.v, tol));
    if (v?.k === "list") return rec({ type: "list", items: v.items.map((x) => (x.k === "q" ? num(x.num) : num(0))) });
    return rec(args[0]);
  },
  true,
);

defineCas("randpoly", (args, env) => {
  usage(args, 2, 2, "randPoly(variable, order)");
  if (args[0].type !== "var") throw new EvalError("randPoly: the first argument must be a variable");
  const order = numberOf(args[1], env);
  if (order === null || !Number.isInteger(order) || order < 0 || order > 99)
    throw new EvalError("randPoly: the order must be a whole number from 0 to 99");
  const r = () => Math.floor(Math.random() * 19) - 9;
  let acc: Node = num(0);
  for (let k = order; k >= 0; k--) {
    let c = r();
    while (k === order && c === 0) c = r();
    acc = add(acc, mul(num(c), pow(args[0], num(k))));
  }
  return simplify(acc, freeEnv(env, [args[0].name]), [args[0].name]);
});

// ---------------------------------------------------------------- trigonometric rewriting

const TRIG = new Set(["sin", "cos"]);
const isTrig = (n: Node): n is Extract<Node, { type: "call" }> =>
  n.type === "call" && TRIG.has(n.name) && n.args.length === 1;

/** sin(-u) = -sin(u), cos(-u) = cos(u), for arguments with a leading minus. */
function normalizeTrigSigns(n: Node, env: Env): Node {
  const rec = (m: Node): Node => {
    if (m.type === "call") {
      const args = m.args.map(rec);
      if (TRIG.has(m.name) && args.length === 1) {
        const a = args[0];
        const negArg =
          a.type === "neg" ||
          (a.type === "mul" && a.l.type === "num" && N.sign(a.l.value) < 0) ||
          (a.type === "num" && N.sign(a.value) < 0);
        if (negArg) {
          const pos = simplify(neg(a), env);
          return m.name === "sin" ? neg(call("sin", pos)) : call("cos", pos);
        }
      }
      return { ...m, args };
    }
    return mapNode(m, rec);
  };
  return rec(n);
}

function mapNode(n: Node, f: (x: Node) => Node): Node {
  switch (n.type) {
    case "add":
    case "sub":
    case "mul":
    case "div":
    case "pow":
    case "rel":
    case "and":
    case "or":
      return { ...n, l: f(n.l), r: f(n.r) } as Node;
    case "neg":
      return { ...n, arg: f(n.arg) };
    case "list":
      return { ...n, items: n.items.map(f) };
    case "matrix":
      return { ...n, rows: n.rows.map((row) => row.map(f)) };
    case "call":
      return { ...n, args: n.args.map(f) };
    default:
      return n;
  }
}

/** Applies angle-addition formulas: sin(a+b), cos(2x), … in terms of sines and cosines of the parts. */
function expandTrig(n: Node, env: Env, depth = 0): Node {
  if (depth > 40) return n;
  const rec = (m: Node) => expandTrig(m, env, depth + 1);
  if (n.type === "call" && (n.name === "sin" || n.name === "cos") && n.args.length === 1) {
    const u = simplify(n.args[0], env);
    const S = (a: Node) => rec(call("sin", a)),
      C = (a: Node) => rec(call("cos", a));
    let a: Node | null = null,
      b: Node | null = null;
    if (u.type === "add") [a, b] = [u.l, u.r];
    else if (u.type === "sub") [a, b] = [u.l, neg(u.r)];
    else if (u.type === "mul" && u.l.type === "num" && u.l.value.e && u.l.value.d === 1n) {
      const k = u.l.value.n;
      if (k < 0n) return n.name === "sin" ? neg(S(simplify(neg(u), env))) : C(simplify(neg(u), env));
      if (k >= 2n && k <= 12n) [a, b] = [simplify(mul(num(k - 1n), u.r), env), u.r];
    } else if (u.type === "neg") return n.name === "sin" ? neg(S(u.arg)) : C(u.arg);
    if (a && b) {
      return n.name === "sin" ? add(mul(S(a), C(b)), mul(C(a), S(b))) : sub(mul(C(a), C(b)), mul(S(a), S(b)));
    }
    return call(n.name, u);
  }
  return mapNode(n, rec);
}

/** sin(u)^k → sin(u)^(k mod 2)·(1-cos(u)²)^⌊k/2⌋, so results use cosines where they can (like the Nspire). */
function sinSquaresToCos(n: Node): Node {
  const rec = (m: Node): Node => {
    if (
      m.type === "pow" &&
      isTrig(m.l) &&
      m.l.name === "sin" &&
      m.r.type === "num" &&
      m.r.value.e &&
      m.r.value.d === 1n &&
      m.r.value.n >= 2n
    ) {
      const k = m.r.value.n;
      const c = pow(sub(num(1), pow(call("cos", m.l.args[0]), num(2))), num(k / 2n));
      return k % 2n ? mul(m.l, c) : c;
    }
    return mapNode(m, rec);
  };
  return rec(n);
}

defineCas(
  "texpand",
  (args, env) => {
    usage(args, 1, 1, "tExpand(expression)");
    const e = normalizeTrigSigns(expandTrig(args[0], env), env);
    return simplify(sinSquaresToCos(simplify(e, env)), env);
  },
  true,
);

/** The factors of a product term, with whole powers of sin/cos written out (sin²(x) → sin(x), sin(x)). */
function termFactors(t: Node): Node[] {
  if (t.type === "mul") return [...termFactors(t.l), ...termFactors(t.r)];
  if (
    t.type === "pow" &&
    isTrig(t.l) &&
    t.r.type === "num" &&
    t.r.value.e &&
    t.r.value.d === 1n &&
    t.r.value.n >= 1n &&
    t.r.value.n <= 12n
  )
    return Array.from({ length: Number(t.r.value.n) }, () => t.l);
  return [t];
}

/** One product-to-sum step in the first term holding two sines/cosines; null when there is none. */
function collectStep(n: Node): Node | null {
  switch (n.type) {
    case "add":
    case "sub": {
      const l = collectStep(n.l);
      if (l) return { ...n, l };
      const r = collectStep(n.r);
      return r ? { ...n, r } : null;
    }
    case "neg": {
      const a = collectStep(n.arg);
      return a ? { ...n, arg: a } : null;
    }
    case "div": {
      const l = collectStep(n.l);
      return l ? { ...n, l } : null;
    }
    default: {
      const fs = termFactors(n);
      const idx = fs.map((f, i) => (isTrig(f) ? i : -1)).filter((i) => i >= 0);
      if (idx.length < 2) return null;
      const A = fs[idx[0]] as Extract<Node, { type: "call" }>,
        B = fs[idx[1]] as Extract<Node, { type: "call" }>;
      const a = A.args[0],
        b = B.args[0];
      const diff = sub(a, b),
        sum = add(a, b);
      let prod: Node;
      if (A.name === "sin" && B.name === "sin") prod = div(sub(call("cos", diff), call("cos", sum)), num(2));
      else if (A.name === "cos" && B.name === "cos") prod = div(add(call("cos", diff), call("cos", sum)), num(2));
      else if (A.name === "sin") prod = div(add(call("sin", sum), call("sin", diff)), num(2));
      else prod = div(sub(call("sin", sum), call("sin", diff)), num(2));
      const rest = fs.filter((_, i) => i !== idx[0] && i !== idx[1]);
      return rest.reduce((acc, f) => mul(acc, f), prod);
    }
  }
}

defineCas(
  "tcollect",
  (args, env) => {
    usage(args, 1, 1, "tCollect(expression)");
    // Simplify the angles first so cos(x-x) becomes cos(0) = 1, then the whole expression.
    const angles = (m: Node): Node => (isTrig(m) ? call(m.name, simplify(m.args[0], env)) : mapNode(m, angles));
    const tidy = (m: Node) => simplify(normalizeTrigSigns(angles(m), env), env);
    let e = tidy(args[0]);
    for (let i = 0; i < 40; i++) {
      const next = collectStep(e);
      if (!next) break;
      e = tidy(next);
    }
    return e;
  },
  true,
);

export { add, call, div, mul, neg, pow, sub, V, q, containsVar, nodeKey, exactish, rootNodes };
