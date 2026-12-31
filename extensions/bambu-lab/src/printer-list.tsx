import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  List,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import { type ReactElement, type ReactNode, useRef } from "react";
import { CloudPrinterForm } from "./cloud-printer-form";
import { getAMSPreviewRows } from "./utils/ams";
import { getAMSPaletteAccessory } from "./utils/ams-palette";
import { formatTime } from "./utils/format";
import {
  getPrinterLight,
  getPrinterState,
  getPrintProgress,
  getTemperatures,
  hasActiveJob,
} from "./utils/printer-status";
import {
  getCachedPrinterPreview,
  PRINTER_STATUS_CACHE_TTL_MS,
  readAndCachePrinterStatus,
} from "./utils/printer-status-cache";
import { getPrinters, removePrinter, savePrinter } from "./utils/printers";
import { Printer, PrinterSettings, PrinterStatus } from "./utils/types";

export function PrinterForm({
  printer,
  onSaved,
  closeParent,
}: {
  printer?: Printer;
  onSaved: () => void;
  /** Closes the form that opened this one, so saving returns to the printer list. */
  closeParent?: () => void;
}) {
  const { pop, push } = useNavigation();
  const isSaving = useRef(false);
  const required = (value: string | undefined) => (value?.trim() ? undefined : "This field is required.");
  const { handleSubmit, itemProps } = useForm<PrinterSettings>({
    initialValues: {
      name: printer?.name ?? "",
      ipAddress: printer?.ipAddress ?? "",
      serialNumber: printer?.serialNumber ?? "",
      accessCode: printer?.accessCode ?? "",
      useAmsDefault: printer?.useAmsDefault ?? false,
    },
    validation: { name: required, ipAddress: required, serialNumber: required, accessCode: required },
    async onSubmit(values) {
      if (isSaving.current) return;
      isSaving.current = true;
      try {
        await savePrinter(
          {
            name: values.name.trim(),
            ipAddress: values.ipAddress.trim(),
            serialNumber: values.serialNumber.trim(),
            accessCode: values.accessCode.trim(),
            useAmsDefault: values.useAmsDefault,
          },
          printer?.id,
        );
        onSaved();
        closeParent?.();
        pop();
      } catch (error) {
        await showFailureToast(error, { title: "Could Not Save Printer" });
      } finally {
        isSaving.current = false;
      }
    },
  });

  return (
    <Form
      navigationTitle={printer ? "Edit Printer" : "Add Printer"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={printer ? "Save Printer" : "Add Printer"} onSubmit={handleSubmit} />
          {printer && printer.connection !== "cloud" && (
            <Action
              title="Switch to Bambu Cloud"
              icon={Icon.Cloud}
              onAction={() => push(<CloudPrinterForm printer={printer} onSaved={onSaved} closeParent={pop} />)}
            />
          )}
        </ActionPanel>
      }
    >
      <Form.TextField title="Name" placeholder="Workshop A1" {...itemProps.name} />
      <Form.TextField title="IP Address" placeholder="192.168.1.50" {...itemProps.ipAddress} />
      <Form.TextField title="Serial Number" placeholder="00M00A1B2C3D" {...itemProps.serialNumber} />
      <Form.PasswordField
        title="Access Code"
        placeholder="12345678"
        info="Find this code in the printer's LAN Mode settings."
        {...itemProps.accessCode}
      />
      <Form.Checkbox title="Use AMS" label="Use AMS by Default" {...itemProps.useAmsDefault} />
    </Form>
  );
}

interface PrinterRowProps {
  printer: Printer;
  showStatusPreview: boolean;
  renderActions: (status: PrinterStatus | undefined, refreshStatus: () => void) => ReactNode;
}

function PrinterRow({ printer, showStatusPreview, renderActions }: PrinterRowProps) {
  const forceRefresh = useRef(false);
  const {
    data: currentStatus,
    isLoading,
    revalidate,
  } = usePromise(
    async (device: Printer) => {
      const refreshRequested = forceRefresh.current;
      forceRefresh.current = false;
      const cached = getCachedPrinterPreview(device);
      const age = cached ? Date.now() - cached.savedAt : Infinity;
      if (
        !refreshRequested &&
        cached &&
        cached.status.ams !== undefined &&
        age >= 0 &&
        age < PRINTER_STATUS_CACHE_TTL_MS
      ) {
        return cached.status;
      }
      return readAndCachePrinterStatus(device, { waitForFullReport: true });
    },
    [printer],
    { execute: showStatusPreview, onError: () => {} },
  );
  const cachedStatus = showStatusPreview && isLoading ? getCachedPrinterPreview(printer)?.status : undefined;
  const status = currentStatus ?? cachedStatus;
  const { label, color } =
    !status && isLoading ? { label: "Checking…", color: Color.SecondaryText } : getPrinterState(status);
  const { on: lightOn } = getPrinterLight(status?.lights_report);
  const progress = getPrintProgress(status);
  const amsColors = getAMSPreviewRows(status?.ams)
    .filter(({ slots }) => slots.some(({ color }) => color))
    .map(getAMSPaletteAccessory);

  const details: string[] = [];
  if (status && hasActiveJob(status)) {
    if (status.subtask_name) details.push(status.subtask_name.replace(/\.(gcode\.)?3mf$/i, ""));
    if (status.mc_remaining_time && status.mc_remaining_time > 0) {
      details.push(`Time remaining · ${formatTime(status.mc_remaining_time)}`);
    }
    if (status.layer_num !== undefined && status.total_layer_num) {
      details.push(`Layer ${status.layer_num} / ${status.total_layer_num}`);
    }
  }
  if (status && isLoading) details.push("Last reported status · Updating");

  function refreshStatus() {
    forceRefresh.current = true;
    void revalidate();
  }

  return (
    <List.Item
      id={printer.id}
      icon={Icon.Print}
      title={printer.name}
      subtitle={
        printer.connection === "cloud"
          ? printer.cloud
            ? "Bambu Cloud"
            : "Bambu Cloud · Sign In Needed"
          : printer.ipAddress
      }
      keywords={[printer.serialNumber]}
      accessories={
        showStatusPreview
          ? [
              {
                tag: { value: label, color },
                tooltip: details.length ? details.join("\n") : undefined,
              },
              ...(progress ? [progress] : []),
              ...getTemperatures(status),
              ...(lightOn === undefined
                ? []
                : [
                    {
                      icon: lightOn ? { source: Icon.LightBulb, tintColor: Color.Yellow } : Icon.LightBulbOff,
                      tooltip: lightOn ? "Light On" : "Light Off",
                    },
                  ]),
              ...amsColors,
            ]
          : []
      }
      actions={<ActionPanel>{renderActions(status, refreshStatus)}</ActionPanel>}
    />
  );
}

interface PrinterListProps {
  actionTitle: string;
  actionIcon: Icon;
  initialPrinterId?: string;
  showStatusPreview?: boolean;
  renderPrinter: (printer: Printer, refreshStatus?: () => void) => ReactElement;
  renderStatusActions?: (printer: Printer, status: PrinterStatus | undefined, refreshStatus: () => void) => ReactNode;
  /** Hides cloud printers, for commands that need the printer's LAN services. */
  lanOnly?: boolean;
}

export function PrinterList({
  actionTitle,
  actionIcon,
  initialPrinterId,
  showStatusPreview = false,
  renderPrinter,
  renderStatusActions,
  lanOnly = false,
}: PrinterListProps) {
  const { data, error, isLoading, revalidate } = usePromise(async () => {
    const printers = await getPrinters();
    return lanOnly ? printers.filter((printer) => printer.connection !== "cloud") : printers;
  });
  const initialPrinter = initialPrinterId && data?.find((printer) => printer.id === initialPrinterId);
  if (initialPrinter) return renderPrinter(initialPrinter);

  const addPrinter = (
    <>
      <Action.Push
        title="Add Printer"
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        target={<PrinterForm onSaved={revalidate} />}
      />
      {!lanOnly && (
        <Action.Push title="Add Cloud Printer" icon={Icon.Cloud} target={<CloudPrinterForm onSaved={revalidate} />} />
      )}
    </>
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search printers…">
      {error ? (
        <List.EmptyView
          title="Could Not Load Printers"
          actions={
            <ActionPanel>
              <Action title="Retry" onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Print}
          title={data?.length ? "No Matching Printers" : "No Printers Configured"}
          actions={<ActionPanel>{addPrinter}</ActionPanel>}
        />
      )}
      {data?.map((printer) => (
        <PrinterRow
          key={JSON.stringify([printer.id, printer.ipAddress, printer.serialNumber])}
          printer={printer}
          showStatusPreview={showStatusPreview}
          renderActions={(status, refreshStatus) => (
            <>
              <Action.Push title={actionTitle} icon={actionIcon} target={renderPrinter(printer, refreshStatus)} />
              {showStatusPreview && (
                <Action
                  title="Refresh Printer Status"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={refreshStatus}
                />
              )}
              {renderStatusActions?.(printer, status, refreshStatus)}
              {addPrinter}
              <Action.Push
                title="Edit Printer"
                icon={Icon.Pencil}
                target={
                  printer.connection === "cloud" ? (
                    <CloudPrinterForm printer={printer} onSaved={revalidate} />
                  ) : (
                    <PrinterForm printer={printer} onSaved={revalidate} />
                  )
                }
              />
              <Action
                title="Remove Printer"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={async () => {
                  if (
                    !(await confirmAlert({
                      title: `Remove ${printer.name}?`,
                      primaryAction: { title: "Remove Printer", style: Alert.ActionStyle.Destructive },
                    }))
                  )
                    return;

                  try {
                    await removePrinter(printer.id);
                    revalidate();
                  } catch (error) {
                    await showFailureToast(error, { title: "Could Not Remove Printer" });
                  }
                }}
              />
            </>
          )}
        />
      ))}
    </List>
  );
}
