export const sampleJwtId = "decode-only-v1";

// Public, unsigned fixture. Never insert clipboard content into a Quick Link.
export const sampleJwt =
  "eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiJyYXljYXN0LXNhbXBsZSIsImlzcyI6Imh0dHBzOi8vZXhhbXBsZS5pbnZhbGlkIiwicHVycG9zZSI6ImRlY29kZS1vbmx5IGV4YW1wbGUifQ.";

export const sampleJwtQuickLink =
  "raycast://extensions/gdsmith/jwt-decoder/jwt-view?context=" +
  encodeURIComponent(JSON.stringify({ sample: sampleJwtId }));
