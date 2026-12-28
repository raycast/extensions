/**
 * Names Apple defines, which therefore say nothing about a person or an organization. Only these are stored and
 * shown readably, all others only as a hash. Add nothing that is not such a fixed name.
 */
export const KNOWN_NAMES: ReadonlySet<string> = new Set(
  [
    // Wrappers of managed preferences, and the names the comparison adds itself.
    "PayloadContent Forced Set-Once mcx_preference_settings other_info value",
    "com.apple.dock com.apple.finder com.apple.loginwindow com.apple.Safari com.apple.screensaver",
    "com.apple.SoftwareUpdate",
    // Passcode
    "forcePIN allowSimple requireAlphanumeric minLength minComplexChars maxPINAgeInDays maxInactivity pinHistory",
    "maxGracePeriod maxFailedAttempts minutesUntilFailedLoginReset changeAtNextAuth customRegex",
    // Screen saver and login window
    "askForPassword askForPasswordDelay idleTime loginWindowIdleTime LoginwindowText SHOWFULLNAME",
    "DisableConsoleAccess DisableGuestAccount EnableGuestAccount RetriesUntilHint AdminHostInfo DisableFDEAutoLogin",
    // Software update
    "AutomaticCheckEnabled AutomaticDownload AutomaticallyInstallMacOSUpdates AutomaticallyInstallAppUpdates",
    "ConfigDataInstall CriticalUpdateInstall AllowPreReleaseInstallation CatalogURL",
    // Firewall, Gatekeeper and FileVault
    "EnableFirewall BlockAllIncoming EnableStealthMode AllowSigned AllowSignedApp Applications",
    "EnableAssessment AllowIdentifiedDevelopers DisableOverride",
    "Enable Defer UseRecoveryKey ShowRecoveryKey ForceEnableInSetupAssistant",
    "DeferForceAtUserLoginMaxBypassAttempts DeferDontAskAtUserLogout",
    // Restrictions
    "allowCamera allowScreenShot allowAirDrop allowAirPlayIncomingRequests allowCloudDocumentSync",
    "allowCloudKeychainSync allowAutoUnlock allowContentCaching allowDiagnosticSubmission",
    "allowEraseContentAndSettings allowFingerprintForUnlock allowPasswordAutoFill allowPasswordSharing",
    "allowUniversalControl allowRapidSecurityResponseInstallation forceDelayedSoftwareUpdates",
    "enforcedSoftwareUpdateDelay",
    // Network
    "SSID_STR HIDDEN_NETWORK EncryptionType AutoJoin Password ProxyType ProxyServer ProxyServerPort ProxyPACURL",
    // Dock
    "autohide tilesize orientation",
  ].flatMap((names) => names.split(" ")),
);
