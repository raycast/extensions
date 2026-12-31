import { Action, ActionPanel, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { readAndCachePrinterStatus } from "../utils/printer-status-cache";
import {
  getPrinterStatusProps,
  getProgress,
  getWidgetTemperatures,
  openManagePrinter,
  usePrinterWidget,
} from "../utils/printer-widget";
import { getPrinters } from "../utils/printers";

const MAX_WIDGET_ITEMS = 12;

async function loadPrinters() {
  const printers = await getPrinters();
  return Promise.all(
    printers.slice(0, MAX_WIDGET_ITEMS).map(async (printer) => ({
      id: printer.id,
      name: printer.name,
      status: await readAndCachePrinterStatus(printer),
    })),
  );
}

export default function PrinterStatusWidget() {
  const { data, error, isLoading, revalidate } = usePrinterWidget(loadPrinters);
  const prefs = getPreferenceValues<Preferences.Widgets.PrinterStatus>();

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action title="Manage Printers" icon={Icon.Print} onAction={() => openManagePrinter()} />
          <Action title="Refresh Printer Status" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Could Not Load Printers" : "No Printers Configured"}
        subtitle={error ? "Try refreshing printer status" : "Add a printer in Manage Printer"}
      />
      {data?.map(({ id, name, status }) => (
        <Widget.List.Item
          key={id}
          id={id}
          title={name}
          {...getPrinterStatusProps(status)}
          accessories={[
            ...getProgress(status, prefs),
            ...(prefs.showTemperatures ? getWidgetTemperatures(status) : []),
          ]}
          actions={
            <ActionPanel>
              <Action title="Manage Printer" icon={Icon.Print} onAction={() => openManagePrinter(id)} />
              <Action title="Refresh Printer Status" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
