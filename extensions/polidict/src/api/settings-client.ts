import type { SupportedLanguage, SupportedNativeLanguage } from "../types";
import { RestClient } from "./rest-client";

export interface SupportedLanguageSettings {
  supportedLanguages: SupportedLanguage[];
  supportedNativeLanguages: SupportedNativeLanguage[];
}

export class SettingsClient {
  constructor(private readonly restClient: RestClient) {}

  async getSupportedLanguages(): Promise<SupportedLanguageSettings> {
    const response = await this.restClient.get<{
      supportedLanguages: SupportedLanguage[];
      supportedNativeLanguages?: SupportedNativeLanguage[];
    }>("/api/settings/languages");
    return {
      supportedLanguages: response.supportedLanguages,
      supportedNativeLanguages: response.supportedNativeLanguages ?? response.supportedLanguages,
    };
  }
}
