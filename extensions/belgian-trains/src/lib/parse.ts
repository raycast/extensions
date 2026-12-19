import { ApiError } from "./errors";
import type { Connection, Departure, Leg, Station, StopEvent, Transfer } from "./types";

type Json = Record<string, unknown>;

function invalid(what: string): ApiError {
  return new ApiError("invalid-response", `The response from iRail is missing ${what}.`);
}

function object(value: unknown, what: string): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw invalid(what);
  return value as Json;
}

function array(value: unknown, what: string): unknown[] {
  if (!Array.isArray(value)) throw invalid(what);
  return value;
}

function text(value: unknown, what: string): string {
  if (typeof value !== "string" || value === "") throw invalid(what);
  return value;
}

function optionalText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** iRail V1 sends numbers as strings. */
function number(value: unknown, what: string): number {
  const parsed = typeof value === "number" ? value : typeof value === "string" && value !== "" ? Number(value) : NaN;
  if (!Number.isFinite(parsed)) throw invalid(what);
  return parsed;
}

function flag(value: unknown): boolean {
  return value === "1" || value === 1;
}

function vehicleName(event: Json): string {
  const info = event.vehicleinfo as Json | undefined;
  return optionalText(info?.shortname) || optionalText(event.vehicle).replace(/^BE\.NMBS\./, "");
}

function platformOf(event: Json): { platform: string; platformChanged: boolean } {
  const info = event.platforminfo as Json | undefined;
  return {
    platform: optionalText(event.platform) || optionalText(info?.name) || "?",
    platformChanged: info?.normal === "0" || info?.normal === 0,
  };
}

function stopEvent(value: unknown, what: string): StopEvent {
  const event = object(value, what);
  const stationInfo = (event.stationinfo ?? {}) as Json;
  const direction = event.direction as Json | undefined;
  return {
    station: text(event.station, `${what}.station`),
    stationId: optionalText(stationInfo.id),
    time: number(event.time, `${what}.time`),
    delay: number(event.delay ?? 0, `${what}.delay`),
    ...platformOf(event),
    canceled: flag(event.canceled),
    walking: flag(event.walking),
    vehicle: vehicleName(event),
    direction: optionalText(direction?.name),
  };
}

export function parseStations(payload: unknown): Station[] {
  const stations = array(object(payload, "a JSON object").station, "station[]").map((value) => {
    const station = object(value, "station[]");
    const name = text(station.name, "station[].name");
    return { id: text(station.id, "station[].id"), name, standardName: optionalText(station.standardname) || name };
  });
  if (stations.length === 0) throw invalid("stations");
  return stations;
}

export function parseConnections(payload: unknown): Connection[] {
  return array(object(payload, "a JSON object").connection, "connection[]").map((value, index) => {
    const connection = object(value, "connection[]");
    const departure = stopEvent(connection.departure, "connection[].departure");
    const arrival = stopEvent(connection.arrival, "connection[].arrival");
    const vias = connection.vias as Json | undefined;

    const legs: Leg[] = [];
    const transfers: Transfer[] = [];
    let from = departure;
    for (const item of vias ? array(vias.via, "vias.via[]") : []) {
      const via = object(item, "vias.via[]");
      const to = stopEvent(via.arrival, "via.arrival");
      legs.push({ from, to, walking: from.walking });
      from = stopEvent(via.departure, "via.departure");
      transfers.push({
        station: text(via.station, "via.station"),
        seconds: number(via.timebetween, "via.timebetween"),
      });
    }
    legs.push({ from, to: arrival, walking: from.walking });

    const alerts = (connection.alerts as Json | undefined)?.alert;
    return {
      id: `${optionalText(connection.id) || index}-${departure.time}-${departure.vehicle}`,
      duration: number(connection.duration, "connection[].duration"),
      departure,
      arrival,
      legs,
      transfers,
      alerts: Array.isArray(alerts) ? alerts.map((a) => optionalText((a as Json).header)).filter(Boolean) : [],
    };
  });
}

export function parseLiveboard(payload: unknown): Departure[] {
  const departures = object(object(payload, "a JSON object").departures, "departures");
  // A quiet station reports number "0"; only then may the array be absent.
  if (departures.departure === undefined && number(departures.number, "departures.number") === 0) return [];
  return array(departures.departure, "departures.departure[]").map((value, index) => {
    const departure = object(value, "departures.departure[]");
    const time = number(departure.time, "departure.time");
    const vehicle = vehicleName(departure);
    return {
      id: `${index}-${time}-${vehicle}`,
      destination: text(departure.station, "departure.station"),
      time,
      delay: number(departure.delay ?? 0, "departure.delay"),
      ...platformOf(departure),
      canceled: flag(departure.canceled),
      left: flag(departure.left),
      vehicle,
    };
  });
}
