import { exec, execFile } from "child_process";

export const launchBrowser = (browserType: string, app: string, profile: string) => {
  if (browserType === "FIREFOX") {
    launchFirefox(app, profile);
  }

  if (browserType === "CHROMIUM") {
    launchChromium(app, profile);
  }

  if (browserType === "ORION") {
    launchOrion(app);
  }
};

/*****************************************************************************
 * Launch Chromium browsers
 ****************************************************************************/
export const launchChromium = (app: string, profile: string) => {
  exec(`open -n -a "${app}" --args --profile-directory="${profile}"`);
};

/*****************************************************************************
 * Launch Firefox browsers
 ****************************************************************************/
export const launchFirefox = (app: string, profile: string) => {
  exec(`"${app}" -P --no-remote ${profile}`);
};

/*****************************************************************************
 * Launch Orion profiles (each profile is its own app bundle)
 ****************************************************************************/
export const launchOrion = (app: string) => {
  execFile("open", [app]);
};
