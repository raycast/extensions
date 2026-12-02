// Solving on the TI-Nspire CAS model: linSolve, complex cSolve/cZeros, and deSolve for ordinary differential equations.

import { Node, conjuncts, containsVar, joinWith, walk } from "./ast";
import {
  V,
  add,
  call,
  constOf,
  defineCas,
  div,
  freeEnv,
  mul,
  neg,
  num,
  numberOf,
  polyOf,
  rootNodes,
  simplify,
  sub,
  substitute,
  usage,
} from "./cas";
import { antiderivative } from "./calculus";
import { Env, EvalError, evaluate } from "./evaluate";
import * as N from "./num";
import { Num } from "./num";
import { freeVars } from "./solve";
import { Algebra, derivative } from "./symbolic";

const has = (n: Node, x: string) => containsVar(n, new Set([x]));
/** How many nodes an expression has, to pick the simpler of two equal forms. */
function size(n: Node): number {
  let k = 0;
  walk(n, () => {
    k++;
  });
  return k;
}
const rel = (l: Node, r: Node): Node => ({ type: "rel", op: "=", l, r });

/** Equations of a system: a list, system(…) or eq1 and eq2. */
function equationsOf(n: Node): Node[] {
  if (n.type === "list") return n.items.flatMap(equationsOf);
  if (n.type === "call" && n.name === "system") return n.args.flatMap(equationsOf);
  if (n.type === "and") return conjuncts(n).flatMap(equationsOf);
  return [n];
}

function varsOf(n: Node | undefined, what: string): string[] {
  if (!n) throw new EvalError(`${what}: give the variables`);
  if (n.type === "var") return [n.name];
  if (n.type === "list") return n.items.flatMap((i) => varsOf(i, what));
  throw new EvalError(`${what}: expected variable names`);
}

// ---------------------------------------------------------------- linSolve

defineCas(
  "linsolve",
  (args, env) => {
    usage(args, 2, 99, "linSolve(system of linear equations, {variables})");
    const eqs = equationsOf(args[0]);
    const vars = args.slice(1).flatMap((a) => varsOf(a, "linSolve"));
    const alg = new Algebra(freeEnv(env, vars), new Set(vars));
    for (const e of eqs) {
      if (e.type !== "rel" || e.op !== "=") throw new EvalError("linSolve: expected equations");
      if (!alg.linearRow(alg.from(sub(e.l, e.r)), vars)) throw new EvalError("linSolve: the system is not linear");
    }
    const sol = evaluate(call("solve", joinWith("and", eqs), { type: "list", items: vars.map(V) }), env);
    const node: Node | null = sol.k === "expr" ? sol.node : sol.k === "bool" ? { type: "bool", value: sol.v } : null;
    if (!node || node.type === "bool") return { type: "bool", value: false } as Node;
    if (node.type === "or") throw new EvalError("linSolve: more than one solution");
    const values = new Map<string, Node>();
    for (const c of conjuncts(node)) if (c.type === "rel" && c.l.type === "var") values.set(c.l.name, c.r);
    return { type: "list", items: vars.map((v) => values.get(v) ?? V(v)) };
  },
  true,
);

// ---------------------------------------------------------------- complex solving

/** Complex roots of a polynomial equation in x, or null when it is not a polynomial with numeric coefficients. */
function complexPolyRoots(eq: Node, x: string, env: Env): Node[] | null {
  // Inequalities and ≠ are not root-finding problems: leave them to solve.
  if (eq.type === "rel" && eq.op !== "=") return null;
  const e = eq.type === "rel" ? sub(eq.l, eq.r) : eq;
  const alg = new Algebra(freeEnv(env, [x]), new Set([x]));
  try {
    const fr = alg.from(e);
    const one = alg.from(num(1)).n;
    const p = polyOf(alg, alg.toNode({ n: fr.n, d: one }), x);
    const coeffs = p.map(constOf);
    if (coeffs.some((c) => !c) || coeffs.length < 2) return null;
    const roots = rootNodes(coeffs as Num[], true);
    // Drop roots that make the denominator zero.
    if (fr.d.size > 1 || !fr.d.has("")) {
      const den = alg.toNode({ n: fr.d, d: one });
      return roots.filter((r) => {
        const v = numberOf(substitute(den, x, r), { ...env, complex: true });
        return v === null || Math.abs(v) > 1e-12;
      });
    }
    return dedupe(roots);
  } catch {
    return null;
  }
}

function dedupe(ns: Node[]): Node[] {
  const seen = new Set<string>();
  return ns.filter((n) => {
    const k = JSON.stringify(n, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function singleVar(args: Node[], env: Env, what: string): string {
  if (args[1]?.type === "var") return args[1].name;
  const fv = freeVars(args[0], env);
  if (fv.length === 1 && !args[1]) return fv[0];
  throw new EvalError(`${what}: give the variable`);
}

defineCas(
  "csolve",
  (args, env) => {
    usage(args, 1, 99, "cSolve(equation, variable)");
    const cenv = { ...env, complex: true };
    const eqs = equationsOf(args[0]);
    if (eqs.length === 1 && args.length <= 2) {
      const x = singleVar(args, env, "cSolve");
      const roots = complexPolyRoots(eqs[0], x, cenv);
      if (roots)
        return roots.length
          ? joinWith(
              "or",
              roots.map((r) => rel(V(x), r)),
            )
          : { type: "bool", value: false };
    }
    const r = evaluate(call("solve", ...args), cenv);
    if (r.k === "expr") return r.node;
    if (r.k === "bool") return { type: "bool", value: r.v };
    throw new EvalError("cSolve: unable to solve");
  },
  true,
);

defineCas(
  "czeros",
  (args, env) => {
    usage(args, 1, 2, "cZeros(expression, variable)");
    const x = singleVar(args, env, "cZeros");
    const roots = complexPolyRoots(args[0], x, { ...env, complex: true });
    if (roots) return { type: "list", items: roots };
    const r = evaluate(call("zeros", ...args), env);
    if (r.k === "expr") return r.node;
    throw new EvalError("cZeros: unable to find the zeros");
  },
  true,
);

// ---------------------------------------------------------------- deSolve

/** c1, c2, … not already used in the expression. */
function constants(count: number, avoid: Node): string[] {
  const used = new Set<string>();
  walk(avoid, (m) => m.type === "var" && used.add(m.name));
  const out: string[] = [];
  for (let k = 1; out.length < count; k++) if (!used.has(`c${k}`)) out.push(`c${k}`);
  return out;
}

interface Ode {
  /** The equation with y, y', y'' as plain variables. */
  eq: Node;
  conditions: { order: number; at: Node; value: Node }[];
}

/** Splits deSolve's first argument into the equation and initial conditions y(x0)=a, y'(x0)=b. */
function parseOde(n: Node, y: string): Ode {
  const parts = conjuncts(n);
  const conditions: Ode["conditions"] = [];
  let eq: Node | null = null;
  for (const p of parts) {
    if (p.type !== "rel" || p.op !== "=") throw new EvalError("deSolve: expected an equation");
    // y(0)=1 reads as y·(0)=1 since y is not a function.
    const cond = (side: Node, other: Node) => {
      if (
        side.type === "mul" &&
        side.l.type === "var" &&
        [y, y + "'", y + "''"].includes(side.l.name) &&
        !has(other, y)
      )
        return { order: side.l.name.length - y.length, at: side.r, value: other };
      return null;
    };
    const c = cond(p.l, p.r) ?? cond(p.r, p.l);
    if (c && (!eq || conditions.length < 2)) {
      // An equation mentioning y' with a plain value is the ODE itself (y'=y); a product with a number is a condition.
      if (c.at.type === "num" || !freeVars(c.at, emptyEnv).length) {
        conditions.push(c);
        continue;
      }
    }
    if (eq) throw new EvalError("deSolve: only one differential equation is supported");
    eq = p;
  }
  if (!eq) throw new EvalError("deSolve: expected a differential equation");
  return { eq, conditions };
}

const emptyEnv: Env = { settings: { mode: "auto", angle: "rad", digits: 6 }, vars: new Map(), funcs: new Map() };

/** The value of a coefficient expression if it is constant (free of x and y), else null. */
function constant(n: Node, x: string, y: string): Node | null {
  return has(n, x) || has(n, y) ? null : n;
}

/** Solves for y′ (first order) or reads off a·y″+b·y′+c·y = r (second order). */
function solveOde(eq: Node, x: string, y: string, env: Env): Node {
  const y1 = y + "'",
    y2 = y + "''";
  const e = eq.type === "rel" ? sub(eq.l, eq.r) : eq;
  const keep = [x, y, y1, y2];
  const fe = freeEnv(env, keep);
  const alg = new Algebra(fe, new Set(keep));
  const order = has(e, y2) ? 2 : has(e, y1) ? 1 : 0;
  if (order === 0) throw new EvalError("deSolve: the equation has no derivative y' or y''");
  if (order === 1) {
    // a·y′ + b = 0 with a, b free of y′.
    const p = polyOf(alg, e, y1, "deSolve");
    if (p.length !== 2) throw new EvalError("deSolve: unable to solve this equation");
    const f = simplify(neg(div(alg.toNode(p[0]), alg.toNode(p[1]))), fe, keep); // y′ = f(x, y)
    return firstOrder(f, x, y, fe);
  }
  // Linear with constant coefficients: a·y″ + b·y′ + c·y = r(x).
  const p2 = polyOf(alg, e, y2, "deSolve");
  if (p2.length !== 2) throw new EvalError("deSolve: only linear second-order equations are supported");
  const a = alg.toNode(p2[1]);
  const rest = alg.toNode(p2[0]);
  const p1 = polyOf(alg, rest, y1, "deSolve");
  if (p1.length > 2) throw new EvalError("deSolve: only linear second-order equations are supported");
  const b = p1.length > 1 ? alg.toNode(p1[1]) : num(0);
  const p0 = polyOf(alg, alg.toNode(p1[0] ?? alg.from(num(0))), y, "deSolve");
  if (p0.length > 2) throw new EvalError("deSolve: only linear second-order equations are supported");
  const c = p0.length > 1 ? alg.toNode(p0[1]) : num(0);
  const r = simplify(neg(alg.toNode(p0[0] ?? alg.from(num(0)))), fe, keep);
  if (!constant(a, x, y) || !constant(b, x, y) || !constant(c, x, y))
    throw new EvalError("deSolve: only constant coefficients are supported for second-order equations");
  return secondOrder(a, b, c, r, x, y, fe);
}

function firstOrder(f: Node, x: string, y: string, env: Env): Node {
  const keep = [x, y];
  const alg = new Algebra(env, new Set(keep));
  const [C] = constants(1, f);
  const Y = V(y);
  // Linear: y′ = -P(x)·y + Q(x).
  try {
    const p = polyOf(alg, f, y, "deSolve");
    if (p.length <= 2) {
      const Q = alg.toNode(p[0] ?? alg.from(num(0)));
      const P = p.length > 1 ? simplify(neg(alg.toNode(p[1])), env, keep) : num(0);
      if (!has(P, y) && !has(Q, y)) {
        const intP = antiderivative(P, x, env);
        if (intP) {
          const mu = simplify(call("exp", intP), env, keep);
          const integral = antiderivative(simplify(mul(mu, Q), env, keep), x, env);
          if (integral) {
            const sol = simplify(div(add(integral, V(C)), mu), env, [...keep, C]);
            return rel(Y, termwise(sol, x, [C], env));
          }
        }
      }
    }
  } catch {
    // not linear in y
  }
  // Separable: y′ = g(x)·h(y).
  const x0 = num(N.rat(7n, 10n));
  const h = simplify(substitute(f, x, x0), env, keep);
  if (!has(h, x) && numberOf(substitute(h, y, num(N.rat(13n, 10n))), env) !== 0) {
    const g = simplify(div(f, h), env, keep);
    if (!has(g, y)) {
      const Hy = antiderivative(simplify(div(num(1), h), env, [y]), y, env);
      const Gx = antiderivative(g, x, env);
      if (Hy && Gx) {
        const implicit = rel(Hy, add(Gx, V(C)));
        try {
          const solved = evaluate(call("solve", implicit, Y), env);
          if (solved.k === "expr" && solved.node.type !== "bool") return solved.node;
        } catch {
          // keep the implicit form
        }
        return implicit;
      }
    }
  }
  throw new EvalError("deSolve: unable to solve this equation");
}

function secondOrder(a: Node, b: Node, c: Node, r: Node, x: string, y: string, env: Env): Node {
  const [C1, C2] = constants(2, add(add(a, b), add(c, r)));
  const X = V(x);
  const exp = (k: Node) => call("exp", mul(k, X));
  // Characteristic equation a·m² + b·m + c = 0.
  const av = numberOf(a, env),
    bv = numberOf(b, env),
    cv = numberOf(c, env);
  if (av === null || bv === null || cv === null) throw new EvalError("deSolve: the coefficients must be numbers");
  const disc = simplify(sub(mul(b, b), mul(num(4), mul(a, c))), env);
  const dv = bv * bv - 4 * av * cv;
  let y1: Node, y2: Node;
  // W = y1·y2′ − y1′·y2 = k·e^(−(b/a)·x), with k = m2 − m1 (real roots), β (complex roots) or 1 (a double root).
  // Built directly: differentiating leaves forms like cos²x + sin²x that the integrator cannot cancel.
  let wk: Node = num(1);
  if (Math.abs(dv) < 1e-12) {
    const m = simplify(div(neg(b), mul(num(2), a)), env);
    y1 = exp(m);
    y2 = mul(X, exp(m));
  } else if (dv > 0) {
    const sq = call("sqrt", disc);
    wk = div(sq, a);
    y1 = exp(simplify(div(sub(neg(b), sq), mul(num(2), a)), env));
    y2 = exp(simplify(div(add(neg(b), sq), mul(num(2), a)), env));
  } else {
    const alpha = simplify(div(neg(b), mul(num(2), a)), env);
    const beta = simplify(div(call("sqrt", neg(disc)), mul(num(2), a)), env);
    const decay = numberOf(alpha, env) === 0 ? num(1) : exp(alpha);
    wk = beta;
    // β·x is in radians: in degree or gradian mode, write it in that mode so cos and sin read it correctly.
    const mode = env.settings.angle;
    const arg = simplify(
      mode === "rad"
        ? mul(beta, X)
        : mul(div(num(mode === "deg" ? 180 : 200), { type: "const", name: "π" }), mul(beta, X)),
      env,
      [x],
    );
    y1 = mul(decay, call("cos", arg));
    y2 = mul(decay, call("sin", arg));
  }
  let yp: Node = num(0);
  if (!(r.type === "num" && N.isZero(r.value))) {
    // Variation of parameters: y_p = -y1∫y2·r/(a·W) + y2∫y1·r/(a·W).
    const ratio = simplify(div(b, a), env);
    const W = simplify(numberOf(ratio, env) === 0 ? wk : mul(wk, exp(neg(ratio))), env, [x]);
    const i1 = antiderivative(simplify(div(mul(y2, r), mul(a, W)), env, [x]), x, env);
    const i2 = antiderivative(simplify(div(mul(y1, r), mul(a, W)), env, [x]), x, env);
    if (!i1 || !i2) throw new EvalError("deSolve: unable to find a particular solution");
    yp = simplify(add(neg(mul(y1, i1)), mul(y2, i2)), env, [x]);
    // Products of sines and cosines (x·cos²x + x·sin²x) usually collapse once written as sums.
    try {
      const collected = evaluate(call("tcollect", yp), env);
      if (collected.k === "expr" && size(collected.node) < size(yp)) yp = collected.node;
    } catch {
      // keep the uncollected form
    }
  }
  const general = add(add(mul(V(C1), simplify(y1, env, [x])), mul(V(C2), simplify(y2, env, [x]))), yp);
  return rel(V(y), termwise(simplify(general, env, [x, C1, C2]), x, [C1, C2], env));
}

/** Shown as a sum of terms rather than over a common denominator. */
function termwise(n: Node, x: string, keep: string[], env: Env): Node {
  const alg = new Algebra(freeEnv(env, [x, ...keep]), new Set([x, ...keep]));
  try {
    return alg.toTermsNode(alg.from(n));
  } catch {
    return n;
  }
}

/** Fits c1, c2 to initial conditions. */
function applyConditions(sol: Node, conds: Ode["conditions"], x: string, y: string, env: Env): Node {
  if (!conds.length) return sol;
  if (sol.type !== "rel" || sol.l.type !== "var" || sol.l.name !== y)
    throw new EvalError("deSolve: initial conditions need an explicit solution");
  const general = sol.r;
  const cs = constants(4, num(0)).filter((c) => has(general, c));
  const eqs = conds.map((c) => {
    let f = general;
    for (let k = 0; k < c.order; k++) f = derivative(f, x, env.settings.angle);
    return rel(substitute(f, x, c.at), c.value);
  });
  const unknowns = cs.slice(0, eqs.length);
  const r = evaluate(call("solve", joinWith("and", eqs), { type: "list", items: unknowns.map(V) }), env);
  if (r.k !== "expr" || r.node.type === "bool" || r.node.type === "or")
    throw new EvalError("deSolve: the initial conditions do not fix the constants");
  let out = general;
  for (const c of conjuncts(r.node)) if (c.type === "rel" && c.l.type === "var") out = substitute(out, c.l.name, c.r);
  return rel(V(y), termwise(simplify(out, env, [x]), x, [], env));
}

defineCas(
  "desolve",
  (args, env) => {
    usage(args, 3, 3, "deSolve(ODE [and initial conditions], independent variable, dependent variable)");
    if (args[1].type !== "var" || args[2].type !== "var") throw new EvalError("deSolve: give the two variable names");
    const x = args[1].name,
      y = args[2].name;
    const { eq, conditions } = parseOde(args[0], y);
    const sol = solveOde(eq, x, y, env);
    if (conditions.length > (has(eq, y + "''") ? 2 : 1)) throw new EvalError("deSolve: too many initial conditions");
    return applyConditions(sol, conditions, x, y, freeEnv(env, [x, y]));
  },
  true,
);
