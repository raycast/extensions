import { LocalStorage, showToast, Toast } from "@raycast/api";
import { useReducer } from "react";
import { LOCAL_STORAGE_KEY } from "~/constants/general";
import type { PasswordGeneratorOptions } from "~/types/passwords";
import usePasswordGenerator from "./usePasswordGenerator";

const mockGenerate = jest.fn<Promise<string>, [PasswordGeneratorOptions]>().mockResolvedValue("fixture");
jest.mock("~/context/bitwarden", () => ({ useBitwarden: () => ({ generatePassword: mockGenerate }) }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(LocalStorage.getItem).mockResolvedValue(JSON.stringify({ passphrase: false, length: "32" }));
});

it.each([
  { generator: "passphrase", size: 6 },
  { generator: "password", size: 24 },
] as const)("keeps an AI $generator request local to its generator view", async (request) => {
  const first = new Promise<PasswordGeneratorOptions>((resolve) => {
    mockGenerate.mockImplementationOnce((options) => {
      resolve(options);
      return Promise.resolve("fixture");
    });
  });
  const { regeneratePassword } = usePasswordGenerator(request);
  const initial = await first;
  expect(initial).toMatchObject(
    request.generator === "passphrase" ? { passphrase: true, words: "6" } : { passphrase: false, length: "24" }
  );
  // The form submits once when mounted, even if the user immediately closes it.
  await regeneratePassword(initial);
  await regeneratePassword({ ...initial, separator: "." });
  expect(LocalStorage.setItem).not.toHaveBeenCalled();
});

it("still saves changes in the regular generator", async () => {
  const { regeneratePassword } = usePasswordGenerator();
  await regeneratePassword({ length: "36" });
  expect(LocalStorage.setItem).toHaveBeenCalledWith(
    LOCAL_STORAGE_KEY.PASSWORD_OPTIONS,
    expect.stringContaining('"length":"36"')
  );
});

// The shared React mock doesn't re-render. Observe each transition through the hook's own reducer.
function observeGeneratorState() {
  let state: unknown;
  jest.mocked(useReducer).mockImplementationOnce((reducer, initial) => {
    state = initial;
    return [
      initial,
      (...args) => {
        state = reducer(state, ...args);
      },
    ];
  });
  return () => state;
}

it("clears the previous password, stops loading and allows retry after a CLI failure", async () => {
  const getState = observeGeneratorState();
  const { regeneratePassword } = usePasswordGenerator();
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect(getState()).toMatchObject({ password: "fixture", isGenerating: false });

  mockGenerate.mockRejectedValueOnce(new Error("CLI failed"));
  const attempt = regeneratePassword({ length: "36" });
  const pending = getState();
  await attempt;
  expect(getState()).toMatchObject({ password: undefined, isGenerating: false });
  expect(pending).toMatchObject({ password: undefined, isGenerating: true });
  expect(showToast).toHaveBeenCalledWith(Toast.Style.Failure, "Failed to generate password");

  mockGenerate.mockResolvedValueOnce("replacement");
  await regeneratePassword();
  expect(getState()).toMatchObject({ password: "replacement", isGenerating: false });
});

it("silently ignores a generation cancelled by a newer request", async () => {
  const getState = observeGeneratorState();
  const { regeneratePassword } = usePasswordGenerator();
  await new Promise<void>((resolve) => setImmediate(resolve));
  mockGenerate.mockRejectedValueOnce(new Error("cancelled")).mockResolvedValueOnce("latest");
  const previous = regeneratePassword({ length: "24" });
  const latest = regeneratePassword({ length: "32" });
  await Promise.all([previous, latest]);

  expect(showToast).not.toHaveBeenCalled();
  expect(getState()).toMatchObject({ password: "latest", isGenerating: false });
});
