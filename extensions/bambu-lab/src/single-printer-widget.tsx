import { Action, ActionPanel, environment, getPreferenceValues, Icon, LocalStorage, Widget } from "@raycast/api";
import { getAMSPreviewRows } from "./utils/ams";
import { getAMSPaletteAccessory } from "./utils/ams-palette";
import { hasActiveJob } from "./utils/printer-status";
import { readAndCachePrinterStatus } from "./utils/printer-status-cache";
import {
  getPrinterStatusProps,
  getProgress,
  getWidgetTemperatures,
  openManagePrinter,
  usePrinterWidget,
} from "./utils/printer-widget";
import { getPrinters } from "./utils/printers";

type SinglePrinterPreferences =
  | Preferences.Widgets.SinglePrinter1
  | Preferences.Widgets.SinglePrinter2
  | Preferences.Widgets.SinglePrinter3
  | Preferences.Widgets.SinglePrinter4;

const SELECTION_KEY = `widget-printer:${environment.entryPointName}`;
const MAX_WIDGET_ROWS = 12;

async function loadPrinter() {
  const [printers, selectedId] = await Promise.all([getPrinters(), LocalStorage.getItem<string>(SELECTION_KEY)]);
  const choices = printers.map(({ id, name, ipAddress, connection }) => ({
    id,
    name,
    ipAddress: connection === "cloud" ? "Bambu Cloud" : ipAddress,
  }));
  const selected = printers.find(({ id }) => id === selectedId);
  const { showAms } = getPreferenceValues<SinglePrinterPreferences>();
  const printer = selected && {
    id: selected.id,
    name: selected.name,
    status: await readAndCachePrinterStatus(selected, { waitForFullReport: showAms }),
  };
  return { choices, selectedId, printer };
}

export default function SinglePrinterWidget() {
  const { data, error, isLoading, revalidate } = usePrinterWidget(loadPrinter);
  const prefs = getPreferenceValues<SinglePrinterPreferences>();
  const printer = data?.printer;
  const choices = data?.choices ?? [];
  const status = printer?.status;
  const activeJob = hasActiveJob(status);
  const job = prefs.showJob && activeJob ? status?.subtask_name : undefined;
  const progress = getProgress(status, prefs);
  const temperatures = prefs.showTemperatures ? getWidgetTemperatures(status) : [];
  const amsRows = prefs.showAms && !activeJob ? getAMSPreviewRows(status?.ams) : [];
  const swatchRows = amsRows.filter(({ slots }) => slots.length > 0);
  const emptyAMSRows = amsRows.filter(({ slots }) => slots.length === 0);
  const summaryRowCount = temperatures.length ? 2 : 1;
  const amsItems = [...swatchRows, ...emptyAMSRows].slice(0, MAX_WIDGET_ROWS - summaryRowCount);
  const layer = status?.layer_num;
  const totalLayers = status?.total_layer_num;
  const layers =
    prefs.showLayers &&
    activeJob &&
    Number.isInteger(layer) &&
    typeof totalLayers === "number" &&
    Number.isInteger(totalLayers) &&
    totalLayers > 0
      ? `${layer} / ${totalLayers}`
      : undefined;

  let emptyTitle = data?.selectedId ? "Printer Removed" : "Choose a Printer";
  let emptySubtitle = "Use Choose Printer in the action menu";
  if (error) {
    emptyTitle = "Could Not Load Printers";
    emptySubtitle = "Try refreshing printer status";
  } else if (choices.length === 0) {
    emptyTitle = "No Printers Configured";
    emptySubtitle = "Add a printer in Manage Printer";
  }

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {printer && (
            <Action title="Manage Printer" icon={Icon.Print} onAction={() => openManagePrinter(printer.id)} />
          )}
          {choices.length > 0 && (
            <ActionPanel.Submenu title="Choose Printer" icon={Icon.List}>
              {choices.map(({ id, name, ipAddress }) => (
                <Action
                  key={id}
                  title={`${name} (${ipAddress})`}
                  icon={id === printer?.id ? Icon.Check : Icon.Print}
                  onAction={async () => {
                    await LocalStorage.setItem(SELECTION_KEY, id);
                    revalidate();
                  }}
                />
              ))}
            </ActionPanel.Submenu>
          )}
          {!printer && <Action title="Manage Printers" icon={Icon.Print} onAction={() => openManagePrinter()} />}
          <Action title="Refresh Printer Status" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={emptyTitle} subtitle={emptySubtitle} />
      {printer && <Widget.List.Item title={printer.name} {...getPrinterStatusProps(status)} />}
      {job && <Widget.List.Item title="Print Job" subtitle={job} icon={Icon.Document} />}
      {progress.length > 0 && (
        <Widget.List.Item
          title={prefs.showProgress ? "Print Progress" : "Time Remaining"}
          icon={prefs.showProgress ? Icon.Gauge : Icon.Clock}
          accessories={progress}
        />
      )}
      {layers && <Widget.List.Item title="Layers" icon={Icon.Layers} accessories={[{ text: layers }]} />}
      {temperatures.length > 0 && <Widget.List.Item title="Temp" accessories={temperatures} />}
      {amsItems.map((row) => (
        <Widget.List.Item
          key={row.id}
          title={row.title}
          accessories={[row.slots.length ? getAMSPaletteAccessory(row) : { text: "Empty" }]}
        />
      ))}
    </Widget.List>
  );
}
