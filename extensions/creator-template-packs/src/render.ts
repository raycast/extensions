// Pure rendering helpers for DanielVerse Creator Template Packs.
// No vscode imports here so this module can be unit-tested with plain Node.

export interface TemplateFields {
  title: string;
  body: string;
  accent: string;
  items?: string[];
  labels?: string[];
  numbers?: number[];
  unit?: string;
  url?: string;
  source?: string;
  highlight?: string;
  leftTitle?: string;
  leftBody?: string;
  rightTitle?: string;
  rightBody?: string;
  percent?: number;
}

export interface CreatorTemplate {
  id: string;
  pack: string;
  category: string;
  type: string;
  name: string;
  description: string;
  animation: string;
  fields: TemplateFields;
}

export const ALLOWED_ACCENTS = ["#f59e0b", "#ef4444", "#3b82f6", "#22c55e", "#a855f7", "#ec4899", "#06b6d4", "#eab308"];

export const ALLOWED_ANIMATIONS = ["pop", "fade", "slide", "zoom", "rise", "whip", "draw", "grow", "none"];

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function safeAccent(accent: string | undefined): string {
  return accent && ALLOWED_ACCENTS.includes(accent) ? accent : "#f59e0b";
}

export function safeAnimation(animation: string | undefined): string {
  return animation && ALLOWED_ANIMATIONS.includes(animation) ? animation : "fade";
}

function chartBars(t: CreatorTemplate): string {
  const labels = t.fields.labels ?? [];
  const numbers = t.fields.numbers ?? [];
  const unit = t.fields.unit ?? "";
  const max = Math.max(1, ...numbers);
  const rows = numbers
    .map((n, i) => {
      const pct = Math.round((n / max) * 100);
      const label = escapeHtml(String(labels[i] ?? ""));
      return (
        `<div class="row"><span class="lab">${label}</span>` +
        `<span class="bar" style="width:${pct}%"></span>` +
        `<span class="val">${escapeHtml(String(n))}${escapeHtml(unit)}</span></div>`
      );
    })
    .join("");
  return `<div class="chart">${rows}</div>`;
}

function lineChart(t: CreatorTemplate): string {
  const labels = t.fields.labels ?? [];
  const numbers = t.fields.numbers ?? [];
  const unit = t.fields.unit ?? "";
  const max = Math.max(1, ...numbers);
  const w = 640,
    h = 220,
    pad = 24;
  const step = numbers.length > 1 ? (w - pad * 2) / (numbers.length - 1) : 0;
  const points = numbers
    .map((n, i) => `${(pad + i * step).toFixed(1)},${(h - pad - (n / max) * (h - pad * 2)).toFixed(1)}`)
    .join(" ");
  const dots = numbers
    .map((n, i) => {
      const x = pad + i * step;
      const y = h - pad - (n / max) * (h - pad * 2);
      return (
        `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="var(--accent)"/>` +
        `<text x="${x.toFixed(1)}" y="${h - 4}" text-anchor="middle" fill="#cbd5e1" font-size="13">${escapeHtml(String(labels[i] ?? ""))}</text>` +
        `<text x="${x.toFixed(1)}" y="${(y - 12).toFixed(1)}" text-anchor="middle" fill="#f8fafc" font-size="13">${escapeHtml(String(n))}${escapeHtml(unit)}</text>`
      );
    })
    .join("");
  return (
    `<svg viewBox="0 0 ${w} ${h}" class="linechart" role="img">` +
    `<polyline points="${points}" fill="none" stroke="var(--accent)" stroke-width="4" stroke-linejoin="round"/>${dots}</svg>`
  );
}

function bodyHtml(t: CreatorTemplate): string {
  const f = t.fields;
  switch (t.type) {
    case "checklist":
    case "steps":
    case "timeline":
      return (
        `<ul class="items">${(f.items ?? []).map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ul>` +
        `<p class="body">${escapeHtml(f.body)}</p>`
      );
    case "comparison":
      return (
        `<div class="compare">` +
        `<div class="side"><h3>${escapeHtml(f.leftTitle ?? "")}</h3><p>${escapeHtml(f.leftBody ?? "")}</p></div>` +
        `<div class="side hot"><h3>${escapeHtml(f.rightTitle ?? "")}</h3><p>${escapeHtml(f.rightBody ?? "")}</p></div></div>` +
        `<p class="body">${escapeHtml(f.body)}</p>`
      );
    case "bar":
      return chartBars(t) + `<p class="body">${escapeHtml(f.body)}</p>`;
    case "line":
      return lineChart(t) + `<p class="body">${escapeHtml(f.body)}</p>`;
    case "progress": {
      const pct = Math.min(100, Math.max(0, Math.round(f.percent ?? 0)));
      return (
        `<div class="progress"><span style="width:${pct}%"></span></div>` + `<p class="body">${escapeHtml(f.body)}</p>`
      );
    }
    case "mockup":
      return (
        `<div class="mockup"><div class="mockbar"><i></i><i></i><i></i>` +
        `<span>${escapeHtml(f.url ?? "")}</span></div>` +
        `<div class="mockbody">${escapeHtml(f.body)}</div></div>`
      );
    case "article": {
      const highlight = f.highlight ?? "";
      let text = escapeHtml(f.body);
      if (highlight && f.body.includes(highlight)) {
        text = text.replace(escapeHtml(highlight), `<mark>${escapeHtml(highlight)}</mark>`);
      }
      return `<p class="article">${text}</p>` + `<p class="source">${escapeHtml(f.source ?? "")}</p>`;
    }
    case "kinetic": {
      const words = f.title
        .split(/\s+/)
        .filter(Boolean)
        .map((w, i) => `<span class="word" style="animation-delay:${(i * 0.18).toFixed(2)}s">${escapeHtml(w)}</span>`)
        .join(" ");
      return `<p class="body">${escapeHtml(f.body)}</p><!-- kinetic title: ${words} -->`;
    }
    default:
      return `<p class="body">${escapeHtml(f.body)}</p>`;
  }
}

const CARD_CSS = `
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;
background:#0f172a;color:#f8fafc;display:flex;align-items:center;justify-content:center;min-height:100vh}
.card{--accent:#f59e0b;max-width:860px;width:92%;padding:48px 52px;border-radius:24px;
background:linear-gradient(145deg,#1e293b,#0f172a);border:2px solid var(--accent);
box-shadow:0 24px 60px rgba(0,0,0,.45)}
.kicker{color:var(--accent);font-weight:700;letter-spacing:.14em;text-transform:uppercase;font-size:14px;margin:0 0 14px}
h1{font-size:52px;line-height:1.08;margin:0 0 18px}
.body{font-size:24px;line-height:1.45;color:#cbd5e1;margin:14px 0 0}
.items{font-size:26px;line-height:1.7;margin:10px 0;padding-left:28px}
.compare{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-top:8px}
.side{background:#111c30;border-radius:16px;padding:22px}.side.hot{outline:2px solid var(--accent)}
.side h3{margin:0 0 10px;font-size:26px}.side p{margin:0;font-size:20px;color:#cbd5e1;line-height:1.45}
.chart{display:grid;gap:12px;margin-top:10px}.row{display:grid;grid-template-columns:64px 1fr 84px;align-items:center;gap:12px;font-size:18px}
.bar{display:block;height:26px;border-radius:8px;background:var(--accent);min-width:6px;animation:grow 1s ease both;transform-origin:left}
.linechart{width:100%;height:auto;margin-top:8px}
.progress{height:26px;border-radius:999px;background:#1e293b;overflow:hidden;margin-top:10px}
.progress span{display:block;height:100%;background:var(--accent);border-radius:999px;animation:grow 1.1s ease both;transform-origin:left}
.mockup{border:2px solid #334155;border-radius:16px;overflow:hidden;margin-top:10px}
.mockbar{display:flex;align-items:center;gap:8px;background:#1e293b;padding:12px 16px;font-size:16px;color:#94a3b8}
.mockbar i{width:12px;height:12px;border-radius:50%;background:#475569;display:block}
.mockbar span{margin-left:10px;background:#0f172a;border-radius:8px;padding:4px 14px}
.mockbody{padding:56px 28px;text-align:center;font-size:24px;color:#94a3b8;background:#0b1220}
.article{font-size:28px;line-height:1.6;color:#e2e8f0}.article mark{background:var(--accent);color:#111827;padding:2px 6px;border-radius:6px}
.source{color:#94a3b8;font-size:17px;margin-top:16px}
.word{display:inline-block;animation:pop .5s ease both}
.anim-pop{animation:pop .6s ease both}.anim-fade{animation:fade .8s ease both}
.anim-slide{animation:slide .7s ease both}.anim-zoom{animation:zoom .7s ease both}
.anim-rise{animation:rise .7s ease both}.anim-whip{animation:whip .55s ease both}
.anim-draw,.anim-grow{animation:fade .8s ease both}
@keyframes pop{0%{transform:scale(.6);opacity:0}60%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
@keyframes fade{from{opacity:0}to{opacity:1}}
@keyframes slide{from{transform:translateX(-60px);opacity:0}to{transform:none;opacity:1}}
@keyframes zoom{from{transform:scale(1.35);opacity:0}to{transform:scale(1);opacity:1}}
@keyframes rise{from{transform:translateY(44px);opacity:0}to{transform:none;opacity:1}}
@keyframes whip{0%{transform:translateX(120px) skewX(-8deg);opacity:0}100%{transform:none;opacity:1}}
@keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
`.trim();

export function renderStandaloneHtml(t: CreatorTemplate): string {
  const accent = safeAccent(t.fields.accent);
  const anim = safeAnimation(t.animation);
  const titleHtml =
    t.type === "kinetic"
      ? t.fields.title
          .split(/\s+/)
          .filter(Boolean)
          .map((w, i) => `<span class="word" style="animation-delay:${(i * 0.18).toFixed(2)}s">${escapeHtml(w)}</span>`)
          .join(" ")
      : escapeHtml(t.fields.title);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(t.fields.title)}</title>
<style>${CARD_CSS}</style>
</head>
<body>
<main class="card anim-${anim}" style="--accent:${accent}">
<p class="kicker">Pack ${escapeHtml(t.pack)} &middot; ${escapeHtml(t.category)}</p>
<h1>${titleHtml}</h1>
${bodyHtml(t)}
</main>
</body>
</html>
`;
}

export function renderCreatorCard(t: CreatorTemplate): string {
  const f = t.fields;
  const lines: string[] = [
    "```creator-card",
    `template: ${t.id}`,
    `title: ${f.title}`,
    `body: ${f.body}`,
    `accent: ${safeAccent(f.accent)}`,
  ];
  if (f.items && f.items.length) {
    lines.push("items:");
    for (const item of f.items) {
      lines.push(`  - ${item}`);
    }
  }
  if (f.labels && f.labels.length) {
    lines.push(`labels: ${f.labels.join(", ")}`);
  }
  if (f.numbers && f.numbers.length) {
    lines.push(`numbers: ${f.numbers.join(", ")}`);
  }
  if (f.unit) {
    lines.push(`unit: ${f.unit}`);
  }
  if (f.url) {
    lines.push(`url: ${f.url}`);
  }
  if (f.source) {
    lines.push(`source: ${f.source}`);
  }
  if (f.highlight) {
    lines.push(`highlight: ${f.highlight}`);
  }
  if (f.leftTitle) {
    lines.push(`leftTitle: ${f.leftTitle}`);
  }
  if (f.leftBody) {
    lines.push(`leftBody: ${f.leftBody}`);
  }
  if (f.rightTitle) {
    lines.push(`rightTitle: ${f.rightTitle}`);
  }
  if (f.rightBody) {
    lines.push(`rightBody: ${f.rightBody}`);
  }
  if (typeof f.percent === "number") {
    lines.push(`percent: ${f.percent}`);
  }
  lines.push("```");
  return lines.join("\n") + "\n";
}

export function withEdits(t: CreatorTemplate, title: string, body: string, accent: string): CreatorTemplate {
  return {
    ...t,
    fields: {
      ...t.fields,
      title: title.trim() ? title : t.fields.title,
      body: body.trim() ? body : t.fields.body,
      accent: safeAccent(accent),
    },
  };
}
