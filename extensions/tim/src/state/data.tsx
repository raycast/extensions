import { useCachedPromise } from "@raycast/utils";
import { createContext, useContext } from "react";

import { getData } from "../lib/tim";

const useTimData = () => useCachedPromise(getData);
const DataContext = createContext<ReturnType<typeof useTimData> | undefined>(undefined);

export const DataProvider: React.FC<React.PropsWithChildren<object>> = ({ children }) => {
  const cached = useTimData();

  return <DataContext.Provider value={cached}>{children}</DataContext.Provider>;
};

export const useData = () => {
  const data = useContext(DataContext);
  if (!data) {
    throw new Error("useData without DataProvider in tree");
  }

  return data;
};
