/**
 * Sentences that must read the same everywhere (the website-won't-load lesson: a router restart takes 10 to 30
 * seconds unplugged).
 */
export const RESTART_ROUTER = "Restart the router: unplug it for 10 to 30 seconds, then wait until its lights settle.";
export const RESTART_MODEM = "Restart the modem: unplug it for 10 to 30 seconds, then wait until its lights settle.";
export const RESTART_BOTH = "Restart the modem and router (unplug them for 10 to 30 seconds).";

/** The browser's developer tools, for a page that fails only in the browser (the article's tip). */
export const DEVTOOLS_STEP =
  "In the browser, open the developer tools' Network tab (⌥⌘I; Safari needs Show features for web developers turned on first, in Safari → Settings → Advanced) and reload: look for failed requests or hundreds of requests.";

/** What to do about a bad bufferbloat grade (C or worse). */
export const SQM_STEPS: readonly string[] = [
  "In your router's settings, turn on smart queue management (SQM; some routers call it Smart Queues or Dynamic QoS) and set its download and upload limits to about 90 % of your measured speeds.",
  "Pause big downloads, backups and cloud syncs during calls.",
  "Run the speed test again to check the grade.",
];

/** What to do about a slow line (the speed test's download or upload). */
export const SLOW_DOWNLOAD_STEPS: readonly string[] = [
  "Run the speed test again with nothing else downloading.",
  "If it stays this slow, compare it with the speed your plan promises and give your provider the report.",
];
