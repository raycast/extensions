// src/tools/mozilla-vpn-control.ts

import { open } from '@raycast/api';
import type { Tool } from '@raycast/api';
import { fetchCurrentIP } from '../utils/fetchCurrentIP';
import { refreshMenuBar } from '../utils/menuBar';
import {
  CityLocation,
  CountryLocation,
  describeLocation,
  describeState,
  findCity,
  vpn,
} from '../utils/vpnCli';

/**
 * Input parameters for controlling Mozilla VPN.
 */
type VpnControlInput = {
  /**
   * The action to perform with Mozilla VPN:
   * - 'connect': Connect to the VPN, optionally targeting a specific country/city.
   * - 'disconnect': Disconnect the active VPN connection.
   * - 'status': Check current VPN connection status, active location, and external IP.
   * - 'list': List all available VPN countries.
   * - 'list_cities': List all available cities in a country (requires `country`).
   * - 'list_servers': List all available servers in a country or city (requires `country`).
   * - 'change_server': Change the configured VPN server without connecting.
   * - 'open_account': Open the Mozilla/Firefox Account management and subscription portal in your default browser (e.g. 'Open Account', 'Open My Account', 'Manage subscription').
   */
  action?:
    | 'connect'
    | 'disconnect'
    | 'status'
    | 'list'
    | 'list_cities'
    | 'list_servers'
    | 'change_server'
    | 'open_account';
  /**
   * Country name or country code (e.g. 'USA', 'Germany', 'UK', 'ca').
   * Required for list_cities, list_servers, and when connecting/switching to a specific country.
   */
  country?: string;
  /**
   * City name (e.g. 'Seattle', 'Berlin', 'London').
   * Optional filter for connect, change_server, or list_servers.
   */
  city?: string;
  /**
   * Whether to automatically connect to the VPN after changing the server location. Defaults to true for connect requests.
   */
  connect_after_change?: boolean;
  /**
   * Multi-hop only: the country to enter the VPN through, when the user asks to connect to one place "via" or "through" another. `country` and `city` are always the exit location.
   */
  entry_country?: string;
  /**
   * Multi-hop only: the city to enter the VPN through. Requires `entry_country`.
   */
  entry_city?: string;
  /**
   * Set to false to turn multi-hop off. Leave out otherwise, so the current multi-hop setting is kept.
   */
  multi_hop?: boolean;
};

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const COUNTRY_ALIASES: Record<string, string[]> = {
  usa: ['usa', 'us', 'united states', 'united states of america'],
  uk: [
    'uk',
    'gb',
    'gbr',
    'united kingdom',
    'great britain',
    'britain',
    'england',
  ],
  germany: ['germany', 'de', 'deu', 'deutschland'],
  netherlands: ['netherlands', 'nl', 'holland'],
  switzerland: ['switzerland', 'ch', 'swiss'],
  sweden: ['sweden', 'se', 'sverige'],
  spain: ['spain', 'es', 'españa'],
  france: ['france', 'fr'],
  italy: ['italy', 'it', 'italia'],
  japan: ['japan', 'jp'],
  canada: ['canada', 'ca'],
  australia: ['australia', 'au'],
  brazil: ['brazil', 'br', 'brasil'],
};

async function findCountryFromLocations(
  countryName: string,
  locations: CountryLocation[]
): Promise<CountryLocation | null> {
  const query = countryName.trim().toLowerCase();

  // Find canonical key from alias dictionary if present
  let matchedCanonical: string | null = null;
  for (const [canonical, aliases] of Object.entries(COUNTRY_ALIASES)) {
    if (canonical === query || aliases.includes(query)) {
      matchedCanonical = canonical;
      break;
    }
  }

  // 1. Direct exact match against client country name or countryCode
  let country = locations.find(
    (loc) =>
      loc.country.toLowerCase() === query ||
      loc.countryCode.toLowerCase() === query
  );

  // 2. Exact match against alias group
  if (!country && matchedCanonical) {
    const aliasGroup = COUNTRY_ALIASES[matchedCanonical];
    country = locations.find((loc) => {
      const locCountry = loc.country.toLowerCase();
      const locCode = loc.countryCode.toLowerCase();
      return (
        locCountry === matchedCanonical ||
        locCode === matchedCanonical ||
        aliasGroup.includes(locCountry) ||
        aliasGroup.includes(locCode)
      );
    });
  }

  // 3. Prefix match against country name (minimum 3 characters to avoid short code collisions)
  if (!country && query.length > 2) {
    country = locations.find((loc) =>
      loc.country.toLowerCase().startsWith(query)
    );
  }

  // 4. Whole-word boundary match against country name (minimum 3 characters)
  if (!country && query.length > 2) {
    const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escapedQuery}\\b`, 'i');
    country = locations.find((loc) => regex.test(loc.country));
  }

  return country || null;
}

/** Find a city by name, or any city in the country if no name is given. */
async function pickCity(
  locations: CountryLocation[],
  countryName: string,
  cityName?: string
): Promise<CityLocation> {
  const country = await findCountryFromLocations(countryName, locations);
  if (!country) throw new Error(`Country "${countryName}" not found`);

  const query = cityName?.trim().toLowerCase();
  const city = query
    ? (country.cities.find((c) => c.cityName.toLowerCase() === query) ??
      country.cities.find((c) => c.cityName.toLowerCase().includes(query)))
    : country.cities[Math.floor(Math.random() * country.cities.length)];
  if (!city) {
    throw new Error(
      query
        ? `City "${cityName}" not found in ${country.country}`
        : `No other city is available in ${country.country}`
    );
  }
  return city;
}

const changesMultiHop = (input: VpnControlInput) =>
  Boolean(input.entry_country || input.entry_city) || input.multi_hop === false;

/** Switch location, connecting if asked to (or if already connected). */
async function switchServer(
  input: VpnControlInput,
  connect?: boolean
): Promise<string> {
  const locations = await vpn.getServers();
  const current = await vpn.getStatus();
  const without = (excluded?: CityLocation | null) =>
    locations.map((country) => ({
      ...country,
      cities: country.cities.filter((c) => c !== excluded),
    }));

  // undefined keeps the current multi-hop setting, null turns it off
  let entry: CityLocation | null | undefined;
  if (input.entry_city && !input.entry_country) {
    throw new Error('Please also specify the country of the entry city');
  } else if (input.entry_country && input.entry_city) {
    entry = await pickCity(locations, input.entry_country, input.entry_city);
  } else if (!input.entry_country && input.multi_hop === false) {
    entry = null;
  }

  let city: CityLocation | undefined;
  if (input.country) {
    // Entry and exit must differ, so a random exit city must not be the entry
    const keptEntry =
      current.entry && entry === undefined && !input.entry_country
        ? findCity(locations, current.entry.countryCode, current.entry.city)
        : undefined;
    city = await pickCity(
      input.city ? locations : without(entry ?? keptEntry),
      input.country,
      input.city
    );
  } else {
    // Only multi-hop is changing, so keep the current exit city
    city = findCity(locations, current.serverCountryCode, current.serverCity);
    if (!city) throw new Error(`${current.serverCity} is no longer available`);
  }
  if (input.entry_country && !input.entry_city) {
    entry = await pickCity(without(city), input.entry_country);
  }

  try {
    const status = await vpn.changeServer(city, { connect, entry });
    const message = `VPN server switched to ${describeLocation(status)}.`;
    if (!status.isActive) return `${message}\nThe VPN is not connected.`;
    if (connect === false) {
      return `${message}\nThe current connection stays on the previous server until you reconnect.`;
    }
    return `${message}\nVPN connected successfully.\nNew IP address: ${await fetchCurrentIP()}`;
  } finally {
    await refreshMenuBar();
  }
}

function detectActionFromInput(
  input: VpnControlInput
):
  | 'connect'
  | 'disconnect'
  | 'status'
  | 'list'
  | 'change_server'
  | 'list_cities'
  | 'list_servers'
  | 'open_account' {
  // If action is explicitly provided, normalize and inspect
  if (input.action) {
    const rawAction = (input.action as string)
      .toLowerCase()
      .replace(/[-_\s]+/g, '_')
      .trim();
    if (
      rawAction === 'open_account' ||
      rawAction === 'account' ||
      rawAction === 'open_my_account' ||
      rawAction.includes('account')
    ) {
      return 'open_account';
    }
    if (
      rawAction === 'disconnect' ||
      rawAction === 'deactivate' ||
      rawAction === 'stop'
    ) {
      return 'disconnect';
    }
    if (
      rawAction === 'connect' ||
      rawAction === 'activate' ||
      rawAction === 'start'
    ) {
      return 'connect';
    }
    if (
      rawAction === 'change_server' ||
      rawAction === 'server' ||
      rawAction === 'switch_server'
    ) {
      return 'change_server';
    }
    if (rawAction === 'list_cities' || rawAction === 'cities') {
      return 'list_cities';
    }
    if (rawAction === 'list_servers' || rawAction === 'servers') {
      return 'list_servers';
    }
    if (
      rawAction === 'list' ||
      rawAction === 'countries' ||
      rawAction === 'list_countries'
    ) {
      return 'list';
    }
    if (rawAction === 'status' || rawAction === 'info' || rawAction === 'ip') {
      return 'status';
    }
    return rawAction as
      | 'connect'
      | 'disconnect'
      | 'status'
      | 'list'
      | 'change_server'
      | 'list_cities'
      | 'list_servers'
      | 'open_account';
  }

  // Check if country or city was passed containing account keywords
  if (
    (input.country && input.country.toLowerCase().includes('account')) ||
    (input.city && input.city.toLowerCase().includes('account'))
  ) {
    return 'open_account';
  }

  // Default to status if no parameters
  if (!input.country && !input.city && !changesMultiHop(input)) {
    return 'status';
  }

  // If we have location parameters, default to connect
  return 'connect';
}

async function handleCountryCityOperation(
  input: VpnControlInput,
  action: 'list_cities' | 'list_servers'
): Promise<string> {
  if (!input.country) {
    const actionText = action === 'list_cities' ? 'cities' : 'servers';
    return `Please specify a country to list ${actionText} for. Example: 'Show ${actionText} in USA'`;
  }

  try {
    const locations = await vpn.getServers();
    const country = await findCountryFromLocations(input.country, locations);

    if (!country) {
      return `Country "${input.country}" not found. Use 'list countries' to see available countries.`;
    }

    if (action === 'list_cities') {
      if (!country.cities.length) {
        return `No cities available in ${country.country}.`;
      }
      const cityNames = country.cities
        .map((cityItem: CityLocation) => cityItem.cityName)
        .sort();
      return `Cities available in ${country.country}: ${cityNames.join(', ')}`;
    }

    // list_servers action
    if (input.city) {
      const cityFound = country.cities.find(
        (cityItem: CityLocation) =>
          cityItem.cityName.toLowerCase() === input.city!.toLowerCase() ||
          cityItem.cityName.toLowerCase().includes(input.city!.toLowerCase())
      );

      if (!cityFound) {
        return `City "${input.city}" not found in ${country.country}. Available cities: ${country.cities.map((cityItem: CityLocation) => cityItem.cityName).join(', ')}`;
      }

      if (!cityFound.servers.length) {
        return `No servers available in ${cityFound.cityName}, ${country.country}.`;
      }

      return `Servers in ${cityFound.cityName}, ${country.country}:\n${cityFound.servers.map((server) => `• ${server}`).join('\n')}`;
    } else {
      let result = `Servers in ${country.country}:\n\n`;
      for (const cityItem of country.cities) {
        if (cityItem.servers.length > 0) {
          result += `${cityItem.cityName}:\n`;
          result +=
            cityItem.servers.map((server) => `• ${server}`).join('\n') + '\n\n';
        }
      }
      return result.trim();
    }
  } catch (error) {
    const actionText = action === 'list_cities' ? 'cities' : 'servers';
    return `Failed to retrieve ${actionText}: ${errorText(error)}`;
  }
}

export const confirmation: Tool.Confirmation<VpnControlInput> = async (
  input
) => {
  const action = detectActionFromInput(input);
  if (action === 'disconnect') return { message: 'Disconnect Mozilla VPN?' };

  const switchesServer =
    (action === 'change_server' || action === 'connect') &&
    (Boolean(input.country) || changesMultiHop(input)) &&
    input.connect_after_change !== false;
  if (!switchesServer) return undefined;

  // Ask when the status is unknown too, since the VPN may be on
  const isOff = await vpn.getStatus().then(
    (status) => status.state === 'off',
    () => false
  );
  return isOff
    ? undefined
    : {
        message:
          'Switch server? The VPN disconnects for a few seconds, so your traffic is briefly unprotected.',
      };
};

/**
 * Control Mozilla VPN: connect, disconnect, check connection status, and list or select server locations.
 */
export default async function tool(input: VpnControlInput): Promise<string> {
  const action = detectActionFromInput(input);

  switch (action) {
    case 'open_account': {
      try {
        const accountUrl = 'https://accounts.firefox.com/';

        try {
          await open(accountUrl);
        } catch {
          const { execFile } = await import('child_process');
          execFile('open', [accountUrl]);
        }

        return `Opened Mozilla account portal in browser: ${accountUrl}`;
      } catch (error) {
        return `Failed to open account portal: ${errorText(error)}`;
      }
    }

    case 'disconnect': {
      try {
        await vpn.setActive(false);
        return 'Mozilla VPN disconnected successfully.';
      } catch (error) {
        return `Failed to disconnect Mozilla VPN: ${errorText(error)}`;
      } finally {
        await refreshMenuBar();
      }
    }

    case 'status': {
      try {
        const status = await vpn.getStatus();
        const ip = await fetchCurrentIP();
        return `VPN is currently ${describeState(status.state).label.toLowerCase()}.\nServer: ${describeLocation(status)}\nIP address: ${ip}`;
      } catch (error) {
        return `Failed to retrieve VPN status: ${errorText(error)}`;
      }
    }

    case 'list': {
      try {
        const locations = await vpn.getServers();
        if (!locations.length) {
          return 'No VPN countries are currently available.';
        }
        const countryNames = locations.map((loc) => loc.country).sort();
        return `Available VPN countries: ${countryNames.join(', ')}`;
      } catch (error) {
        return `Failed to retrieve country list: ${errorText(error)}`;
      }
    }

    case 'list_cities': {
      return await handleCountryCityOperation(input, 'list_cities');
    }

    case 'list_servers': {
      return await handleCountryCityOperation(input, 'list_servers');
    }

    case 'connect': {
      const country = input.country?.trim().toLowerCase();
      try {
        if (
          changesMultiHop(input) ||
          (country &&
            !['connect', 'activate', 'start', 'vpn'].includes(country))
        ) {
          return await switchServer(input, input.connect_after_change ?? true);
        }
        const status = await vpn.setActive(true);
        return `VPN connected using your last configuration.\nServer: ${describeLocation(status)}\nNew IP address: ${await fetchCurrentIP()}`;
      } catch (error) {
        return `Failed to connect VPN: ${errorText(error)}`;
      } finally {
        await refreshMenuBar();
      }
    }

    case 'change_server': {
      if (!input.country && !changesMultiHop(input)) {
        return 'Please specify a country to change the VPN server to (e.g. "Change server to Germany").';
      }
      try {
        return await switchServer(input, input.connect_after_change);
      } catch (error) {
        return `Failed to change VPN server: ${errorText(error)}`;
      }
    }

    default: {
      return "I'm not sure what you want to do. Please specify an action like connect, disconnect, status, or list countries.";
    }
  }
}
