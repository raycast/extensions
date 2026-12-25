import { Detail } from "@raycast/api";

interface FullscreenLoadingViewProps {
  navigationTitle?: string;
  title: string;
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character] ?? character,
  );
}

function buildLoadingMarkdown(title: string): string {
  const safeTitle = escapeHtml(title);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="360" viewBox="0 0 760 360">
    <g fill="none" stroke="#8e8e93" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="380" cy="160" r="28" />
      <path d="M380 144v16l12 10" />
    </g>
    <text x="380" y="224" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif" font-size="15" font-weight="500" fill="#8e8e93">${safeTitle}</text>
  </svg>`;
  const src = `data:image/svg+xml,${encodeURIComponent(svg.replace(/\n\s+/g, " "))}`;

  return `<img src="${src}" width="760" height="360" alt="${safeTitle}" style="display:block;width:100%;height:100%;min-height:360px;object-fit:contain;" />`;
}

export function FullscreenLoadingView({
  navigationTitle,
  title,
}: FullscreenLoadingViewProps) {
  return (
    <Detail
      navigationTitle={navigationTitle}
      markdown={buildLoadingMarkdown(title)}
      isLoading={true}
    />
  );
}
