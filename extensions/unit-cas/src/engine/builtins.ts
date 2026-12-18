import { DIST_FUNCS } from "./distributions";

// Built-in function names. AST call nodes use the lowercase canonical key.

export const FUNCS: Record<string, { nspire: string; tex?: string; arity?: [number, number] }> = {
  sin: { nspire: "sin", tex: "\\sin" },
  cos: { nspire: "cos", tex: "\\cos" },
  tan: { nspire: "tan", tex: "\\tan" },
  sec: { nspire: "sec", tex: "\\sec" },
  csc: { nspire: "csc", tex: "\\csc" },
  cot: { nspire: "cot", tex: "\\cot" },
  arcsin: { nspire: "sin⁻¹", tex: "\\arcsin" },
  arccos: { nspire: "cos⁻¹", tex: "\\arccos" },
  arctan: { nspire: "tan⁻¹", tex: "\\arctan" },
  arcsec: { nspire: "sec⁻¹", tex: "\\operatorname{arcsec}" },
  arccsc: { nspire: "csc⁻¹", tex: "\\operatorname{arccsc}" },
  arccot: { nspire: "cot⁻¹", tex: "\\operatorname{arccot}" },
  sinh: { nspire: "sinh", tex: "\\sinh" },
  cosh: { nspire: "cosh", tex: "\\cosh" },
  tanh: { nspire: "tanh", tex: "\\tanh" },
  sech: { nspire: "sech", tex: "\\operatorname{sech}" },
  csch: { nspire: "csch", tex: "\\operatorname{csch}" },
  coth: { nspire: "coth", tex: "\\coth" },
  arcsech: { nspire: "sech⁻¹", tex: "\\operatorname{arsech}" },
  arccsch: { nspire: "csch⁻¹", tex: "\\operatorname{arcsch}" },
  arccoth: { nspire: "coth⁻¹", tex: "\\operatorname{arcoth}" },
  arcsinh: { nspire: "sinh⁻¹", tex: "\\operatorname{arsinh}" },
  arccosh: { nspire: "cosh⁻¹", tex: "\\operatorname{arcosh}" },
  arctanh: { nspire: "tanh⁻¹", tex: "\\operatorname{artanh}" },
  ln: { nspire: "ln", tex: "\\ln" },
  log: { nspire: "log", tex: "\\log" },
  exp: { nspire: "exp", tex: "\\exp" },
  sqrt: { nspire: "√" },
  root: { nspire: "root" },
  abs: { nspire: "abs" },
  floor: { nspire: "floor", tex: "\\operatorname{floor}" },
  ceiling: { nspire: "ceiling", tex: "\\operatorname{ceiling}" },
  round: { nspire: "round", tex: "\\operatorname{round}" },
  ipart: { nspire: "iPart", tex: "\\operatorname{iPart}" },
  fpart: { nspire: "fPart", tex: "\\operatorname{fPart}" },
  mod: { nspire: "mod", tex: "\\operatorname{mod}" },
  remain: { nspire: "remain", tex: "\\operatorname{remain}" },
  gcd: { nspire: "gcd", tex: "\\gcd" },
  lcm: { nspire: "lcm", tex: "\\operatorname{lcm}" },
  min: { nspire: "min", tex: "\\min" },
  max: { nspire: "max", tex: "\\max" },
  ncr: { nspire: "nCr", tex: "\\operatorname{nCr}" },
  npr: { nspire: "nPr", tex: "\\operatorname{nPr}" },
  sign: { nspire: "sign", tex: "\\operatorname{sign}" },
  real: { nspire: "real", tex: "\\operatorname{real}" },
  imag: { nspire: "imag", tex: "\\operatorname{imag}" },
  conj: { nspire: "conj", tex: "\\operatorname{conj}" },
  angle: { nspire: "angle", tex: "\\operatorname{angle}" },
  approx: { nspire: "approx", tex: "\\operatorname{approx}" },
  exact: { nspire: "exact", tex: "\\operatorname{exact}" },
  sum: { nspire: "sum", tex: "\\operatorname{sum}" },
  mean: { nspire: "mean", tex: "\\operatorname{mean}" },
  solve: { nspire: "solve", tex: "\\operatorname{solve}" },
  csolve: { nspire: "cSolve", tex: "\\operatorname{cSolve}" },
  nsolve: { nspire: "nSolve", tex: "\\operatorname{nSolve}" },
  zeros: { nspire: "zeros", tex: "\\operatorname{zeros}" },
  tmpcnv: { nspire: "tmpCnv", tex: "\\operatorname{tmpCnv}" },
  system: { nspire: "system" },
  dotp: { nspire: "dotP", tex: "\\operatorname{dotP}" },
  crossp: { nspire: "crossP", tex: "\\operatorname{crossP}" },
  norm: { nspire: "norm", tex: "\\operatorname{norm}" },
  unitv: { nspire: "unitV", tex: "\\operatorname{unitV}" },
  median: { nspire: "median", tex: "\\operatorname{median}" },
  stdevsamp: { nspire: "stDevSamp", tex: "\\operatorname{stDevSamp}" },
  stdevpop: { nspire: "stDevPop", tex: "\\operatorname{stDevPop}" },
  varsamp: { nspire: "varSamp", tex: "\\operatorname{varSamp}" },
  varpop: { nspire: "varPop", tex: "\\operatorname{varPop}" },
  product: { nspire: "product", tex: "\\operatorname{product}" },
  cumsum: { nspire: "cumSum", tex: "\\operatorname{cumSum}" },
  dim: { nspire: "dim", tex: "\\operatorname{dim}" },
  sorta: { nspire: "SortA", tex: "\\operatorname{SortA}" },
  sortd: { nspire: "SortD", tex: "\\operatorname{SortD}" },
  augment: { nspire: "augment", tex: "\\operatorname{augment}" },
  seq: { nspire: "seq", tex: "\\operatorname{seq}" },
  when: { nspire: "when", tex: "\\operatorname{when}" },
  isprime: { nspire: "isPrime", tex: "\\operatorname{isPrime}" },
  intdiv: { nspire: "intDiv", tex: "\\operatorname{intDiv}" },
  getnum: { nspire: "getNum", tex: "\\operatorname{getNum}" },
  getdenom: { nspire: "getDenom", tex: "\\operatorname{getDenom}" },
  factor: { nspire: "factor", tex: "\\operatorname{factor}" },
  expand: { nspire: "expand", tex: "\\operatorname{expand}" },
  d: { nspire: "d" },
  nderiv: { nspire: "nDeriv", tex: "\\operatorname{nDeriv}" },
  nint: { nspire: "nInt" },
  integral: { nspire: "∫" },
  fmin: { nspire: "fMin", tex: "\\operatorname{fMin}" },
  fmax: { nspire: "fMax", tex: "\\operatorname{fMax}" },
  δtmpcnv: { nspire: "ΔtmpCnv", tex: "\\operatorname{\\Delta tmpCnv}" },
  polycoeffs: { nspire: "polyCoeffs", tex: "\\operatorname{polyCoeffs}" },
  polydegree: { nspire: "polyDegree", tex: "\\operatorname{polyDegree}" },
  polyeval: { nspire: "polyEval", tex: "\\operatorname{polyEval}" },
  polyquotient: { nspire: "polyQuotient", tex: "\\operatorname{polyQuotient}" },
  polyremainder: { nspire: "polyRemainder", tex: "\\operatorname{polyRemainder}" },
  polygcd: { nspire: "polyGcd", tex: "\\operatorname{polyGcd}" },
  polyroots: { nspire: "polyRoots", tex: "\\operatorname{polyRoots}" },
  cpolyroots: { nspire: "cPolyRoots", tex: "\\operatorname{cPolyRoots}" },
  comdenom: { nspire: "comDenom", tex: "\\operatorname{comDenom}" },
  propfrac: { nspire: "propFrac", tex: "\\operatorname{propFrac}" },
  cfactor: { nspire: "cFactor", tex: "\\operatorname{cFactor}" },
  completesquare: { nspire: "completeSquare", tex: "\\operatorname{completeSquare}" },
  approxrational: { nspire: "approxRational", tex: "\\operatorname{approxRational}" },
  randpoly: { nspire: "randPoly", tex: "\\operatorname{randPoly}" },
  texpand: { nspire: "tExpand", tex: "\\operatorname{tExpand}" },
  tcollect: { nspire: "tCollect", tex: "\\operatorname{tCollect}" },
  dominantterm: { nspire: "dominantTerm", tex: "\\operatorname{dominantTerm}" },
  limit: { nspire: "limit", tex: "\\operatorname{limit}" },
  taylor: { nspire: "taylor", tex: "\\operatorname{taylor}" },
  series: { nspire: "series", tex: "\\operatorname{series}" },
  arclen: { nspire: "arcLen", tex: "\\operatorname{arcLen}" },
  avgrc: { nspire: "avgRC", tex: "\\operatorname{avgRC}" },
  centraldiff: { nspire: "centralDiff", tex: "\\operatorname{centralDiff}" },
  impdif: { nspire: "impDif", tex: "\\operatorname{impDif}" },
  tangentline: { nspire: "tangentLine", tex: "\\operatorname{tangentLine}" },
  normalline: { nspire: "normalLine", tex: "\\operatorname{normalLine}" },
  nfmin: { nspire: "nfMin", tex: "\\operatorname{nfMin}" },
  nfmax: { nspire: "nfMax", tex: "\\operatorname{nfMax}" },
  domain: { nspire: "domain", tex: "\\operatorname{domain}" },
  piecewise: { nspire: "piecewise", tex: "\\operatorname{piecewise}" },
  euler: { nspire: "euler", tex: "\\operatorname{euler}" },
  rk23: { nspire: "rk23", tex: "\\operatorname{rk23}" },
  desolve: { nspire: "deSolve", tex: "\\operatorname{deSolve}" },
  linsolve: { nspire: "linSolve", tex: "\\operatorname{linSolve}" },
  czeros: { nspire: "cZeros", tex: "\\operatorname{cZeros}" },
  // Matrices
  det: { nspire: "det", tex: "\\det" },
  identity: { nspire: "identity", tex: "\\operatorname{identity}" },
  newmat: { nspire: "newMat", tex: "\\operatorname{newMat}" },
  newlist: { nspire: "newList", tex: "\\operatorname{newList}" },
  randmat: { nspire: "randMat", tex: "\\operatorname{randMat}" },
  diag: { nspire: "diag", tex: "\\operatorname{diag}" },
  trace: { nspire: "trace", tex: "\\operatorname{trace}" },
  transpose: { nspire: "transpose", tex: "\\operatorname{transpose}" },
  rowdim: { nspire: "rowDim", tex: "\\operatorname{rowDim}" },
  coldim: { nspire: "colDim", tex: "\\operatorname{colDim}" },
  rownorm: { nspire: "rowNorm", tex: "\\operatorname{rowNorm}" },
  colnorm: { nspire: "colNorm", tex: "\\operatorname{colNorm}" },
  ref: { nspire: "ref", tex: "\\operatorname{ref}" },
  rref: { nspire: "rref", tex: "\\operatorname{rref}" },
  rowadd: { nspire: "rowAdd", tex: "\\operatorname{rowAdd}" },
  rowswap: { nspire: "rowSwap", tex: "\\operatorname{rowSwap}" },
  mrow: { nspire: "mRow", tex: "\\operatorname{mRow}" },
  mrowadd: { nspire: "mRowAdd", tex: "\\operatorname{mRowAdd}" },
  submat: { nspire: "subMat", tex: "\\operatorname{subMat}" },
  colaugment: { nspire: "colAugment", tex: "\\operatorname{colAugment}" },
  "list►mat": { nspire: "list►mat", tex: "\\operatorname{list►mat}" },
  "mat►list": { nspire: "mat►list", tex: "\\operatorname{mat►list}" },
  constructmat: { nspire: "constructMat", tex: "\\operatorname{constructMat}" },
  eigvl: { nspire: "eigVl", tex: "\\operatorname{eigVl}" },
  eigvc: { nspire: "eigVc", tex: "\\operatorname{eigVc}" },
  simult: { nspire: "simult", tex: "\\operatorname{simult}" },
  charpoly: { nspire: "charPoly", tex: "\\operatorname{charPoly}" },
  corrmat: { nspire: "corrMat", tex: "\\operatorname{corrMat}" },
  ...DIST_FUNCS,
};

const ALIASES: Record<string, string> = {
  asin: "arcsin",
  acos: "arccos",
  atan: "arctan",
  asinh: "arcsinh",
  acosh: "arccosh",
  atanh: "arctanh",
  asec: "arcsec",
  acsc: "arccsc",
  acot: "arccot",
  arcsech: "arcsech",
  asech: "arcsech",
  acsch: "arccsch",
  acoth: "arccoth",
  arsech: "arcsech",
  arcsch: "arccsch",
  arcoth: "arccoth",
  arsinh: "arcsinh",
  arcosh: "arccosh",
  artanh: "arctanh",
  ceil: "ceiling",
  int: "floor",
  signum: "sign",
  deltatmpcnv: "δtmpcnv",
  "∆tmpcnv": "δtmpcnv",
  cbrt: "cbrt",
  nroot: "root",
  lg: "log",
  binom: "ncr",
  derivative: "d",
  nderivative: "nderiv",
  cumulativesum: "cumsum",
  iffn: "when",
  lim: "limit",
  tr: "trace",
  list2mat: "list►mat",
  mat2list: "mat►list",
  "∫": "integral",
};

export function canonicalFunc(name: string): string | undefined {
  if (name === "Σ") return "sum";
  if (name === "Π") return "product";
  const k = name.toLowerCase().replace(/^Δ/i, "δ");
  if (k in FUNCS) return k;
  if (k in ALIASES) return ALIASES[k] === "cbrt" ? "cbrt" : ALIASES[k];
  // "sin⁻¹" style inverse names
  const inv = /^(sin|cos|tan|sec|csc|cot|sinh|cosh|tanh|sech|csch|coth)⁻¹$/.exec(k);
  if (inv) return "arc" + inv[1];
  return undefined;
}

export const SOLVE_FUNCS = new Set(["solve", "csolve", "nsolve", "zeros"]);

/**
 * TI-Nspire catalog functions this engine doesn't implement. Written as name(…) they are reported as unsupported
 * instead of being read as a variable times a bracket (propFrac(7/3) would otherwise give 7·propFrac/3).
 */
export const UNSUPPORTED_FUNCS = new Set(
  (
    "amortTbl bal char count countIf dbd delVoid " +
    "eff expr exp►list format freqTable►list frequency getKey getLangInfo " +
    "getLockInfo getMode getPlatform getType getVarInfo inString interpolate irr isVoid left " +
    "libShortcut mid mirr nom npv ord P►Rx P►Ry rand " +
    "randBin randInt randNorm randSamp right rotate R►Pr " +
    "R►Pθ seqGen seqn setMode shift string sumIf tvmFV tvmI tvmN tvmPmt tvmPV " +
    "warnCodes ΔList ΣInt ΣPrn"
  )
    .split(" ")
    .map((n) => n.toLowerCase()),
);

/** TI-Nspire statement commands (no brackets) this engine doesn't run: programs, statistics, drawing, variables. */
export const UNSUPPORTED_COMMANDS = new Set(
  (
    "ANOVA ANOVA2way Clear ClearAZ ClrErr CopyVar CubicReg Cycle DelVar Disp DispAt DrawArc DrawCircle DrawLine " +
    "DrawPoly DrawRect DrawText Else ElseIf EndFor EndFunc EndIf EndLoop EndPrgm EndTry EndWhile Exit ExpReg Fill " +
    "FillArc FillCircle FillPoly FillRect FiveNumSummary For FTest_2Samp Func Goto If Lbl LinRegBx LinRegMx " +
    "LinRegtIntervals LinRegtTest LnReg Local Lock Logistic LogisticD Loop MedMed MultReg MultRegIntervals " +
    "MultRegTests OneVar PaintBuffer PassErr PlotXY PowerReg Prgm QuadReg QuartReg RandSeed RefreshProbeVars " +
    "Request RequestStr Return SetColor SetPen SetWindow SinReg SortA SortD Stop Text tInterval tInterval_2Samp Try " +
    "tTest tTest_2Samp TwoVar unLock UseBuffer Wait While zInterval zInterval_1Prop zInterval_2Prop zInterval_2Samp " +
    "zTest zTest_1Prop zTest_2Prop zTest_2Samp χ22way χ2GOF"
  )
    .split(" ")
    .map((n) => n.toLowerCase()),
);
