import { useCatalog } from "./hooks/useCatalog";
import { ManageFonts } from "./views/ManageFonts";

export default function Command() {
  const { families, isLoading, error } = useCatalog();
  return <ManageFonts families={families} catalogLoading={isLoading} catalogError={error} />;
}
