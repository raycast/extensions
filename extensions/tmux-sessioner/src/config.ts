import { homedir, userInfo } from "node:os";

export const basePath = "/usr/local/bin:/usr/bin:/opt/homebrew/bin";

// Nix folders always go last, so a tmux found in any other folder keeps being used.
export const nixPath = [
  `/etc/profiles/per-user/${userInfo().username}/bin`,
  `${homedir()}/.nix-profile/bin`,
  "/run/current-system/sw/bin",
  "/nix/var/nix/profiles/default/bin",
].join(":");

export const env = Object.assign({}, process.env, { PATH: `${basePath}:${nixPath}` });
