import { useCallback, useEffect, useState } from "react";
import { createLocation, Location, LocationFormValues } from "../models/location.js";
import { loadLocations, saveLocations } from "../repositories/locations.js";

export function useLocations() {
  const [locations, setLocations] = useState<Location[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isReady, setIsReady] = useState(false);
  const [loadError, setLoadError] = useState<Error>();

  const reload = useCallback(async () => {
    setIsLoading(true);
    setIsReady(false);
    setLoadError(undefined);

    try {
      const loaded = (await loadLocations()) ?? [];

      setLocations(loaded);
      setIsReady(true);
    } catch (error: unknown) {
      setLoadError(error instanceof Error ? error : new Error("Could not load locations"));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const commit = useCallback(
    async (next: Location[]) => {
      if (!isReady) throw new Error("Locations are not ready to be changed");
      await saveLocations(next);
      setLocations(next);
    },
    [isReady],
  );

  const addLocation = useCallback(
    async (values: LocationFormValues) => {
      await commit([...locations, createLocation(values)]);
    },
    [locations, commit],
  );

  const updateLocation = useCallback(
    async (id: string, values: LocationFormValues) => {
      if (!locations.some((item) => item.id === id)) {
        throw new Error("That location no longer exists");
      }
      await commit(locations.map((item) => (item.id === id ? { ...item, ...values } : item)));
    },
    [locations, commit],
  );

  const removeLocation = useCallback(
    async (id: string) => {
      if (!locations.some((item) => item.id === id)) {
        throw new Error("That location no longer exists");
      }
      await commit(locations.filter((item) => item.id !== id));
    },
    [locations, commit],
  );

  return {
    locations,
    isLoading,
    isReady,
    loadError,
    reload,
    addLocation,
    updateLocation,
    removeLocation,
  };
}
