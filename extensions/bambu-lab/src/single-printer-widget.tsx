import { Action, ActionPanel, environment, getPreferenceValues, Icon, LocalStorage, Widget } from "@raycast/api";
import { getAMSPreviewRows, getAMSTintColor, type AMSPreviewRow } from "./utils/ams";
import { getAMSPaletteAccessory } from "./utils/ams-palette";
import { getPrinterState, getTemperatures, hasActiveJob } from "./utils/printer-status";
import { readAndCachePrinterStatus } from "./utils/printer-status-cache";
import { getProgress, openManagePrinter, usePrinterWidget } from "./utils/printer-widget";
import { getPrinters } from "./utils/printers";

type SinglePrinterPreferences =
  | Preferences.Widgets.SinglePrinter1
  | Preferences.Widgets.SinglePrinter2
  | Preferences.Widgets.SinglePrinter3
  | Preferences.Widgets.SinglePrinter4;

const SELECTION_KEY = `widget-printer:${environment.entryPointName}`;
const MAX_WIDGET_ROWS = 12;
const ROWS_PER_WIDGET_COLUMN = 3;
const MAX_INLINE_AMS_COLORS = 4;
const BED_TEMPERATURE_SYMBOL = "▱";

function getAMSAccessories(row: AMSPreviewRow, usePalette: boolean): Widget.Accessory[] {
  if (!row.slots.length) return [{ text: "Empty" }];
  if (usePalette) return [getAMSPaletteAccessory(row)];

  return row.slots.map(({ color, tooltip }) => ({
    icon: color ? { source: Icon.CircleFilled, tintColor: getAMSTintColor(color) } : Icon.Circle,
    tooltip,
  }));
}

async function loadPrinter() {
  const [printers, selectedId] = await Promise.all([getPrinters(), LocalStorage.getItem<string>(SELECTION_KEY)]);
  const choices = printers.map(({ id, name, ipAddress }) => ({ id, name, ipAddress }));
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
  const { label, color } = getPrinterState(status);
  const activeJob = hasActiveJob(status);
  const job = prefs.showJob && activeJob ? status?.subtask_name : undefined;
  const progress = getProgress(status, prefs);
  const temperatures = prefs.showTemperatures ? getTemperatures(status) : [];
  const [firstTemperature, secondTemperature] = temperatures;
  const amsRows = prefs.showAms && !activeJob ? getAMSPreviewRows(status?.ams) : [];
  const usePalette = amsRows.flatMap(({ slots }) => slots).filter(({ color }) => color).length > MAX_INLINE_AMS_COLORS;
  const swatchRows = amsRows.filter(({ slots }) => slots.length > 0);
  const emptyAMSRows = amsRows.filter(({ slots }) => slots.length === 0);
  const summaryRowCount = firstTemperature ? 2 : 1;
  const rowsInLastColumn = (summaryRowCount + swatchRows.length) % ROWS_PER_WIDGET_COLUMN;
  // An Empty label shares column widths with the swatches above it. Keep it in the next column if needed.
  const spacerCount =
    !usePalette &&
    emptyAMSRows.length > 0 &&
    rowsInLastColumn > 0 &&
    swatchRows.slice(-rowsInLastColumn).some(({ slots }) => slots.length > 1)
      ? ROWS_PER_WIDGET_COLUMN - rowsInLastColumn
      : 0;
  const amsItems = [...swatchRows, ...Array<null>(spacerCount).fill(null), ...emptyAMSRows].slice(
    0,
    MAX_WIDGET_ROWS - summaryRowCount,
  );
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
      {printer && (
        <Widget.List.Item
          title={printer.name}
          icon={{ source: Icon.Print, tintColor: color }}
          subtitle={{ value: label, color }}
        />
      )}
      {job && <Widget.List.Item title="Print Job" subtitle={job} icon={Icon.Document} />}
      {progress.length > 0 && (
        <Widget.List.Item
          title={prefs.showProgress ? "Print Progress" : "Time Remaining"}
          icon={prefs.showProgress ? Icon.Gauge : Icon.Clock}
          accessories={progress}
        />
      )}
      {layers && <Widget.List.Item title="Layers" icon={Icon.Layers} accessories={[{ text: layers }]} />}
      {firstTemperature && (
        <Widget.List.Item
          icon={{
            value: firstTemperature.icon,
            tooltip: temperatures.map(({ tooltip, text }) => `${tooltip} · ${text}`).join("\n"),
          }}
          title={firstTemperature.text}
          subtitle={secondTemperature && `${BED_TEMPERATURE_SYMBOL} ${secondTemperature.text}`}
        />
      )}
      {amsItems.map((row, index) =>
        row ? (
          <Widget.List.Item key={row.id} title={row.title} accessories={getAMSAccessories(row, usePalette)} />
        ) : (
          <Widget.List.Item key={`spacer-${index}`} title="" />
        ),
      )}
    </Widget.List>
  );
}
