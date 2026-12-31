import { LocalStorage } from "@raycast/api";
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
