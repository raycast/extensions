export interface PluginActionInfo {
  plugin_id: string;
  action_id: string;
  title: string;
  description?: string;
  command: string[];
  contexts?: string[];
}

export interface PluginInfo {
  plugin_id: string;
  name: string;
  version: string;
  description?: string;
  manifest_path: string;
  plugin_root: string;
  enabled: boolean;
  warnings?: string[];
}

interface PluginActionSource extends Omit<PluginActionInfo, "plugin_id" | "action_id"> {
  id?: string;
  action_id?: string;
  plugin_id?: string;
}

/** Flatten the actions embedded in `herdr plugin list --json` into stable records. */
export function collectPluginActions(
  plugins: Array<PluginInfo & { actions?: PluginActionSource[] }>,
): PluginActionInfo[] {
  return plugins.flatMap((plugin) =>
    (plugin.actions || []).flatMap((action) => {
      const actionId = action.action_id || action.id;
      if (!actionId) return [];
      return [
        {
          ...action,
          plugin_id: action.plugin_id || plugin.plugin_id,
          action_id: actionId,
        },
      ];
    }),
  );
}
