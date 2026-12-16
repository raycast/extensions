// TI-Nspire probability distribution functions: normal, t, χ², F, binomial, Poisson and geometric.

import { Node } from "./ast";
import { Env, EvalError, Value, evaluate, q, registerFunction } from "./evaluate";
import * as N from "./num";
import { isDimless } from "./units";

/** Parser entries for the distribution functions; keys are `name.toLowerCase()`. */
export const DIST_FUNCS: Record<string, { nspire: string; tex?: string }> = {};
const def = (nspire: string, ...aliases: string[]) => {
  const entry = { nspire, tex: `\\operatorname{${nspire}}` };
  for (const k of [nspire, ...aliases]) DIST_FUNCS[k.toLowerCase()] = entry;
};

// ---------------------------------------------------------------- special functions

const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];

/** ln Γ(x) for x > 0 (Lanczos, g = 7). */
export function lnGamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lnGamma(1 - x);
  x -= 1;
  let a = LANCZOS[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += LANCZOS[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

const EPS = 1e-16;
const TINY = 1e-300;

/** Regularized lower/upper incomplete gamma P(a,x), Q(a,x). */
function gammaPQ(a: number, x: number): [number, number] {
  if (x <= 0) return [0, 1];
  if (x === Infinity) return [1, 0];
  const lnPre = a * Math.log(x) - x - lnGamma(a);
  if (x < a + 1) {
    let ap = a,
      sum = 1 / a,
      del = sum;
    for (let n = 0; n < 10000; n++) {
      ap++;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * EPS) break;
    }
    const p = sum * Math.exp(lnPre);
    return [p, 1 - p];
  }
  // Continued fraction for Q (modified Lentz).
  let b = x + 1 - a,
    c = 1 / TINY,
    d = 1 / b,
    h = d;
  for (let i = 1; i < 10000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < TINY) d = TINY;
    c = b + an / c;
    if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  const qv = Math.exp(lnPre) * h;
  return [1 - qv, qv];
}

function betaCF(a: number, b: number, x: number): number {
  const qab = a + b,
    qap = a + 1,
    qam = a - 1;
  let c = 1,
    d = 1 - (qab * x) / qap;
  if (Math.abs(d) < TINY) d = TINY;
  d = 1 / d;
  let h = d;
  for (let m = 1; m < 10000; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c;
    if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c;
    if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** Regularized incomplete beta I_x(a,b) and its complement 1 − I_x(a,b), each computed without cancellation. */
function betaI(a: number, b: number, x: number): [number, number] {
  if (x <= 0) return [0, 1];
  if (x >= 1) return [1, 0];
  const lnFront = lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log1p(-x);
  if (x < (a + 1) / (a + b + 2)) {
    const v = (Math.exp(lnFront) * betaCF(a, b, x)) / a;
    return [v, 1 - v];
  }
  const w = (Math.exp(lnFront) * betaCF(b, a, 1 - x)) / b;
  return [1 - w, w];
}

/** Lower and upper tail probabilities [P(X ≤ x), P(X > x)] of a continuous distribution. */
type Tails = (x: number) => [number, number];

/** P(lo ≤ X ≤ hi), subtracting whichever tails keep the most precision. */
function between(tails: Tails, lo: number, hi: number): number {
  if (Number.isNaN(lo) || Number.isNaN(hi)) return NaN;
  if (lo > hi) return -between(tails, hi, lo);
  const [la, ua] = tails(lo),
    [lb, ub] = tails(hi);
  return Math.max(0, la < ua ? lb - la : ua - ub);
}

const normTails: Tails = (z) => {
  if (z === Infinity) return [1, 0];
  if (z === -Infinity) return [0, 1];
  // Φ(z) = ½·erfc(−z/√2), erfc(t) = Q(½, t²) for t ≥ 0.
  const t = (z * z) / 2;
  const [p, qv] = gammaPQ(0.5, t);
  const tail = qv / 2,
    rest = 0.5 + p / 2;
  return z < 0 ? [tail, rest] : [rest, tail];
};

const tTails =
  (df: number): Tails =>
  (t) => {
    if (t === Infinity) return [1, 0];
    if (t === -Infinity) return [0, 1];
    // P(T > |t|) = ½·I_{df/(df+t²)}(df/2, ½)
    const tail = betaI(df / 2, 0.5, df / (df + t * t))[0] / 2;
    return t < 0 ? [tail, 1 - tail] : [1 - tail, tail];
  };

const chi2Tails =
  (df: number): Tails =>
  (x) =>
    gammaPQ(df / 2, x / 2);

const fTails =
  (d1: number, d2: number): Tails =>
  (x) => {
    if (x <= 0) return [0, 1];
    if (x === Infinity) return [1, 0];
    return betaI(d1 / 2, d2 / 2, (d1 * x) / (d1 * x + d2));
  };

/** x with P(X ≤ x) = area, by bracketing from `start` and bisecting; `lo` is the support's lower end. */
function invert(tails: Tails, area: number, lo: number, start: number): number {
  // Compare in whichever tail is small to keep relative precision near 0 and 1.
  const target = (x: number) => {
    const [l, u] = tails(x);
    return area < 0.5 ? l - area : 1 - area - u;
  };
  let a = start,
    b = start;
  if (target(start) > 0) {
    for (let step = 1; target(a) > 0; step *= 2) {
      b = a;
      a = lo === -Infinity ? start - step : lo + (a - lo) / 2;
      if (a === lo) break;
    }
  } else {
    for (let step = 1; target(b) < 0; step *= 2) {
      a = b;
      b = start + step;
      if (!Number.isFinite(b)) return Infinity;
    }
  }
  for (let i = 0; i < 2000; i++) {
    const m = (a + b) / 2;
    if (m === a || m === b) break;
    if (target(m) < 0) a = m;
    else b = m;
    if (b - a <= 1e-15 * Math.max(Math.abs(a), Math.abs(b))) break;
  }
  return (a + b) / 2;
}

// ---------------------------------------------------------------- argument handling

type Arg = number | number[];

function numArg(v: Value, usage: string): Arg {
  const one = (x: Value): number => {
    if (x.k !== "q" || !isDimless(x.dim)) throw new EvalError(`${usage.split("(")[0]} expects dimensionless numbers`);
    return N.toF(x.num);
  };
  return v.k === "list" ? v.items.map(one) : one(v);
}

function evalArgs(args: Node[], env: Env, min: number, max: number, usage: string): Arg[] {
  if (args.length < min || args.length > max) throw new EvalError(`Usage: ${usage}`);
  return args.map((a) => numArg(evaluate(a, env), usage));
}

const num = (x: number): Value => q(N.fl(x === 0 ? 0 : x));
const listOf = (xs: number[]): Value => ({ k: "list", items: xs.map(num) });

/** Applies f elementwise when any argument is a list (lists must share a length). */
function broadcast(args: Arg[], f: (...xs: number[]) => number): Value {
  const lens = args.filter(Array.isArray).map((a) => a.length);
  if (!lens.length) return num(f(...(args as number[])));
  if (lens.some((l) => l !== lens[0])) throw new EvalError("Dimension mismatch: lists must have the same length");
  const out: number[] = [];
  for (let i = 0; i < lens[0]; i++) out.push(f(...args.map((a) => (Array.isArray(a) ? a[i] : a))));
  return listOf(out);
}

const scalar = (a: Arg, usage: string): number => {
  if (Array.isArray(a)) throw new EvalError(`Usage: ${usage}`);
  return a;
};

const domain = (ok: boolean, name: string) => {
  if (!ok) throw new EvalError(`Domain error in ${name}`);
};
const checkProb = (p: number, name: string) => domain(p >= 0 && p <= 1, name);
const checkArea = (p: number, name: string) => domain(p > 0 && p < 1, name);
const checkDf = (df: number, name: string) => domain(df > 0 && Number.isFinite(df), name);
const checkCount = (n: number, name: string) => domain(n >= 0 && Number.isInteger(n), name);

function register(names: string[], h: (args: Node[], env: Env) => Value) {
  for (const n of names) registerFunction(n.toLowerCase(), h);
}

// ---------------------------------------------------------------- normal

def("normPdf");
def("normCdf");
def("invNorm");

register(["normPdf"], (args, env) => {
  const u = "normPdf(x[, μ, σ])";
  const a = evalArgs(args, env, 1, 3, u);
  if (a.length === 2) throw new EvalError(`Usage: ${u}`);
  return broadcast([a[0], a[1] ?? 0, a[2] ?? 1], (x, mu, s) => {
    domain(s > 0, "normPdf");
    const z = (x - mu) / s;
    return Math.exp(-0.5 * z * z) / (s * Math.sqrt(2 * Math.PI));
  });
});

register(["normCdf"], (args, env) => {
  const u = "normCdf(lower, upper[, μ, σ])";
  const a = evalArgs(args, env, 2, 4, u);
  if (a.length === 3) throw new EvalError(`Usage: ${u}`);
  return broadcast([a[0], a[1], a[2] ?? 0, a[3] ?? 1], (lo, hi, mu, s) => {
    domain(s > 0, "normCdf");
    return between(normTails, (lo - mu) / s, (hi - mu) / s);
  });
});

register(["invNorm"], (args, env) => {
  const u = "invNorm(area[, μ, σ])";
  const a = evalArgs(args, env, 1, 3, u);
  if (a.length === 2) throw new EvalError(`Usage: ${u}`);
  return broadcast([a[0], a[1] ?? 0, a[2] ?? 1], (p, mu, s) => {
    checkArea(p, "invNorm");
    domain(s > 0, "invNorm");
    if (p === 0.5) return mu;
    return mu + s * invert(normTails, p, -Infinity, 0);
  });
});

// ---------------------------------------------------------------- Student's t

def("tPdf");
def("tCdf");
def("invt");

register(["tPdf"], (args, env) =>
  broadcast(evalArgs(args, env, 2, 2, "tPdf(x, df)"), (x, df) => {
    checkDf(df, "tPdf");
    return Math.exp(
      lnGamma((df + 1) / 2) -
        lnGamma(df / 2) -
        0.5 * Math.log(df * Math.PI) -
        ((df + 1) / 2) * Math.log1p((x * x) / df),
    );
  }),
);

register(["tCdf"], (args, env) =>
  broadcast(evalArgs(args, env, 3, 3, "tCdf(lower, upper, df)"), (lo, hi, df) => {
    checkDf(df, "tCdf");
    return between(tTails(df), lo, hi);
  }),
);

register(["invt"], (args, env) =>
  broadcast(evalArgs(args, env, 2, 2, "invt(area, df)"), (p, df) => {
    checkArea(p, "invt");
    checkDf(df, "invt");
    if (p === 0.5) return 0;
    return invert(tTails(df), p, -Infinity, 0);
  }),
);

// ---------------------------------------------------------------- χ²

def("χ2Pdf", "chi2Pdf");
def("χ2Cdf", "chi2Cdf");
def("invχ2", "invChi2");

register(["χ2Pdf", "chi2Pdf"], (args, env) =>
  broadcast(evalArgs(args, env, 2, 2, "χ2Pdf(x, df)"), (x, df) => {
    checkDf(df, "χ2Pdf");
    if (x < 0) return 0;
    const k = df / 2;
    if (x === 0) return k < 1 ? Infinity : k === 1 ? 0.5 : 0;
    return Math.exp((k - 1) * Math.log(x) - x / 2 - k * Math.LN2 - lnGamma(k));
  }),
);

register(["χ2Cdf", "chi2Cdf"], (args, env) =>
  broadcast(evalArgs(args, env, 3, 3, "χ2Cdf(lower, upper, df)"), (lo, hi, df) => {
    checkDf(df, "χ2Cdf");
    return between(chi2Tails(df), Math.max(lo, 0), Math.max(hi, 0));
  }),
);

register(["invχ2", "invChi2"], (args, env) =>
  broadcast(evalArgs(args, env, 2, 2, "invχ2(area, df)"), (p, df) => {
    checkArea(p, "invχ2");
    checkDf(df, "invχ2");
    return invert(chi2Tails(df), p, 0, df);
  }),
);

// ---------------------------------------------------------------- F

def("FPdf");
def("FCdf");
def("invF");

register(["FPdf"], (args, env) =>
  broadcast(evalArgs(args, env, 3, 3, "FPdf(x, dfNumer, dfDenom)"), (x, d1, d2) => {
    checkDf(d1, "FPdf");
    checkDf(d2, "FPdf");
    if (x < 0) return 0;
    if (x === 0) return d1 < 2 ? Infinity : d1 === 2 ? 1 : 0;
    return Math.exp(
      lnGamma((d1 + d2) / 2) -
        lnGamma(d1 / 2) -
        lnGamma(d2 / 2) +
        (d1 / 2) * Math.log(d1 / d2) +
        (d1 / 2 - 1) * Math.log(x) -
        ((d1 + d2) / 2) * Math.log1p((d1 * x) / d2),
    );
  }),
);

register(["FCdf"], (args, env) =>
  broadcast(evalArgs(args, env, 4, 4, "FCdf(lower, upper, dfNumer, dfDenom)"), (lo, hi, d1, d2) => {
    checkDf(d1, "FCdf");
    checkDf(d2, "FCdf");
    return between(fTails(d1, d2), Math.max(lo, 0), Math.max(hi, 0));
  }),
);

register(["invF"], (args, env) =>
  broadcast(evalArgs(args, env, 3, 3, "invF(area, dfNumer, dfDenom)"), (p, d1, d2) => {
    checkArea(p, "invF");
    checkDf(d1, "invF");
    checkDf(d2, "invF");
    return invert(fTails(d1, d2), p, 0, 1);
  }),
);

// ---------------------------------------------------------------- discrete helpers

/** Integer range [ceil(lo), floor(hi)] clipped to [min, max]; null when empty. */
function intRange(lo: number, hi: number, min: number, max: number): [number, number] | null {
  const a = Math.max(min, Math.ceil(lo - 1e-12)),
    b = Math.min(max, Math.floor(hi + 1e-12));
  return a > b ? null : [a, b];
}

const lnChoose = (n: number, k: number) => lnGamma(n + 1) - lnGamma(k + 1) - lnGamma(n - k + 1);

function binomPmf(n: number, p: number, x: number): number {
  if (!Number.isInteger(x) || x < 0 || x > n) return 0;
  if (p === 0) return x === 0 ? 1 : 0;
  if (p === 1) return x === n ? 1 : 0;
  if (n <= 1000) {
    // Exact-ish product form for moderate n.
    let c = 1;
    const k = Math.min(x, n - x);
    for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i;
    if (Number.isFinite(c)) {
      const v = c * Math.pow(p, x) * Math.pow(1 - p, n - x);
      if (v > 1e-280) return v;
    }
  }
  return Math.exp(lnChoose(n, x) + x * Math.log(p) + (n - x) * Math.log1p(-p));
}

/** P(X ≤ k) and P(X > k) for X ~ Binomial(n, p), integer 0 ≤ k < n. */
function binomTails(n: number, p: number, k: number): [number, number] {
  if (k < 0) return [0, 1];
  if (k >= n) return [1, 0];
  if (p === 0) return [1, 0];
  if (p === 1) return [0, 1];
  const [i, c] = betaI(k + 1, n - k, p);
  return [c, i];
}

function binomBetween(n: number, p: number, lo: number, hi: number): number {
  const r = intRange(lo, hi, 0, n);
  if (!r) return 0;
  if (r[1] - r[0] < 200) {
    let s = 0;
    for (let x = r[0]; x <= r[1]; x++) s += binomPmf(n, p, x);
    return Math.min(1, s);
  }
  return between((x) => binomTails(n, p, x), r[0] - 1, r[1]);
}

function poissPmf(lam: number, x: number): number {
  if (!Number.isInteger(x) || x < 0) return 0;
  if (lam === 0) return x === 0 ? 1 : 0;
  return Math.exp(x * Math.log(lam) - lam - lnGamma(x + 1));
}

function poissBetween(lam: number, lo: number, hi: number): number {
  const r = intRange(lo, hi, 0, Infinity);
  if (!r) return 0;
  if (lam === 0) return r[0] === 0 ? 1 : 0;
  // P(X ≤ k) = Q(k+1, λ)
  const tails: Tails = (k) =>
    k < 0 ? [0, 1] : k === Infinity ? [1, 0] : (gammaPQ(k + 1, lam).reverse() as [number, number]);
  return between(tails, r[0] - 1, r[1]);
}

function geomBetween(p: number, lo: number, hi: number): number {
  const r = intRange(lo, hi, 1, Infinity);
  if (!r) return 0;
  // P(X ≥ a) − P(X > b) = (1−p)^(a−1) − (1−p)^b
  const l1p = Math.log1p(-p);
  if (r[0] === 1) return -Math.expm1(r[1] * l1p);
  return Math.exp((r[0] - 1) * l1p) - (r[1] === Infinity ? 0 : Math.exp(r[1] * l1p));
}

// ---------------------------------------------------------------- binomial

def("binomPdf");
def("binomCdf");
def("invBinom");
def("invBinomN");

function binomParams(n: number, p: number, name: string) {
  checkCount(n, name);
  checkProb(p, name);
}

register(["binomPdf"], (args, env) => {
  const u = "binomPdf(n, p[, x])";
  const a = evalArgs(args, env, 2, 3, u);
  if (a.length === 2) {
    const n = scalar(a[0], u),
      p = scalar(a[1], u);
    binomParams(n, p, "binomPdf");
    return listOf(Array.from({ length: n + 1 }, (_, x) => binomPmf(n, p, x)));
  }
  return broadcast(a, (n, p, x) => {
    binomParams(n, p, "binomPdf");
    return binomPmf(n, p, x);
  });
});

register(["binomCdf"], (args, env) => {
  const u = "binomCdf(n, p[, lower], upper)";
  const a = evalArgs(args, env, 2, 4, u);
  if (a.length === 2) {
    const n = scalar(a[0], u),
      p = scalar(a[1], u);
    binomParams(n, p, "binomCdf");
    let s = 0;
    return listOf(Array.from({ length: n + 1 }, (_, x) => Math.min(1, (s += binomPmf(n, p, x)))));
  }
  const full = a.length === 3 ? [a[0], a[1], 0, a[2]] : a;
  return broadcast(full, (n, p, lo, hi) => {
    binomParams(n, p, "binomCdf");
    return binomBetween(n, p, lo, hi);
  });
});

/** Relative tolerance for comparing a cumulative probability with the requested one: scaled to the probability, so
 * a far-tail request (1e-13) is not swamped by rounding slack. */
const PTOL = 1e-12;

register(["invBinom"], (args, env) =>
  broadcast(evalArgs(args, env, 3, 3, "invBinom(cumulativeProb, n, p)"), (c, n, p) => {
    checkProb(c, "invBinom");
    binomParams(n, p, "invBinom");
    // Smallest x with P(X ≤ x) ≥ c: binary search on the monotone CDF.
    let lo = 0,
      hi = n;
    while (lo < hi) {
      const m = Math.floor((lo + hi) / 2);
      if (binomTails(n, p, m)[0] >= c * (1 - PTOL)) hi = m;
      else lo = m + 1;
    }
    return lo;
  }),
);

register(["invBinomN"], (args, env) =>
  broadcast(evalArgs(args, env, 3, 3, "invBinomN(cumulativeProb, p, x)"), (c, p, x) => {
    checkArea(c, "invBinomN");
    domain(p > 0 && p < 1, "invBinomN");
    checkCount(x, "invBinomN");
    // Smallest n ≥ x with P(X ≤ x) ≤ c; the CDF decreases as n grows.
    const ok = (n: number) => binomTails(n, p, x)[0] <= c * (1 + PTOL);
    let lo = x,
      hi = Math.max(x, 1);
    while (!ok(hi)) {
      lo = hi + 1;
      hi *= 2;
      if (hi > 1e15) throw new EvalError("Domain error in invBinomN");
    }
    while (lo < hi) {
      const m = Math.floor((lo + hi) / 2);
      if (ok(m)) hi = m;
      else lo = m + 1;
    }
    return lo;
  }),
);

// ---------------------------------------------------------------- Poisson

def("poissPdf");
def("poissCdf");

const checkLambda = (l: number, name: string) => domain(l >= 0 && Number.isFinite(l), name);

register(["poissPdf"], (args, env) =>
  broadcast(evalArgs(args, env, 2, 2, "poissPdf(λ, x)"), (lam, x) => {
    checkLambda(lam, "poissPdf");
    return poissPmf(lam, x);
  }),
);

register(["poissCdf"], (args, env) => {
  const a = evalArgs(args, env, 2, 3, "poissCdf(λ[, lower], upper)");
  const full = a.length === 2 ? [a[0], 0, a[1]] : a;
  return broadcast(full, (lam, lo, hi) => {
    checkLambda(lam, "poissCdf");
    return poissBetween(lam, lo, hi);
  });
});

// ---------------------------------------------------------------- geometric

def("geomPdf");
def("geomCdf");

const checkGeomP = (p: number, name: string) => domain(p > 0 && p <= 1, name);

register(["geomPdf"], (args, env) =>
  broadcast(evalArgs(args, env, 2, 2, "geomPdf(p, x)"), (p, x) => {
    checkGeomP(p, "geomPdf");
    if (!Number.isInteger(x) || x < 1) return 0;
    if (x === 1) return p;
    return p * Math.exp((x - 1) * Math.log1p(-p));
  }),
);

register(["geomCdf"], (args, env) => {
  const a = evalArgs(args, env, 2, 3, "geomCdf(p[, lower], upper)");
  const full = a.length === 2 ? [a[0], 1, a[1]] : a;
  return broadcast(full, (p, lo, hi) => {
    checkGeomP(p, "geomCdf");
    return geomBetween(p, lo, hi);
  });
});
