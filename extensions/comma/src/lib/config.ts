// The Comma desktop app and API this extension talks to.

export type Environment = "production";

export interface EnvironmentConfig {
  /** The URL scheme of the Comma desktop app. */
  scheme: string;
  /** The origin of the Comma API. A link or a server answer never changes it. */
  apiOrigin: string;
}

export const production: EnvironmentConfig = {
  scheme: "comma",
  apiOrigin: "https://salix.comma.surf",
};
