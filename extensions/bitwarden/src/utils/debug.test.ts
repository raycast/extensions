import { treatError } from "./debug";

it("redacts every literal occurrence of a secret with regex characters", () => {
  const password = "a[$.*";
  const error = new Error(`bad ${password} (retry ${password})`);
  expect(treatError(error, { omitSensitiveValue: password })).toBe("Error: bad [REDACTED] (retry [REDACTED])");
});

it("keeps CLI arguments and output out of diagnostic logs", () => {
  const { captureException, capturedExceptions } = jest.requireActual<typeof import("./development")>("./development");
  const log = jest.spyOn(console, "error").mockImplementation(() => {});
  try {
    const failure = Object.assign(new Error("private argument"), { name: "ExecaError", stdout: "private output" });
    captureException("Failed to run command", failure);
    expect(capturedExceptions.toString()).toContain("Failed to run command");
    expect(capturedExceptions.toString()).not.toContain("private");
    expect(log).not.toHaveBeenCalledWith(expect.anything(), failure);
  } finally {
    capturedExceptions.clear();
    log.mockRestore();
  }
});
