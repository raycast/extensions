import {
  Alert,
  Clipboard,
  confirmAlert,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
  Toast,
} from '@raycast/api'
import { loadProfileFromConfigurationFile } from '@scaleway/configuration-loader'
import type { Profile, Region, Zone } from '@scaleway/sdk-client'

type PreferenceValues = Profile & {
  profileName?: string
}

const { error } = console

const REGIONS: readonly Region[] = ['fr-par', 'nl-ams', 'pl-waw', 'it-mil']
const ZONES: readonly Zone[] = [
  'fr-par-1',
  'fr-par-2',
  'fr-par-3',
  'nl-ams-1',
  'nl-ams-2',
  'nl-ams-3',
  'pl-waw-1',
  'pl-waw-2',
  'pl-waw-3',
  'it-mil-1',
  'it-mil-2',
  'it-mil-3',
]

const isRegion = (value: string): value is Region => (REGIONS as readonly string[]).includes(value)
const isZone = (value: string): value is Zone => (ZONES as readonly string[]).includes(value)

// The config file exposes region/zone as plain strings; map them onto the
// sdk-client literal unions (an unknown value stays undefined).
const toRegion = (value: string | undefined): Region | undefined => {
  if (value !== undefined && isRegion(value)) {
    return value
  }
  return undefined
}

const toZone = (value: string | undefined): Zone | undefined => {
  if (value !== undefined && isZone(value)) {
    return value
  }
  return undefined
}

export const getErrorMessage = (e: unknown) => {
  if (e instanceof Error) {
    return e.message
  }

  return String(e)
}

export const showToastError = async (e: unknown, title: string) =>
  showToast({
    style: Toast.Style.Failure,
    title,
    message: getErrorMessage(e),
    primaryAction: {
      title: 'Open Preferences',
      onAction: () => {
        openExtensionPreferences().then().catch(error)
      },
    },
    secondaryAction: {
      title: 'Copy Error',
      onAction: () => {
        Clipboard.copy(getErrorMessage(e)).then().catch(error)
      },
    },
  })

export const showAlertError = async (e: unknown, title: string) => {
  const options: Alert.Options = {
    title,
    message: getErrorMessage(e),
    primaryAction: {
      style: Alert.ActionStyle.Destructive,
      title: 'Open Preferences',
      onAction: () => {
        openExtensionPreferences().then().catch(error)
      },
    },
  }
  await confirmAlert(options)
}

/**
 * Will use the setup preference of the user
 */
export const getPreferenceUser = (): Profile => {
  try {
    const { accessKey, secretKey, defaultOrganizationId, defaultRegion, defaultZone, profileName } =
      getPreferenceValues<PreferenceValues>()

    if (profileName) {
      try {
        const config = loadProfileFromConfigurationFile({
          profileName,
        })

        return {
          ...config,
          defaultRegion: toRegion(config.defaultRegion),
          defaultZone: toZone(config.defaultZone),
        }
      } catch {
        showAlertError(
          'Your profile is not well configure, check your file ~/.config/scw/config.yaml',
          `Profile Config ${profileName}`,
        ).catch(() => undefined)
      }
    }

    return {
      accessKey,
      secretKey,
      defaultOrganizationId,
      defaultRegion,
      defaultZone,
    }
  } catch (error_: unknown) {
    showAlertError(getErrorMessage(error_), 'Get Preferences').catch(() => undefined)

    throw new Error(getErrorMessage(error_), { cause: error_ })
  }
}
