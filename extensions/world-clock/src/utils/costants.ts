import { Icon } from "@raycast/api";

const BASE_URL = "https://www.timeapi.io";
export const API_TIMEZONE_BY_IP = BASE_URL + "/api/timezone/ip";
export const API_IP_GEOLOCATION = "http://ip-api.com/json/";

export enum localStorageKey {
  STAR_TIMEZONE = "StarTimeZone",
  SHOW_DETAILS = "ShowDetails",
}

export const filterTag = [
  { title: "All", value: "All", icon: Icon.Globe },
  { title: "Starred", value: "Starred", icon: Icon.Stars },
  { title: "Search Results", value: "Other", icon: Icon.MagnifyingGlass },
];

export const icons = Object.values(Icon);

export const TIME_SECOND_TO_HOUR = 60 * 60;
