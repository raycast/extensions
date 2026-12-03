import { ManageCommandHub } from "./ui/manage-command-hub";
import { useCatalog } from "./hooks/use-catalog";
import { useCommandHubConfig } from "./hooks/use-config";

export default function ManageCommandHubEntry() {
  const { catalog, isLoading: catalogLoading, error: catalogError, refresh } = useCatalog();
  const {
    config,
    isLoading: configLoading,
    storageError,
    updateConfig,
    replaceConfig,
    resetToDefaults,
  } = useCommandHubConfig({ catalog, catalogReady: !catalogLoading });

  return (
    <ManageCommandHub
      catalog={catalog}
      config={config}
      isLoading={configLoading || catalogLoading}
      storageError={storageError ?? catalogError?.message}
      updateConfig={updateConfig}
      replaceConfig={replaceConfig}
      resetToDefaults={resetToDefaults}
      refreshCatalog={refresh}
    />
  );
}
