# Unit CAS Changelog

## [Windows Support, Matrices and More CAS Functions] - {PR_MERGE_DATE}

- Windows support (shortcuts use `Ctrl+Shift` in place of `⌘⇧`)
- Angle Mode action menu (`⌘⇧A`) listing every mode, available on every item
- TI-Nspire CAS functions: `Define`, `Ans`, complex numbers, polynomial algebra and factoring, limits, Taylor series,
  antiderivatives, `deSolve`, `cSolve` and probability distributions
- Matrices: `[[1,2][3,4]]`, `[1,2;3,4]` and LaTeX `pmatrix`/`bmatrix`, with products, inverses, powers, transpose, dot
  operators and indexing; `det`, `rref`, `eigVl`, `eigVc`, `LU`, `QR`, `simult`, `charPoly` and the other Nspire
  matrix functions; matrices with unknowns and matrix equations; `euler`/`rk23` return matrices
- Store values with unknowns (`a:=x+1`, `M:=[[a,b][c,d]]`); they take a value once their unknowns have one
- Math preview upgraded to MathJax 4, with transposes (`A^{\mathsf{T}}`), litres (`\ell`) and letters like `Å` rendered

## [Initial Version] - 2026-12-02

- Calculate: evaluate expressions with units, conversions and `solve()`, typed or pasted as LaTeX or TI-Nspire text
- Copy results and inputs as LaTeX or TI-Nspire, with a MathJax-rendered preview
- Store variables and functions, and reuse past calculations from history
- Browse Units: every unit and physical constant with its Nspire name, LaTeX form and SI factor
