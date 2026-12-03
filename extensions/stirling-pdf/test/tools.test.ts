import { expect, test } from "vitest";
import * as tools from "../src/lib/tools";
import spec from "./fixtures/spec-3.5.0.json";

interface Endpoint {
  required: string[];
  fields: Record<string, { type?: string; enum?: Array<string | number> }>;
}

const endpoints = spec.endpoints as Record<string, Endpoint>;
const file = "/tmp/source.pdf";

const requests: tools.ToolRequest[] = [
  tools.compress(file, 5),
  tools.merge([file, file], { generateToc: false, removeCertSign: true }),
  tools.splitAfterPages(file, "2,5"),
  tools.splitBy(file, "size", "10MB"),
  tools.splitBy(file, "pages", "5"),
  tools.splitBy(file, "files", "3"),
  tools.ocr(file, { languages: ["fra", "eng"], ocrType: "skip-text", deskew: false, rotatePages: false }),
  tools.officeToPdf("/tmp/source.docx"),
  tools.imagesToPdf(["/tmp/a.png"], { fitOption: "maintainAspectRatio", autoRotate: false }),
  tools.urlToPdf("https://example.com"),
  tools.pdfToWord(file, "docx"),
  tools.pdfToText(file, "txt"),
  tools.pdfToText(file, "rtf"),
  tools.pdfToMarkdown(file),
  tools.pdfToImages(file, {
    imageFormat: "png",
    singleOrMultiple: "multiple",
    colorType: "color",
    dpi: 300,
    pageNumbers: "all",
  }),
  tools.pdfToPdfa(file, "pdfa-2b"),
  tools.rotate(file, 90),
  tools.removePages(file, "1"),
  tools.extractPages(file, "3-7"),
  tools.rearrangePreset(file, "REVERSE_ORDER"),
  tools.addPassword(file, {
    password: "open",
    ownerPassword: "owner",
    preventPrinting: true,
    preventModify: false,
    preventExtractContent: false,
  }),
  tools.removePassword(file, "open", true),
  tools.redact(file, {
    listOfText: "secret",
    useRegex: false,
    wholeWordSearch: false,
    caseSensitive: false,
    convertPDFToImage: false,
  }),
  tools.sanitize(file, {
    removeJavaScript: true,
    removeEmbeddedFiles: true,
    removeXMPMetadata: false,
    removeMetadata: false,
    removeLinks: false,
    removeFonts: false,
  }),
  tools.watermarkText(file, {
    text: "DRAFT",
    fontSize: 30,
    rotation: 45,
    opacity: 0.5,
    color: "#a0a0a0",
    flatten: false,
  }),
  tools.watermarkImage(file, { image: "/tmp/logo.png", height: 80, rotation: 0, opacity: 0.3, flatten: true }),
  tools.sign(file, { type: "SERVER" }, { visible: false, page: 1, reason: "", location: "" }),
  tools.sign(
    file,
    { type: "PKCS12", keystore: "/tmp/me.p12", password: "secret" },
    { visible: true, page: 2, reason: "Approved", location: "Paris" },
  ),
  tools.sign(
    file,
    { type: "PEM", certificate: "/tmp/cert.pem", privateKey: "/tmp/key.pem", password: "" },
    { visible: false, page: 1, reason: " ", location: "" },
  ),
];

test("every endpoint of the scope is called", () => {
  expect(new Set(requests.map((request) => request.path))).toEqual(new Set(Object.keys(endpoints)));
});

test.each(requests.map((request) => [request.path, request] as const))(
  "%s matches the public spec",
  (path, request) => {
    const endpoint = endpoints[path];
    const sent = [
      ...Object.keys(request.fields),
      ...(request.files.length > 0 ? ["fileInput"] : []),
      ...Object.keys(request.attachments ?? {}),
    ];

    expect(Object.keys(endpoint.fields)).toEqual(expect.arrayContaining(sent));
    expect(sent).toEqual(expect.arrayContaining(endpoint.required));
    for (const [name, value] of Object.entries(request.fields)) {
      const allowed = endpoint.fields[name].enum;
      if (allowed) expect(allowed).toContain(value);
    }
    if (request.files.length > 1) expect(endpoint.fields.fileInput.type).toBe("array");
  },
);

test("empty passwords are left out instead of being set", () => {
  const request = tools.addPassword(file, {
    password: "",
    ownerPassword: "owner",
    preventPrinting: true,
    preventModify: false,
    preventExtractContent: false,
  });
  expect(request.fields).not.toHaveProperty("password");
});

test("unlocking sends the choice to remove restrictions", () => {
  expect(tools.removePassword(file, "open", true).fields).toEqual({ password: "open", removeAll: true });
});

test("text and RTF are checked as separate tools, as the server disables them separately", () => {
  expect(tools.pdfToText(file, "txt").endpoint).toBe("pdf-to-text");
  expect(tools.pdfToText(file, "rtf").endpoint).toBe("pdf-to-rtf");
});

test("a signature sends only the fields that are set", () => {
  const request = tools.sign(
    file,
    { type: "PEM", certificate: "/tmp/cert.pem", privateKey: "/tmp/key.pem", password: "" },
    { visible: false, page: 3, reason: " ", location: "Paris" },
  );
  expect(request.fields).toEqual({ certType: "PEM", showSignature: false, showLogo: false, location: "Paris" });
  expect(request.attachments).toEqual({ certFile: "/tmp/cert.pem", privateKeyFile: "/tmp/key.pem" });
});
