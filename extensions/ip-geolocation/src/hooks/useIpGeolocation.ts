import { useCachedPromise } from "@raycast/utils";
import { getIPGeolocation, isEmpty } from "../utils/common-utils";
import net from "net";
import { IPGeolocationReadable } from "../types/ip-geolocation";
import { coordinatesFormat } from "../types/preferences";

function parseHost(input: string) {
  const value = input.trim();
  if (net.isIP(value)) return value;
  const address = value.replace(/^https?:\/\//i, "");
  const url = URL.parse(`http://${address}`);
  if (!url) return;
  const host = url.hostname;
  if (host.startsWith("[")) return host.slice(1, -1);
  // URL normalizes shortened and octal addresses, e.g. 127.1 becomes 127.0.0.1.
  if (net.isIPv4(host) && address.split(/[/?#]/, 1)[0].split("@").pop()?.split(":")[0] !== host) return;
  if (host.includes(".") && !host.includes("..") && !host.startsWith(".")) return host;
}

async function getGeolocation(host: string | undefined) {
  if (!host) return [];
  const ipGeolocation = await getIPGeolocation(host);

  if (ipGeolocation.status === "success") {
    const ipGeolocationReadable: IPGeolocationReadable = {
      IP: ipGeolocation.query,
      Location: `${ipGeolocation.country}, ${ipGeolocation.regionName}, ${ipGeolocation.city}${
        isEmpty(ipGeolocation.district) ? "" : ", " + ipGeolocation.district
      }${isEmpty(ipGeolocation.zip) ? "" : ", ZIP: " + ipGeolocation.zip}`, //country  regionName city districtGeoCoordinates: `${ipGeolocation.lon} , ${ipGeolocation.lat}`, //(lon,lat)
      GeoCoordinates:
        coordinatesFormat === "latLon"
          ? `${ipGeolocation.lat} , ${ipGeolocation.lon}` ////(lat,lon)
          : `${ipGeolocation.lon} , ${ipGeolocation.lat}`, ////(lon,lat)
      Timezone: ipGeolocation.timezone,
      AS: ipGeolocation.as.substring(0, ipGeolocation.as.indexOf(" ")),
      ISP: ipGeolocation.isp,
      Organization: ipGeolocation.org,
    };
    return Object.entries(ipGeolocationReadable);
  } else {
    return [];
  }
}

export function useIpGeolocation(searchContent: string) {
  return useCachedPromise(getGeolocation, [parseHost(searchContent)], {
    onError: (error) => console.error(error.message),
  });
}
