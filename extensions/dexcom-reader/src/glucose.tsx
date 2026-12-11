// fetchGlucoseData.tsx
import { Color, List, LocalStorage, getPreferenceValues } from "@raycast/api";
import { useEffect, useState } from "react";
import {
  usDexcomDataURL,
  dexcomDataURL,
  TREND_VALUE_MAPPING,
} from "./constants";
import { GlucoseData, LoadingState } from "./types";
import { showFailureToast } from "@raycast/utils";
import { authenticateWithDexcom, sessionKey } from "./api/auth";
import { fetchGlucoseData } from "./api/fetchGlucoseData";
import { AxiosResponse, isAxiosError } from "axios";
import { UpdateCredentialsAction } from "./actions";
import { MGDL, threshold, toUnit } from "./lib/readings";

export default function FetchGlucoseData() {
  const [glucoseData, setGlucoseData] = useState<GlucoseData[]>([]);
  const [loadingState, setLoadingState] = useState(LoadingState.Loading);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const preferences = getPreferenceValues<Preferences>();
  const mmol = preferences.unit === "mmol/L";
  const lo = threshold(preferences.low, MGDL.defaultLow, mmol);
  const hi = threshold(preferences.high, MGDL.defaultHigh, mmol);

  // A colored tag for where a reading sits against the Low and High settings, like the chart widget's colors.
  function rangeTag(value: number): List.Item.Accessory {
    if (value < lo) return { tag: { value: "Low", color: Color.Red } };
    if (value > hi) return { tag: { value: "High", color: Color.Yellow } };
    return { tag: { value: "In range", color: Color.Green } };
  }

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async (attempt = 0) => {
    try {
      let sessionId = await LocalStorage.getItem<string>(
        sessionKey(preferences.accountName, preferences.isNorthAmerica),
      );

      if (!sessionId) {
        sessionId = await authenticateWithDexcom(
          preferences.accountName,
          preferences.password,
          preferences.isNorthAmerica,
        );

        if (!sessionId) {
          setLoadingState(LoadingState.Error);
          setErrorMessage("Failed to authenticate with Dexcom");
          return;
        }
      }

      setLoadingState(LoadingState.Loading);

      const dexcomUrl = preferences.isNorthAmerica
        ? usDexcomDataURL
        : dexcomDataURL;

      const response: AxiosResponse = await fetchGlucoseData(
        sessionId,
        dexcomUrl,
      );

      if (response.status !== 200) {
        setLoadingState(LoadingState.Error);
        setErrorMessage(`Error fetching data: ${response.statusText}`);
        throw new Error(`Error fetching data: ${response.statusText}`);
      }

      setGlucoseData(response.data);
      setLoadingState(LoadingState.Success);
    } catch (error) {
      // Sign in again once, in case the session expired. Not when Dexcom is limiting requests,
      // since that only adds more of them.
      const rateLimited = isAxiosError(error) && error.response?.status === 429;
      if (attempt === 0 && !rateLimited) {
        const sessionId = await authenticateWithDexcom(
          preferences.accountName,
          preferences.password,
          preferences.isNorthAmerica,
        );
        if (sessionId) return fetchData(1);
      }
      const message = rateLimited
        ? "Dexcom is limiting requests. Try again in a few minutes."
        : String(error);
      await showFailureToast({
        title: "Error fetching glucose data",
        message,
      });
      setLoadingState(LoadingState.Error);
      setErrorMessage(message);
    }
  };

  if (loadingState === LoadingState.Error) {
    return (
      <List>
        <List.Item
          title="Error"
          subtitle={errorMessage ?? "Unknown error"}
          actions={<UpdateCredentialsAction fetchData={fetchData} />}
        />
      </List>
    );
  }

  return (
    <List isLoading={loadingState === LoadingState.Loading}>
      {glucoseData.map((data) => (
        <List.Item
          key={data.DT}
          title={`${toUnit(data.Value, mmol)} ${TREND_VALUE_MAPPING[data.Trend as keyof typeof TREND_VALUE_MAPPING]}`}
          accessories={[rangeTag(toUnit(data.Value, mmol))]}
          subtitle={new Date(
            parseInt(data.DT.match(/\d+/)?.[0] ?? "0", 10),
          ).toLocaleString()}
          actions={<UpdateCredentialsAction fetchData={fetchData} />}
        />
      ))}
    </List>
  );
}
