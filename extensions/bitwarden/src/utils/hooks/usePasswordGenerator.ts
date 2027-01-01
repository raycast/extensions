import { LocalStorage, showToast, Toast } from "@raycast/api";
import { useEffect, useReducer } from "react";
import { LOCAL_STORAGE_KEY } from "~/constants/general";
import { PasswordGeneratorOptions, PasswordType } from "~/types/passwords";
import useAbortController from "~/utils/hooks/useAbortController";
import { useBitwarden } from "~/context/bitwarden";
import { captureException } from "~/utils/development";
import { getPasswordGeneratorOptions } from "~/utils/passwords";
import { DEFAULT_PASSWORD_OPTIONS } from "~/constants/passwords";

const initialPasswordGeneratorState = {
  options: undefined as PasswordGeneratorOptions | undefined,
  password: undefined as string | undefined,
  isGenerating: true,
};

type GeneratorState = typeof initialPasswordGeneratorState;

type GeneratorActions =
  | { type: "generate" }
  | { type: "setPassword"; password: string }
  | { type: "setOptions"; options: PasswordGeneratorOptions }
  | { type: "generationFailed" };

const passwordReducer = (state: GeneratorState, action: GeneratorActions): GeneratorState => {
  switch (action.type) {
    case "generate":
      return { ...state, password: undefined, isGenerating: true };
    case "setPassword":
      return { ...state, password: action.password, isGenerating: false };
    case "setOptions":
      return { ...state, options: action.options };
    case "generationFailed":
      return { ...state, isGenerating: false };
  }
};

const prepareOptions = (options: PasswordGeneratorOptions): Required<PasswordGeneratorOptions> => ({
  lowercase: options.lowercase ?? DEFAULT_PASSWORD_OPTIONS.lowercase,
  uppercase: options.uppercase ?? DEFAULT_PASSWORD_OPTIONS.uppercase,
  number: options.number ?? DEFAULT_PASSWORD_OPTIONS.number,
  special: options.special ?? DEFAULT_PASSWORD_OPTIONS.special,
  passphrase: options.passphrase ?? DEFAULT_PASSWORD_OPTIONS.passphrase,
  length: options.length ?? DEFAULT_PASSWORD_OPTIONS.length,
  words: options.words ?? DEFAULT_PASSWORD_OPTIONS.words,
  separator: options.separator ?? DEFAULT_PASSWORD_OPTIONS.separator,
  capitalize: options.capitalize ?? DEFAULT_PASSWORD_OPTIONS.capitalize,
  includeNumber: options.includeNumber ?? DEFAULT_PASSWORD_OPTIONS.includeNumber,
  minNumber: options.minNumber ?? DEFAULT_PASSWORD_OPTIONS.minNumber,
  minSpecial: options.minSpecial ?? DEFAULT_PASSWORD_OPTIONS.minSpecial,
});

export type UsePasswordGeneratorResult = ReturnType<typeof usePasswordGenerator>;

function usePasswordGenerator(request?: { generator: PasswordType; size: number }) {
  const bitwarden = useBitwarden();
  const [{ options, ...state }, dispatch] = useReducer(passwordReducer, initialPasswordGeneratorState);
  const { abortControllerRef, renew: renewAbortController, abort: abortPreviousGenerate } = useAbortController();

  const restoreStoredOptions = async () => {
    const restoredOptions = await getPasswordGeneratorOptions();
    if (request?.generator === "password") {
      restoredOptions.passphrase = false;
      restoredOptions.length = String(request.size);
    } else if (request?.generator === "passphrase") {
      restoredOptions.passphrase = true;
      restoredOptions.words = String(request.size);
    }
    dispatch({ type: "setOptions", options: restoredOptions });
    await generatePassword(restoredOptions);
  };

  useEffect(() => void restoreStoredOptions(), []);

  const generatePassword = async (newOptions = options) => {
    abortPreviousGenerate();
    renewAbortController();
    const controller = abortControllerRef.current;
    dispatch({ type: "generate" });

    try {
      const password = await bitwarden.generatePassword(newOptions, controller);
      if (!controller.signal.aborted) dispatch({ type: "setPassword", password });
    } catch (error) {
      if (controller.signal.aborted) return;
      dispatch({ type: "generationFailed" });
      captureException("Failed to generate password", error);
      await showToast(Toast.Style.Failure, "Failed to generate password");
    }
  };

  const regeneratePassword = async (newOptions?: PasswordGeneratorOptions) => {
    if (!newOptions) return generatePassword();

    dispatch({ type: "setOptions", options: newOptions });
    const preparedOptions = prepareOptions(newOptions);
    // The form submits on mount. AI requests and subsequent edits belong only to this view.
    if (request?.generator) return generatePassword(preparedOptions);

    await Promise.all([
      generatePassword(preparedOptions),
      LocalStorage.setItem(LOCAL_STORAGE_KEY.PASSWORD_OPTIONS, JSON.stringify(preparedOptions)),
    ]);
  };

  return { ...state, regeneratePassword, options };
}

export default usePasswordGenerator;
