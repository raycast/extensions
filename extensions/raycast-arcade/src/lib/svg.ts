/** An SVG as an image source. The host draws it as a plain image, so SMIL animations inside it run on their own. */
export const svgDataUrl = (markup: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
