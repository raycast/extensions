import { getPreferenceValues } from "@raycast/api";
import { useFetch } from "@raycast/utils";

const SCHEMA_VERSION = 1;

export type Answer = "prediction" | "tyres" | "strategy";
export type Compound = "SOFT" | "MEDIUM" | "HARD";

export type Round = {
  round: number;
  event: string;
  country: string;
  date: string;
  raced: boolean;
} & Record<Answer, boolean>;

export type Index = {
  seasons: { year: number; title: boolean; rounds: Round[] }[];
  next: { year: number; round: number } | null;
};

type Scores = { winner: number; podium: number; position_error: number };

export type Prediction = {
  order: {
    predicted: number;
    driver: string;
    name: string;
    team: string;
    qualified: number | null;
    finished: number | null;
  }[];
  season_record: {
    races: number;
    winners_called: number;
    winners_from_pole: number;
    podium_places_called: number;
    average_places_off: number;
    qualifying_order_places_off: number;
  } | null;
  model_error: { model: Scores; qualifying_order: Scores; method: string };
};

type TireError = {
  mean_abs_error_seconds_per_lap: number;
  straight_line_per_compound: number;
  assuming_no_wear: number;
  method: string;
};

export type Tires = {
  seconds_lost: Record<string, Partial<Record<Compound, { last_lap: number; stint_total: number }>>>;
  longest_predicted_laps: Partial<Record<Compound, number>>;
  model_error: TireError;
};

export type Plan = { tyres: string[]; pit_laps: number[]; gap_seconds: number | null; note: string | null };

export type Strategy = {
  laps: number;
  pit_loss_seconds: number;
  drivers: (Plan & { driver: string; name: string; finished: number; laps_completed: number })[];
  one_stop_plans: Plan[];
  two_stop_plans: Plan[];
  warnings: string[];
  model_error: TireError & { note: string };
};

export type Title = {
  after_round: number;
  event: string;
  decided: boolean;
  races_left: number;
  points_left: number;
  contenders: {
    driver: string;
    name: string;
    team: string;
    points: number;
    status: "Leader" | "Champion" | "In the fight";
    chance_percent: number | null;
    must_outscore_leader_by: number | null;
    leader_may_score_up_to: number | null;
    champion_by_winning_everything: boolean | null;
    clinch_round: number | null;
  }[];
  model_error: { favorite_average_chance: number; favorite_won_title: number; method: string };
};

async function parse<T>(response: Response): Promise<T> {
  if (!response.ok) throw new Error(`The data server answered ${response.status}`);
  const content = (await response.json()) as T & { schema_version?: number };
  if (content.schema_version !== SCHEMA_VERSION) {
    throw new Error("The data format has changed. Update the extension.");
  }
  return content;
}

/** Fetches a JSON file, or nothing while `path` is null. Shows the cached copy while it refreshes. */
export function useAnswer<T>(path: string | null) {
  const base = getPreferenceValues<Preferences>().baseUrl?.trim().replace(/\/+$/, "");
  const { data, error, isLoading, revalidate } = useFetch<T>(`${base}/${path}`, {
    parseResponse: parse<T>,
    execute: path !== null,
    failureToastOptions: { title: "Couldn't load Formula Analyst data" },
  });
  return {
    data: path === null ? undefined : data,
    error,
    // The hook starts loading one render late, which would flash the empty view.
    isLoading: path !== null && (isLoading || (!data && !error)),
    revalidate,
  };
}
