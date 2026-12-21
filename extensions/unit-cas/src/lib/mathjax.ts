import { mathjax } from "@mathjax/src/js/mathjax.js";
import { TeX } from "@mathjax/src/js/input/tex.js";
import { SVG } from "@mathjax/src/js/output/svg.js";
import { liteAdaptor } from "@mathjax/src/js/adaptors/liteAdaptor.js";
import { RegisterHTMLHandler } from "@mathjax/src/js/handlers/html.js";
import "@mathjax/src/js/input/tex/base/BaseConfiguration.js";
import "@mathjax/src/js/input/tex/ams/AmsConfiguration.js";
import { MathJaxNewcmFont } from "@mathjax/mathjax-newcm-font/js/svg.js";
// MathJax 4 keeps rarer characters in font files it loads on first use, which needs a promise and so fails in the
// synchronous convert() below (the math then doesn't render). These are the ones the calculator's LaTeX uses:
// sans-serif for the transpose mark A^{\mathsf{T}}, script for \ell and latin-i for \mathring{A} (Å). They are bundled
// here and set up before the first conversion.
import "@mathjax/mathjax-newcm-font/js/svg/dynamic/sans-serif.js";
import "@mathjax/mathjax-newcm-font/js/svg/dynamic/script.js";
import "@mathjax/mathjax-newcm-font/js/svg/dynamic/latin-i.js";

const BUNDLED_FONT_FILES = ["sans-serif", "script", "latin-i"];

/** Reads the font's table of on-demand files, which MathJax keeps protected. */
class FontFiles extends MathJaxNewcmFont {
  static get(name: string) {
    return this.dynamicFiles[name];
  }
}

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
const svgOutput = new SVG({ fontCache: "none" });
for (const name of BUNDLED_FONT_FILES) {
  const file = FontFiles.get(name);
  // Marks the file as loaded, so MathJax never tries to fetch it.
  file.promise = Promise.resolve();
  file.setup(svgOutput.font);
}
const doc = mathjax.document("", {
  InputJax: new TeX({ packages: ["base", "ams"] }),
  OutputJax: svgOutput,
});

const EX_PX = 9;

/** Typesets LaTeX to a standalone SVG string with pixel dimensions and a fixed text color. */
export function texToSvg(tex: string, color: string, scale = 1.35): string {
  const node = doc.convert(tex, { display: true, em: 16, ex: 8, containerWidth: 2000 });
  let svg = adaptor.innerHTML(node);
  if (/data-mjx-error|merror/.test(svg)) throw new Error("Invalid LaTeX");
  svg = svg.replace(
    /(width|height)="([\d.]+)ex"/g,
    (_m, attr, v) => `${attr}="${(parseFloat(v) * EX_PX * scale).toFixed(1)}"`,
  );
  svg = svg.replace(/style="[^"]*"/, "");
  svg = svg.replace(/currentColor/g, color);
  if (!svg.includes("xmlns=")) svg = svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  return svg;
}
