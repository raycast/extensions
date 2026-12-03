export type FieldValue = string | number | boolean | string[];

/** One call to a Stirling tool. `files` are sent as `fileInput`. */
export interface ToolRequest {
  /** Path relative to /api/v1 */
  path: string;
  /** Key in config/endpoints-availability */
  endpoint: string;
  files: string[];
  fields: Record<string, FieldValue>;
  /** Other files, by form field name, such as a watermark image or a certificate */
  attachments?: Record<string, string>;
  /** Added to the result name when it would equal the source name */
  suffix: string;
}

export const compress = (file: string, optimizeLevel: number): ToolRequest => ({
  path: "misc/compress-pdf",
  endpoint: "compress-pdf",
  files: [file],
  fields: { optimizeLevel, linearize: false, normalize: false, grayscale: false },
  suffix: "compressed",
});

export const merge = (files: string[], options: { generateToc: boolean; removeCertSign: boolean }): ToolRequest => ({
  path: "general/merge-pdfs",
  endpoint: "merge-pdfs",
  files,
  fields: { sortType: "orderProvided", ...options },
  suffix: "merged",
});

export const splitAfterPages = (file: string, pageNumbers: string): ToolRequest => ({
  path: "general/split-pages",
  endpoint: "split-pages",
  files: [file],
  fields: { pageNumbers },
  suffix: "split",
});

const SPLIT_TYPES = { size: 0, pages: 1, files: 2 } as const;
export type SplitType = keyof typeof SPLIT_TYPES;

export const splitBy = (file: string, type: SplitType, splitValue: string): ToolRequest => ({
  path: "general/split-by-size-or-count",
  endpoint: "split-by-size-or-count",
  files: [file],
  fields: { splitType: SPLIT_TYPES[type], splitValue },
  suffix: "split",
});

export const ocr = (
  file: string,
  options: { languages: string[]; ocrType: string; deskew: boolean; rotatePages: boolean },
): ToolRequest => ({
  path: "misc/ocr-pdf",
  endpoint: "ocr-pdf",
  files: [file],
  fields: options,
  suffix: "ocr",
});

export const officeToPdf = (file: string): ToolRequest => ({
  path: "convert/file/pdf",
  endpoint: "file-to-pdf",
  files: [file],
  fields: {},
  suffix: "converted",
});

export const imagesToPdf = (files: string[], options: { fitOption: string; autoRotate: boolean }): ToolRequest => ({
  path: "convert/img/pdf",
  endpoint: "img-to-pdf",
  files,
  fields: { colorType: "color", ...options },
  suffix: "converted",
});

export const urlToPdf = (urlInput: string): ToolRequest => ({
  path: "convert/url/pdf",
  endpoint: "url-to-pdf",
  files: [],
  fields: { urlInput },
  suffix: "converted",
});

export const pdfToWord = (file: string, outputFormat: string): ToolRequest => ({
  path: "convert/pdf/word",
  endpoint: "pdf-to-word",
  files: [file],
  fields: { outputFormat },
  suffix: "converted",
});

export const pdfToText = (file: string, outputFormat: string): ToolRequest => ({
  path: "convert/pdf/text",
  endpoint: outputFormat === "rtf" ? "pdf-to-rtf" : "pdf-to-text",
  files: [file],
  fields: { outputFormat },
  suffix: "converted",
});

export const pdfToMarkdown = (file: string): ToolRequest => ({
  path: "convert/pdf/markdown",
  endpoint: "pdf-to-markdown",
  files: [file],
  fields: {},
  suffix: "converted",
});

export const pdfToImages = (
  file: string,
  options: { imageFormat: string; singleOrMultiple: string; colorType: string; dpi: number; pageNumbers: string },
): ToolRequest => ({
  path: "convert/pdf/img",
  endpoint: "pdf-to-img",
  files: [file],
  fields: options,
  suffix: "images",
});

export const pdfToPdfa = (file: string, outputFormat: string): ToolRequest => ({
  path: "convert/pdf/pdfa",
  endpoint: "pdf-to-pdfa",
  files: [file],
  fields: { outputFormat },
  suffix: "pdfa",
});

export const rotate = (file: string, angle: number): ToolRequest => ({
  path: "general/rotate-pdf",
  endpoint: "rotate-pdf",
  files: [file],
  fields: { angle },
  suffix: "rotated",
});

export const removePages = (file: string, pageNumbers: string): ToolRequest => ({
  path: "general/remove-pages",
  endpoint: "remove-pages",
  files: [file],
  fields: { pageNumbers },
  suffix: "removed-pages",
});

/** `pageNumbers` is the list of pages to keep, in order. */
export const extractPages = (file: string, pageNumbers: string): ToolRequest => ({
  path: "general/rearrange-pages",
  endpoint: "rearrange-pages",
  files: [file],
  fields: { pageNumbers, customMode: "CUSTOM" },
  suffix: "reordered",
});

export const rearrangePreset = (file: string, customMode: string): ToolRequest => ({
  path: "general/rearrange-pages",
  endpoint: "rearrange-pages",
  files: [file],
  fields: { customMode },
  suffix: "reordered",
});

export const addPassword = (
  file: string,
  options: {
    password: string;
    ownerPassword: string;
    preventPrinting: boolean;
    preventModify: boolean;
    preventExtractContent: boolean;
  },
): ToolRequest => {
  const { password, ownerPassword, ...restrictions } = options;
  return {
    path: "security/add-password",
    endpoint: "add-password",
    files: [file],
    fields: { keyLength: 256, ...(password && { password }), ...(ownerPassword && { ownerPassword }), ...restrictions },
    suffix: "protected",
  };
};

/** Without `removeAll`, the server keeps the restrictions of the document. */
export const removePassword = (file: string, password: string, removeAll: boolean): ToolRequest => ({
  path: "security/remove-password",
  endpoint: "remove-password",
  files: [file],
  fields: { password, removeAll },
  suffix: "unlocked",
});

export const redact = (
  file: string,
  options: {
    listOfText: string;
    useRegex: boolean;
    wholeWordSearch: boolean;
    caseSensitive: boolean;
    convertPDFToImage: boolean;
  },
): ToolRequest => ({
  path: "security/auto-redact",
  endpoint: "auto-redact",
  files: [file],
  fields: { redactColor: "#000000", customPadding: 0, ...options },
  suffix: "redacted",
});

export const sanitize = (
  file: string,
  options: {
    removeJavaScript: boolean;
    removeEmbeddedFiles: boolean;
    removeXMPMetadata: boolean;
    removeMetadata: boolean;
    removeLinks: boolean;
    removeFonts: boolean;
  },
): ToolRequest => ({
  path: "security/sanitize-pdf",
  endpoint: "sanitize-pdf",
  files: [file],
  fields: options,
  suffix: "sanitized",
});

export const watermarkText = (
  file: string,
  options: { text: string; fontSize: number; rotation: number; opacity: number; color: string; flatten: boolean },
): ToolRequest => ({
  path: "security/add-watermark",
  endpoint: "add-watermark",
  files: [file],
  fields: {
    watermarkType: "text",
    watermarkText: options.text,
    alphabet: "roman",
    fontSize: options.fontSize,
    rotation: options.rotation,
    opacity: options.opacity,
    customColor: options.color,
    convertPDFToImage: options.flatten,
  },
  suffix: "watermarked",
});

/** `height` is the height of the image on the page, in points. */
export const watermarkImage = (
  file: string,
  options: { image: string; height: number; rotation: number; opacity: number; flatten: boolean },
): ToolRequest => ({
  path: "security/add-watermark",
  endpoint: "add-watermark",
  files: [file],
  fields: {
    watermarkType: "image",
    fontSize: options.height,
    rotation: options.rotation,
    opacity: options.opacity,
    convertPDFToImage: options.flatten,
  },
  attachments: { watermarkImage: options.image },
  suffix: "watermarked",
});

export type Certificate =
  | { type: "SERVER" }
  | { type: "PKCS12"; keystore: string; password: string }
  | { type: "PEM"; certificate: string; privateKey: string; password: string };

export interface SignatureOptions {
  /** Visible signature box on `page`; the signature is always embedded */
  visible: boolean;
  page: number;
  reason: string;
  location: string;
}

export const sign = (file: string, certificate: Certificate, options: SignatureOptions): ToolRequest => {
  const optional = (value: string) => value.trim() || undefined;
  const fields: Record<string, FieldValue> = {
    certType: certificate.type,
    showSignature: options.visible,
    showLogo: false,
  };
  if (options.visible) fields.pageNumber = options.page;
  for (const [name, value] of Object.entries({ reason: options.reason, location: options.location })) {
    if (optional(value)) fields[name] = value.trim();
  }
  if (certificate.type !== "SERVER" && certificate.password) fields.password = certificate.password;
  const attachments: Record<string, string> | undefined =
    certificate.type === "PKCS12"
      ? { p12File: certificate.keystore }
      : certificate.type === "PEM"
        ? { certFile: certificate.certificate, privateKeyFile: certificate.privateKey }
        : undefined;
  return { path: "security/cert-sign", endpoint: "cert-sign", files: [file], fields, attachments, suffix: "signed" };
};
