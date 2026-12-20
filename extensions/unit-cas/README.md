# Unit CAS

A Raycast calculator that uses the **TI-Nspire unit system** and **solve functions**, and reads and writes both
**LaTeX** and **TI-Nspire** text, so you can move a calculation between a LaTeX document and an Nspire without retyping it.

## Commands

- **Calculate**: type or paste into the search bar. The detail pane shows the typeset result (rendered locally with MathJax)
  and the LaTeX / Nspire text of the input and result.
  - The **Angle Mode** action menu (`⇧⌘A`) lists Radian / Degree / Gradian with the active one checked; on macOS the
    search-bar dropdown switches it too.
  - `↵` copies the result in your primary format (preference), `⌘↵` the other format.
  - `⇧⌘L` / `⇧⌘N` copy the _input_ translated to LaTeX / Nspire. `⇧⌘E` copies `input = result` as LaTeX.
  - On a history item, `↵` loads the whole calculation back into the search bar and `⌘↵` copies the result.
  - Results with units list conversions for the same dimension (like the Nspire's ► menu).
  - `a:=5_m`, `5_m→a` or `f(x):=x^2-3` show a **Store** action. Stored definitions persist and appear when the input is empty.
  - On Windows, use `Ctrl` in place of `⌘` (`Ctrl+Shift+A`, `Ctrl+Shift+L`, …).
- **Browse Units**: every unit and constant with its Nspire name, LaTeX form and SI factor.

## Input

Both syntaxes are detected automatically (LaTeX is recognized by `\commands`, `^{…}`, `_{…}`).

|            | TI-Nspire text                                             | LaTeX                                                                                                               |
| ---------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Units      | `5_km/(2_hr)`, `5.*_m`, `_°C`, `_Ω`, `_μF`                 | `5\,\mathrm{km/h}`, `\text{kg\,m^{2}}`, `25^{\circ}\mathrm{C}`, `\SI{5}{\kilo\meter\per\hour}`, `\qty{9.81}{m/s^2}` |
| Conversion | `3_km►_mi`, `3_km@>_mi`, `▶`                               | `3\,\mathrm{km}\blacktriangleright\mathrm{mi}`                                                                      |
| Solve      | `solve(x^2-4=0,x)`, `nSolve(cos(x)=x,x)`, `zeros(x^2-2,x)` | `\operatorname{solve}\left(x^{2}=4,x\right)` or just `x^{2}=4`                                                      |
| Conditions | `solve(F=m*a,a)\|F=10_N and m=2_kg`, `\|x>0`               | `\mid`, `\text{ and }`, `\land`                                                                                     |
| Systems    | `solve(x+y=3 and x-y=1,{x,y})`                             | `\begin{cases}x+y=3\\x-y=1\end{cases}`                                                                              |
| Other      | `√(`, `sin⁻¹(`, `ℯ`, `π`, `x²`, `10⁻³`, `ᴇ`                | `\frac`, `\sqrt[n]{}`, `\log_{b}`, `\left\|x\right\|`, `\binom`, `1{,}5`, `3\cdot 10^{8}`                           |

An equation containing unknowns is solved automatically (`x^2-5x+6=0` → `x=2 or x=3`).
In LaTeX, adjacent letters multiply (`xy`); in Nspire text they form one name, as on the calculator.

## Units (Nspire semantics)

- Results are shown in SI base units or the matching derived unit (`_N`, `_J`, `_W`, `_Pa`, `_V`, `_Ω`, …), e.g.
  `5_N*2_m` → `10*_J`, `_Na*_k` → `8.31446*_J/(_K*_mol)`. Use `►` to pick a unit.
- A plain temperature is absolute: `20_°C` → `293.15*_K`, `100_°C►_°F` → `212*_°F` (unlike the Nspire, where `►`
  converts differences). Inside larger expressions temperatures are differences (`20_°C+5_°C` → `25*_K`);
  `tmpCnv(100_°C,_°F)` always converts absolute temperatures and `ΔtmpCnv(100_°C,_°F)` differences (`180*_°F`).
- Nspire constants: `_c _g _Gc _h _k _Na _q _Me _Mp _Mn _Rc _Rb _Rdb _Vm _ε0 _μ0 _σ _φ0 _μb _Cc` (CODATA 2018 values).
- Any SI prefix works on SI units (`_kN`, `_GHz`, `_mbar`); `_gm` is gram, since `_g` is gravity on the Nspire.
- `solve` infers the units of the unknown: `solve(x*2_s=10_m,x)` → `x=5*_m/_s`.

## Solve

- Polynomials and rational equations are solved exactly: rational roots, `√` forms from quadratics and biquadratics
  (`x=(-1+√(5))/2`); other roots are decimals. Simple decimal results are recognized as `π/6`, `√(2)/2`, `ln(2)`, `root(2,3)`.
- Periodic equations return the general solution with `n1`: `solve(sin(x)=1/2,x)` → `x=π/6+2*π*n1 or x=5*π/6+2*π*n1`.
  Add bounds to list values instead: `solve(sin(x)=1/2,x)|0<x<π`.
- Inequalities (single variable): `solve(x^2>4,x)` → `x<-2 or x>2`.
- Linear systems are solved exactly (underdetermined ones use `c1, c2…`); nonlinear systems numerically.
- `nSolve(eq,x)`, `nSolve(eq,x=guess)`, `nSolve(eq,x,lower,upper)` return one decimal solution.
- With other unknown letters the equation is solved symbolically, variable on the left:
  `solve(f=m/a,m)` → `m=a*f`, `solve(a*x^2+b*x+c=0,x)` → the quadratic formula,
  `solve(x+y=a and x-y=b,{x,y})` → `x=(a+b)/2 and y=(a-b)/2`.
- Systems: `solve(system(x=y*2,y=x+2),x,y)`, `solve(x+y=3 and x-y=1,{x,y})` or LaTeX `\begin{cases}…\end{cases}`.

## Other functions

- Definitions: `f(x):=x^2`, `Define f(x)=x^2`, `Define a=5`, `5→a`; `Ans` is the previous result. Values with
  unknowns are stored too (`a:=x+1`, `M:=[[a,b][c,d]]`) and take a value once their unknowns have one.
- Algebra: expressions with unknowns simplify (`a+a` → `2*a`, `(a^2-b^2)/(a-b)` → `a+b`), `expand()`,
  `factor()` (`factor(x^2-1)` → `(x-1)*(x+1)`, over the reals with a variable: `factor(x^2-3,x)`), `cFactor()`,
  `propFrac`, `comDenom`, `getNum`/`getDenom`, `completeSquare`, `polyCoeffs`, `polyDegree`, `polyEval`,
  `polyQuotient`, `polyRemainder`, `polyGcd`, `polyRoots`, `cPolyRoots`, `randPoly`, `approxRational`,
  `tExpand`, `tCollect`, `|x=a+1` substitution.
- Complex numbers: `2+3*i`, `abs`, `real`, `imag`, `conj`, `angle`; as in the Nspire's Real mode, complex results appear
  when the input uses `i` (`√(-4)` alone is an error, `cSolve(x^2=-1,x)` → `x=-i or x=i`).
- Calculus: `d(expr,x[,n])` (symbolic; `\frac{d}{dx}`), `∫(expr,x)` (antiderivatives) and `∫(expr,x,a,b)` (exact when
  possible, else numeric; `\int … dx`), `nDeriv(expr,x=a)`, `nInt(expr,x,a,b)`, `limit(expr,x,a[,±1])` (`\lim_{x\to a}`),
  `taylor`, `series`, `dominantTerm`, `arcLen`, `avgRC`, `centralDiff`, `impDif`, `tangentLine`, `normalLine`,
  `domain`, `piecewise`, `fMin` / `fMax`, `nfMin` / `nfMax`, `euler` / `rk23` (tables as matrices: t, then y),
  `sum`/`Σ(expr,k,a,b)` (`\sum_{k=a}^{b}`), `product`, `seq`.
- Solving: `linSolve`, `cSolve`, `cZeros`, and `deSolve` for first-order linear or separable equations and
  second-order linear equations with constant coefficients, with initial conditions:
  `deSolve(y''+y=0 and y(0)=1 and y'(0)=0,x,y)` → `y=cos(x)`.
- Distributions: `normPdf`, `normCdf`, `invNorm`, `tPdf`, `tCdf`, `invt`, `χ2Pdf`, `χ2Cdf`, `invχ2`, `FPdf`, `FCdf`, `invF`,
  `binomPdf`, `binomCdf`, `invBinom`, `invBinomN`, `poissPdf`, `poissCdf`, `geomPdf`, `geomCdf`.
- Vectors: `dotP`, `crossP`, `norm`, `unitV` on `[1,2,3]` (a row), `[[1][2][3]]` (a column), `{1,2,3}` or LaTeX
  `pmatrix`; results keep the shape of the first vector.
- Lists and statistics: `mean`, `median`, `stDevSamp`, `stDevPop`, `varSamp`, `varPop`, `cumSum`, `dim`, `SortA`, `SortD`,
  `augment`, `min`, `max`; integers: `gcd`, `lcm`, `mod`, `intDiv`, `isPrime`, `nCr`, `nPr`, `getNum`, `getDenom`; `when`.

## Matrices

- Written as `[[1,2][3,4]]`, `[[1,2],[3,4]]` or `[1,2;3,4]`, or in LaTeX with `pmatrix`/`bmatrix` (`vmatrix` is the
  determinant). `[1,2,3]` is a row vector and `[[1][2][3]]` a column vector. Results are shown as `[[1,2][3,4]]` and
  `\begin{bmatrix}…\end{bmatrix}`. Elements can be exact fractions, decimals, quantities with units, complex numbers
  or expressions with unknowns.
- Arithmetic as on the Nspire: `A*B` is the matrix product, `A^-1` the inverse, `A^n` a power, `Aᵀ` (`A@t`, LaTeX
  `A^{T}`, `A^{\mathsf{T}}`, `A^\top`) the transpose. A number added to a square matrix goes on the diagonal
  (`A+1` is `A+I`); the dot operators `.+ .- .* ./ .^` work on each element. `m[2,1]` is an element, `m[2]` a row.
- Matrices with unknowns simplify: `det([[a,b][c,d]])` → `a*d-b*c`, `[[a,b][c,d]]^-1`, `d([[x^2,x]],x)`, `∫`,
  `factor` on each element; a matrix equation is solved as a system: `[[1,2][3,4]]*[[x][y]]=[[5][6]]` → `x=-4 and y=9/2`.
- Functions: `det`, `identity`, `newMat`, `randMat`, `diag`, `trace`, `rowDim`, `colDim`, `rowNorm`, `colNorm`, `norm`
  (Frobenius), `ref`, `rref`, `rowAdd`, `rowSwap`, `mRow`, `mRowAdd`, `subMat`, `augment`, `colAugment`, `list►mat`,
  `mat►list`, `constructMat`, `simult`, `charPoly`, `eigVl`, `eigVc`, `corrMat`, and the commands
  `LU m,l,u,p` (`l·u = p·m`) and `QR m,q,r`, which store their results.
- `sum`, `product`, `mean`, `median`, `max`, `min`, `cumulativeSum`, `stDevSamp`, `stDevPop`, `varSamp`, `varPop` work
  on each column and return a row; `dim(m)` is `{rows,columns}`.
- `e^A`, `√(A)`, `ln(A)`, `sin(A)`, `cos(A)`, `tan(A)`, `sinh(A)`, `cosh(A)`, `tanh(A)` and `A^(1/2)` of a square
  matrix are matrix functions, not the function of each element (as on the Nspire); other functions (`abs`, `round`,
  `approx`, …) apply to each element.

## Number display

Like the Nspire's Float mode, numbers longer than the display digits switch to scientific notation:
`2^100` → `1.26765ᴇ30`, `_c` → `2.99792ᴇ8*_m/_s`. Exact mode keeps every digit.

## Modes (preferences)

The angle mode can also be switched while calculating, from the **Angle Mode** action menu (`⇧⌘A`, or `Ctrl+Shift+A`
on Windows) or, on macOS, the dropdown in the search bar. The choice is remembered; results that use trig functions show the active mode.
Angle units always win over the mode: `sin(30_°)` is ½ in any mode.

Calculation mode (Auto / Exact / Approximate), default angle mode (Radian / Degree / Gradian), Float 4–12 display digits,
primary copy format, ASCII Nspire export (`@>`, `sqrt(`, `<=`, `pi`) and math preview.

## Not yet supported

Symbolic solving of equations that are neither polynomial (degree ≤ 2 in the unknown) nor solvable by isolating a
single occurrence, nonlinear symbolic systems, matrix functions of matrices with unknowns, strings, statistics commands that store
`stat.results`, finance functions, programs, the `►` conversions other than units, and custom unit definitions.
TI-Nspire functions that aren't implemented are reported as unsupported rather than read as multiplication.
