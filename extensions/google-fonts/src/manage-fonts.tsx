import { useCatalog } from "./hooks/useCatalog";
import { ManageFonts } from "./views/ManageFonts";

export default function Command() {
  const { families, isLoading, error, retry } = useCatalog();
  return <ManageFonts families={families} catalogLoading={isLoading} catalogError={error} retryCatalog={retry} />;
}
