/**
 * Partial types for the Jamf Pro `computers-inventory` object. These cover only
 * the read-only fields this extension displays; unknown extra fields are ignored.
 * See developer.jamf.com → "Computer Inventory".
 */

export interface InventoryGeneral {
  name?: string;
  lastIpAddress?: string;
  lastReportedIp?: string;
  jamfBinaryVersion?: string;
  platform?: string;
  barcode1?: string;
  assetTag?: string;
  remoteManagement?: { managed?: boolean; managementUsername?: string };
  supervised?: boolean;
  mdmCapable?: { capable?: boolean; capableUsers?: string[] };
  reportDate?: string;
  lastContactTime?: string;
  lastEnrolledDate?: string;
  mdmProfileExpiration?: string;
  initialEntryDate?: string;
  enrollmentMethod?: { id?: string; objectName?: string; objectType?: string };
  site?: { id?: string; name?: string };
  userApprovedMdm?: boolean;
  declarativeDeviceManagementEnabled?: boolean;
  extensionAttributes?: InventoryExtensionAttribute[];
}

export interface InventoryHardware {
  make?: string;
  model?: string;
  modelIdentifier?: string;
  serialNumber?: string;
  processorType?: string;
  processorArchitecture?: string;
  coreCount?: number;
  processorCount?: number;
  totalRamMegabytes?: number;
  macAddress?: string;
  appleSilicon?: boolean;
  bootRom?: string;
  batteryCapacityPercent?: number;
  extensionAttributes?: InventoryExtensionAttribute[];
}

export interface InventoryOperatingSystem {
  name?: string;
  version?: string;
  build?: string;
  supplementalBuildVersion?: string;
  rapidSecurityResponse?: string;
  activeDirectoryStatus?: string;
  fileVault2Status?: string;
  softwareUpdateDeviceId?: string;
  extensionAttributes?: InventoryExtensionAttribute[];
}

/** SECURITY section — statuses only, never keys. */
export interface InventorySecurity {
  sipStatus?: string;
  gatekeeperStatus?: string;
  xprotectVersion?: string;
  autoLoginDisabled?: boolean;
  remoteDesktopEnabled?: boolean;
  activationLockEnabled?: boolean;
  recoveryLockEnabled?: boolean;
  firewallEnabled?: boolean;
  secureBootLevel?: string;
  externalBootLevel?: string;
  bootstrapTokenAllowed?: boolean;
  bootstrapTokenEscrowedStatus?: string;
}

/**
 * DISK_ENCRYPTION section, status only. Any recovery-key-bearing field is
 * stripped by scrubSecrets() before this object is built, so it must not be
 * referenced here even if the API returns it.
 */
export interface InventoryDiskEncryption {
  individualRecoveryKeyValidityStatus?: string;
  institutionalRecoveryKeyPresent?: boolean;
  diskEncryptionConfigurationName?: string;
  fileVault2EnabledUserNames?: string[];
  bootPartitionEncryptionDetails?: {
    partitionName?: string;
    partitionFileVault2State?: string;
    partitionFileVault2Percent?: number;
  };
}

export interface InventoryUserAndLocation {
  username?: string;
  realname?: string;
  realName?: string;
  email?: string; // rendered only minimally; see PII note in jamf.ts
  position?: string;
  departmentId?: string;
  buildingId?: string;
  room?: string;
}

export interface InventoryExtensionAttribute {
  definitionId?: string;
  name?: string;
  description?: string;
  enabled?: boolean;
  multiValue?: boolean;
  values?: string[];
  dataType?: string;
  inputType?: string;
}

export interface InventoryGroupMembership {
  groupId?: string;
  groupName?: string;
  smartGroup?: boolean;
}

export interface InventoryConfigurationProfile {
  id?: string;
  username?: string;
  lastInstalled?: string;
  removable?: boolean;
  displayName?: string;
  profileIdentifier?: string;
}

export interface ComputerInventory {
  id: string;
  udid?: string;
  general?: InventoryGeneral;
  hardware?: InventoryHardware;
  operatingSystem?: InventoryOperatingSystem;
  security?: InventorySecurity;
  diskEncryption?: InventoryDiskEncryption;
  userAndLocation?: InventoryUserAndLocation;
  extensionAttributes?: InventoryExtensionAttribute[];
  groupMemberships?: InventoryGroupMembership[];
  configurationProfiles?: InventoryConfigurationProfile[];
}

export interface ComputerInventoryPage {
  totalCount: number;
  results: ComputerInventory[];
}

/**
 * Classic `computerhistory` Commands subset (read-only MDM command queue).
 * Returned under `computer_history.commands` when Accept: application/json.
 */
export interface CommandEntry {
  name?: string;
  status?: string;
  issued?: string;
  last_push?: string;
  username?: string;
  completed?: string;
  failed?: string;
}

export interface ComputerHistoryResponse {
  computer_history?: {
    commands?: {
      completed?: CommandEntry[];
      pending?: CommandEntry[];
      failed?: CommandEntry[];
    };
  };
}

/* ── Mobile devices (GET /api/v2/mobile-devices/detail) ──────────────────────
 * Sectioned model. NOTE: field NAMES here (response body) differ from the RSQL
 * filter selectors — see api.ts buildMobileSearchFilter for the flat selectors.
 */

export interface MobileGeneral {
  udid?: string;
  displayName?: string;
  assetTag?: string;
  siteId?: string;
  lastInventoryUpdateDate?: string;
  osVersion?: string;
  osBuild?: string;
  ipAddress?: string;
  managed?: boolean;
  supervised?: boolean;
  deviceOwnershipType?: string;
  enrollmentMethodPrestage?: { prestageId?: string; profileName?: string };
  lastEnrolledDate?: string;
  mdmProfileExpirationDate?: string;
  managementId?: string;
  timeZone?: string;
}

export interface MobileHardware {
  model?: string;
  modelIdentifier?: string;
  modelNumber?: string;
  serialNumber?: string;
  wifiMacAddress?: string;
  bluetoothMacAddress?: string;
  batteryLevel?: number;
  batteryHealth?: string;
  capacityMb?: number;
  availableSpaceMb?: number;
  usedSpacePercentage?: number;
}

export interface MobileUserAndLocation {
  username?: string;
  realName?: string;
  emailAddress?: string;
  position?: string;
  phoneNumber?: string;
  room?: string;
  building?: string; // mobile U&L returns resolved names (unlike computers)
  department?: string;
  buildingId?: string;
  departmentId?: string;
}

/** SECURITY (mobile) — statuses only; no keys. Note exact Jamf spellings. */
export interface MobileSecurity {
  dataProtected?: boolean;
  blockLevelEncryptionCapable?: boolean;
  fileLevelEncryptionCapable?: boolean;
  passcodePresent?: boolean;
  passcodeCompliant?: boolean;
  activationLockEnabled?: boolean;
  jailBreakDetected?: boolean;
  lostModeEnabled?: boolean;
}

export interface MobileNetwork {
  phoneNumber?: string;
  currentCarrierNetwork?: string;
  imei?: string;
  iccid?: string;
  roaming?: boolean;
}

export interface MobileExtensionAttribute {
  id?: string;
  name?: string;
  type?: string;
  value?: string[] | string;
}

export interface MobileDeviceInventory {
  mobileDeviceId?: string;
  id?: string;
  deviceType?: string; // iOS | tvOS | watchOS | visionOS
  general?: MobileGeneral;
  hardware?: MobileHardware;
  userAndLocation?: MobileUserAndLocation;
  security?: MobileSecurity;
  network?: MobileNetwork;
  extensionAttributes?: MobileExtensionAttribute[];
}

export interface MobileDeviceInventoryPage {
  totalCount: number;
  results: MobileDeviceInventory[];
}

/* ── Computer groups ─────────────────────────────────────────────────────────
 * List via GET /api/v1/groups (unified, gives membershipCount); members via the
 * classic GET /JSSResource/computergroups/id/{id} (works for smart AND static).
 */

/** Item from GET /api/v1/groups (GroupDtoV1). */
export interface GroupDtoV1 {
  groupJamfProId?: string;
  groupName?: string;
  groupType?: string; // COMPUTER | MOBILE
  smart?: boolean;
  membershipCount?: number;
}

export interface GroupsPage {
  totalCount: number;
  results: GroupDtoV1[];
}

/** Normalized computer-group summary used by the UI. */
export interface ComputerGroupSummary {
  id: string;
  name: string;
  smart: boolean;
  membershipCount?: number;
}

/** A member row from the classic computer_group.computers[] array. */
export interface ClassicGroupMember {
  id?: number | string;
  name?: string;
  serial_number?: string;
  mac_address?: string;
  /** Enriched from computers-inventory (USER_AND_LOCATION); not in the classic payload. */
  username?: string;
  realName?: string;
  /** True when the assigned-user lookup failed, so "no user" isn't shown as fact. */
  userLookupFailed?: boolean;
}

export interface ClassicComputerGroupResponse {
  computer_group?: {
    id?: number;
    name?: string;
    is_smart?: boolean;
    computers?: ClassicGroupMember[];
  };
}

interface MobileMemberFields {
  id?: number | string;
  name?: string;
  serial_number?: string;
  wifi_mac_address?: string;
  mac_address?: string;
  udid?: string;
}

/** May arrive as {…} or {mobile_device:{…}} depending on JSON/XML rendering. */
export interface ClassicMobileGroupMember extends MobileMemberFields {
  mobile_device?: MobileMemberFields;
}

export interface ClassicMobileDeviceGroupResponse {
  mobile_device_group?: {
    id?: number;
    name?: string;
    is_smart?: boolean;
    mobile_devices?: ClassicMobileGroupMember[];
  };
}

/* ── Server info ─────────────────────────────────────────────────────────── */

/** GET /api/v2/jamf-pro-information — feature-flag booleans (no `is` prefix). */
export interface JamfProInformation {
  vppTokenEnabled?: boolean;
  depAccountEnabled?: boolean;
  patchEnabled?: boolean;
  ssoSamlEnabled?: boolean;
  smtpEnabled?: boolean;
  cloudDeploymentsEnabled?: boolean;
  userMigrationEnabled?: boolean;
}

/** Classic GET /JSSResource/activationcode. */
export interface ActivationCodeResponse {
  activation_code?: { organization_name?: string; code?: string };
  organization_name?: string;
}

/* ── Users (Classic inventory people) ───────────────────────────────────────
 * The classic list serializes entries as either {id,name} or {user:{id,name}}
 * depending on JSON/XML rendering — normalize both in getUsers().
 */
export interface UserListEntry {
  id?: number;
  name?: string;
  user?: { id?: number; name?: string };
}

export interface UsersResponse {
  users?: UserListEntry[];
}

export interface UserSummary {
  id: string;
  name: string;
}

/* ── Policies & macOS configuration profiles (Classic API, catalog browsing) ── */

export interface ClassicNamedRef {
  id?: number | string;
  name?: string;
}

export interface ClassicListItem {
  id?: number;
  name?: string;
}

export interface PoliciesResponse {
  policies?: ClassicListItem[];
}

export interface PolicyScope {
  all_computers?: boolean;
  all_jss_users?: boolean;
  computers?: ClassicNamedRef[];
  computer_groups?: ClassicNamedRef[];
  buildings?: ClassicNamedRef[];
  departments?: ClassicNamedRef[];
  jss_users?: ClassicNamedRef[];
  jss_user_groups?: ClassicNamedRef[];
  exclusions?: {
    computers?: ClassicNamedRef[];
    computer_groups?: ClassicNamedRef[];
    buildings?: ClassicNamedRef[];
    departments?: ClassicNamedRef[];
    jss_users?: ClassicNamedRef[];
    jss_user_groups?: ClassicNamedRef[];
  };
}

export interface PolicyDetailResponse {
  policy?: {
    general?: {
      id?: number;
      name?: string;
      enabled?: boolean;
      trigger_checkin?: boolean;
      trigger_enrollment_complete?: boolean;
      trigger_login?: boolean;
      trigger_logout?: boolean;
      trigger_network_state_changed?: boolean;
      trigger_startup?: boolean;
      trigger_other?: string;
      frequency?: string;
      category?: ClassicNamedRef;
      site?: ClassicNamedRef;
    };
    scope?: PolicyScope;
    self_service?: { use_for_self_service?: boolean; self_service_display_name?: string };
    package_configuration?: { packages?: ClassicNamedRef[] };
    scripts?: ClassicNamedRef[];
  };
}

export interface ConfigurationProfilesResponse {
  os_x_configuration_profiles?: ClassicListItem[];
}

export interface ConfigurationProfileDetailResponse {
  os_x_configuration_profile?: {
    general?: {
      id?: number;
      name?: string;
      description?: string;
      category?: ClassicNamedRef;
      distribution_method?: string;
      user_removable?: boolean;
      level?: string;
      uuid?: string;
      redeploy_on_update?: string;
      /** Raw mobileconfig plist — may embed secrets; stripped on fetch, never shown. */
      payloads?: string;
    };
    scope?: PolicyScope;
    self_service?: { self_service_description?: string };
  };
}
