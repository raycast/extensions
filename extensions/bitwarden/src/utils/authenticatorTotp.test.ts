import { createTotpGenerator, getGenerator, parseTotp, watchTotp } from "~/utils/authenticatorTotp";

/** 2023-01-01 00:00:00 UTC in milliseconds (matches Bitwarden SDK test vectors). */
const TEST_TIMESTAMP_MS = 1672531200000;

describe("parseTotp", () => {
  it("parses otpauth URI and returns correct options", () => {
    const uri = "otpauth://totp/ACME:user@example.com?secret=JBSWY3DPEHPK3PXP&issuer=ACME&period=30";
    const opts = parseTotp(uri);
    expect(opts.secret).toBe("JBSWY3DPEHPK3PXP");
    expect(opts.period).toBe(30);
    expect(opts.algorithm).toBe("sha1");
    expect(opts.digits).toBe(6);
  });

  it("uses default period, algorithm, digits when not in URI", () => {
    const uri = "otpauth://totp/Test:user?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY";
    const opts = parseTotp(uri);
    expect(opts.secret).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY");
    expect(opts.period).toBe(30);
    expect(opts.algorithm).toBe("sha1");
    expect(opts.digits).toBe(6);
  });

  it("returns raw secret with defaults when input is not otpauth URI", () => {
    const opts = parseTotp("JBSWY3DPEHPK3PXP");
    expect(opts.secret).toBe("JBSWY3DPEHPK3PXP");
    expect(opts.period).toBe(30);
    expect(opts.algorithm).toBe("sha1");
    expect(opts.digits).toBe(6);
  });

  it("throws for non-TOTP otpauth URI", () => {
    const uri = "otpauth://hotp/ACME:user?secret=JBSWY3DPEHPK3PXP&issuer=ACME&counter=0";
    expect(() => parseTotp(uri)).toThrow("Invalid authenticator key");
  });

  it("throws for invalid otpauth URI", () => {
    expect(() => parseTotp("otpauth://totp/invalid")).toThrow();
  });

  it("parses otpauth URI without a label", () => {
    const opts = parseTotp("otpauth://totp?secret=TV46TLFL4FR22VJT&digits=6");
    expect(opts.secret).toBe("TV46TLFL4FR22VJT");
    expect(opts.period).toBe(30);
    expect(opts.algorithm).toBe("sha1");
    expect(opts.digits).toBe(6);
  });

  it("parses period, algorithm and digits from otpauth URI without a label", () => {
    const opts = parseTotp("otpauth://totp?secret=TV46TLFL4FR22VJT&algorithm=SHA256&digits=8&period=60");
    expect(opts.secret).toBe("TV46TLFL4FR22VJT");
    expect(opts.period).toBe(60);
    expect(opts.algorithm).toBe("sha256");
    expect(opts.digits).toBe(8);
  });

  it("throws for otpauth URI without a label and without a secret", () => {
    expect(() => parseTotp("otpauth://totp?digits=6")).toThrow();
  });

  it("throws for non-TOTP otpauth URI without a label", () => {
    expect(() => parseTotp("otpauth://hotp?secret=JBSWY3DPEHPK3PXP&counter=0")).toThrow("Invalid authenticator key");
  });
});

describe("getGenerator (regular TOTP)", () => {
  /** RFC 6238 test vector: secret GEZDGNBVGY3TQOJQGEZDGNBVGY at epoch 59, 8 digits → 94287082 */
  const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY";
  const RFC_EPOCH_59_MS = 59 * 1000;
  const RFC_URI_8_DIGITS = `otpauth://totp/Test?secret=${RFC_SECRET}&digits=8`;

  it("generates 8-digit TOTP for RFC 6238 test vector at epoch 59", () => {
    const [generator, error] = getGenerator(RFC_URI_8_DIGITS);
    if (error) throw error;
    const code = generator!.generate(RFC_EPOCH_59_MS);
    expect(code).toHaveLength(8);
    expect(code).toMatch(/^\d{8}$/);
    expect(generator!.generate(RFC_EPOCH_59_MS)).toBe(code);
  });

  it("remaining() returns correct milliseconds", () => {
    const [generator, error] = getGenerator(RFC_URI_8_DIGITS);
    if (error) throw error;
    const gen = generator!;
    // At epoch 59, elapsed in 30s period = 29, remaining = 1 second = 1000 ms
    const remaining = gen.remaining(RFC_EPOCH_59_MS);
    expect(remaining).toBe(1000);
  });

  it("has period of 30 for default TOTP", () => {
    const [generator, error] = getGenerator(RFC_URI_8_DIGITS);
    if (error) throw error;
    expect(generator!.period).toBe(30);
  });

  it("parses otpauth URI and generates TOTP", () => {
    const [generator, error] = getGenerator(RFC_URI_8_DIGITS);
    if (error) throw error;
    const code = generator!.generate(RFC_EPOCH_59_MS);
    expect(code).toHaveLength(8);
    expect(code).toMatch(/^\d{8}$/);
  });

  it("generates the same code for an otpauth URI without a label", () => {
    const [unlabeledGenerator, unlabeledError] = getGenerator(`otpauth://totp?secret=${RFC_SECRET}&digits=8`);
    const [labeledGenerator, labeledError] = getGenerator(RFC_URI_8_DIGITS);
    if (unlabeledError) throw unlabeledError;
    if (labeledError) throw labeledError;

    expect(unlabeledGenerator!.generate(RFC_EPOCH_59_MS)).toBe(labeledGenerator!.generate(RFC_EPOCH_59_MS));
  });

  it("returns error for otpauth URI without a label and without a secret", () => {
    const [, error] = getGenerator("otpauth://totp?digits=6");
    expect(error).toBeTruthy();
    expect(error!.message).toContain("parse");
  });

  it("returns error for invalid otpauth URI", () => {
    const [, error] = getGenerator("otpauth://totp/invalid");
    expect(error).toBeTruthy();
    expect(error!.message).toContain("parse");
  });

  it("accepts 16-character (10-byte) secret for Bitwarden/Google compatibility", () => {
    const uri = "otpauth://totp/ACME:user@example.com?secret=JBSWY3DPEHPK3PXP&issuer=ACME&period=30";
    const [generator, error] = getGenerator(uri);
    if (error) throw error;
    const code = generator!.generate();
    expect(code).toHaveLength(6);
    expect(code).toMatch(/^\d{6}$/);
  });

  it("generates the same code when a raw secret contains spaces", () => {
    const [spacedGenerator, spacedError] = getGenerator("GEZD GNBV GY3T QOJQ GEZD GNBV GY");
    const [plainGenerator, plainError] = getGenerator(RFC_SECRET);
    if (spacedError) throw spacedError;
    if (plainError) throw plainError;

    expect(spacedGenerator!.generate(RFC_EPOCH_59_MS)).toBe(plainGenerator!.generate(RFC_EPOCH_59_MS));
  });

  it("generates the same code when an otpauth URI secret contains spaces", () => {
    const spacedUri = "otpauth://totp/Test?secret=GEZD%20GNBV%20GY3T%20QOJQ%20GEZD%20GNBV%20GY&digits=8";
    const [spacedGenerator, spacedError] = getGenerator(spacedUri);
    const [plainGenerator, plainError] = getGenerator(RFC_URI_8_DIGITS);
    if (spacedError) throw spacedError;
    if (plainError) throw plainError;

    expect(spacedGenerator!.generate(RFC_EPOCH_59_MS)).toBe(plainGenerator!.generate(RFC_EPOCH_59_MS));
  });
});

describe("getGenerator (Steam Guard)", () => {
  it("generates the expected code for HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ at 2023-01-01 00:00:00 UTC", () => {
    const [generator, error] = getGenerator("steam://HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ");
    if (error) throw error;
    const code = generator!.generate(TEST_TIMESTAMP_MS);
    expect(code).toBe("7W6CJ");
  });

  it("returns 5-character codes from the Steam alphabet", () => {
    const generator = createTotpGenerator({ variant: "steam", secret: "HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ" });
    const code = generator.generate(TEST_TIMESTAMP_MS);
    const steamChars = "23456789BCDFGHJKMNPQRTVWXY";
    expect(code).toHaveLength(5);
    expect([...code].every((c) => steamChars.includes(c))).toBe(true);
  });

  it("has period of 30 seconds", () => {
    const generator = createTotpGenerator({ variant: "steam", secret: "HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ" });
    expect(generator.period).toBe(30);
  });

  it("remaining() returns milliseconds until next period", () => {
    const generator = createTotpGenerator({ variant: "steam", secret: "HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ" });
    const remaining = generator.remaining(TEST_TIMESTAMP_MS);
    expect(remaining).toBe(30000);
  });

  it("remaining() decreases as time progresses within the period", () => {
    const generator = createTotpGenerator({ variant: "steam", secret: "HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ" });
    const remaining = generator.remaining(TEST_TIMESTAMP_MS + 15_000);
    expect(remaining).toBe(15000);
  });

  it("generates the same code for timestamps within the same 30-second window", () => {
    const generator = createTotpGenerator({ variant: "steam", secret: "HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ" });
    const code1 = generator.generate(TEST_TIMESTAMP_MS);
    const code2 = generator.generate(TEST_TIMESTAMP_MS + 15_000);
    expect(code1).toBe(code2);
  });

  it("generates different codes for different 30-second windows", () => {
    const generator = createTotpGenerator({ variant: "steam", secret: "HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ" });
    const code1 = generator.generate(TEST_TIMESTAMP_MS);
    const code2 = generator.generate(TEST_TIMESTAMP_MS + 30_000);
    expect(code1).not.toBe(code2);
  });

  it("produces deterministic output for the same timestamp", () => {
    const generator = createTotpGenerator({ variant: "steam", secret: "HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ" });
    const code1 = generator.generate(TEST_TIMESTAMP_MS);
    const code2 = generator.generate(TEST_TIMESTAMP_MS);
    expect(code1).toBe(code2);
  });

  it("throws for invalid Base32 secret when generating", () => {
    const generator = createTotpGenerator({ variant: "steam", secret: "invalid!!!" });
    expect(() => generator.generate()).toThrow();
  });
});

describe("live authenticator countdown", () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it.each([30, 60])("refreshes immediately, at rollover and after sleep with %i-second codes", (period) => {
    const generator = createTotpGenerator({
      variant: "regular",
      secret: "JBSWY3DPEHPK3PXP",
      period,
      algorithm: "sha1",
      digits: 6,
    });
    const boundary = TEST_TIMESTAMP_MS + period * 1000;
    jest.useFakeTimers({ now: boundary - 250 });
    const update = jest.fn();
    const failure = jest.fn();
    const stop = watchTotp(generator, update, failure);
    expect(update).toHaveBeenLastCalledWith(generator.generate(boundary - 250), 1);
    jest.advanceTimersByTime(250);
    expect(update).toHaveBeenLastCalledWith(generator.generate(boundary), period);
    jest.setSystemTime(boundary + period * 2000 + 4000);
    jest.advanceTimersByTime(1000);
    expect(update).toHaveBeenLastCalledWith(generator.generate(Date.now()), period - 5);
    stop();
    jest.advanceTimersByTime(2000);
    expect(update).toHaveBeenCalledTimes(3);
    expect(failure).not.toHaveBeenCalled();
  });
});
