import { format } from "date-fns";
import { homedir } from "node:os";
import { join } from "node:path";

import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  confirmAlert,
  open,
  showInFinder,
  useNavigation,
} from "@raycast/api";

import { ApiCost } from "@/api/cost";
import { DetailsCost } from "@/components/costs/DetailsCost";
import { NoteCost } from "@/components/costs/NoteCost";
import { RenameCost } from "@/components/costs/RenameCost";
import { CostObject } from "@/types/cost";
import { openCommand } from "@/utils/commands";
import { costCategories } from "@/utils/costCategories";
import { costActions, costLabel, exchangeWarning } from "@/utils/costs";
import { safeFileName, saveFile } from "@/utils/files";
import { toPriceInput } from "@/utils/money";
import { Shortcuts } from "@/utils/shortcuts";
import { withToast } from "@/utils/toast";

/** Runs a request and reloads what it changed, like the `mutate` of a list. */
export type ReloadAfter = <T>(request: Promise<T>) => Promise<T>;

type Props = {
  cost: CostObject;
  reloadAfter: ReloadAfter;
  /** Leaves the details of a cost that no longer exists. */
  afterDelete?: () => void;
  /** Set in a list, as the details themselves have nothing more to show. */
  showsDetails?: boolean;
};

const toApiDate = (date: Date) => format(date, "yyyy-MM-dd");

export function ActionsCost({ cost, reloadAfter, afterDelete, showsDetails = false }: Props) {
  const { pop } = useNavigation();
  const { gross_price } = cost;
  const actions = costActions(cost);

  async function setAsPaid(date: Date) {
    const warning = exchangeWarning(cost);
    if (warning) {
      const isConfirmed = await confirmAlert({
        title: "Set as Paid",
        message: warning,
        icon: { source: Icon.BankNote, tintColor: Color.Orange },
        primaryAction: { title: "Set as Paid" },
      });
      if (!isConfirmed) return;
    }

    await withToast(
      {
        loading: "Setting as paid",
        success: "Successfully set as paid 🎉",
        failure: "Failed to set as paid 😥",
      },
      () => reloadAfter(ApiCost.setAsPaid(cost, toApiDate(date))),
    );
  }

  async function setAsUnpaid() {
    await withToast(
      {
        loading: "Setting as unpaid",
        success: "Successfully set as unpaid",
        failure: "Failed to set as unpaid 😥",
      },
      () => reloadAfter(ApiCost.setAsUnpaid(cost, toApiDate(new Date()))),
      (dueDate) => ({ message: dueDate ? `Due date: ${dueDate}` : undefined }),
    );
  }

  async function setCategory(categoryId: string) {
    await withToast(
      {
        loading: "Setting category",
        success: "Successfully set category 🎉",
        failure: "Failed to set category 😥",
      },
      () => reloadAfter(ApiCost.setCategory(cost, categoryId)),
    );
  }

  async function deleteCost() {
    const isConfirmed = await confirmAlert({
      title: "Delete Cost",
      message: "The cost and its files will be deleted from inFakt.",
      icon: { source: Icon.Trash, tintColor: Color.Red },
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!isConfirmed) return;

    const isDeleted = await withToast(
      {
        loading: "Deleting cost",
        success: "Successfully deleted cost 🎉",
        failure: "Failed to delete cost 😥",
      },
      () => reloadAfter(ApiCost.delete(cost)),
    );
    if (isDeleted) afterDelete?.();
  }

  async function downloadFiles() {
    await withToast(
      {
        loading: "Downloading file",
        success: "Saved to Downloads",
        failure: "Failed to download file 😥",
      },
      async () => {
        // The links to the files expire after a few minutes.
        const { attachments } = await ApiCost.get(cost.uuid);
        if (!attachments?.length) throw new Error("This cost has no file");

        const files: string[] = [];
        for (const attachment of attachments) {
          const content = await ApiCost.downloadFile(attachment);
          const name = safeFileName(attachment.file_name || cost.number || cost.uuid);
          files.push(await saveFile(join(homedir(), "Downloads"), name, content));
        }
        return files;
      },
      (files) => ({
        message: files.length > 1 ? `${files.length} files` : undefined,
        primaryAction: { title: "Open File", onAction: () => open(files[0]) },
        secondaryAction: { title: "Show in Finder", onAction: () => showInFinder(files[0]) },
      }),
    );
  }

  return (
    <ActionPanel>
      <ActionPanel.Section>
        {showsDetails ? (
          <Action.Push
            title="Show Details"
            icon={Icon.AppWindowSidebarRight}
            target={
              <DetailsCost
                uuid={cost.uuid}
                cost={cost}
                reloadAfter={reloadAfter}
                afterDelete={pop}
                navigationTitle={costLabel(cost)}
              />
            }
          />
        ) : null}
        <Action
          title="Download File"
          icon={Icon.Download}
          shortcut={Keyboard.Shortcut.Common.Save}
          onAction={downloadFiles}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {/* Second in the details, where ⌘⏎ must not change the cost. */}
        <Action.Push
          title="Add Note"
          icon={Icon.Paragraph}
          shortcut={Shortcuts.AddNote}
          target={<NoteCost cost={cost} reloadAfter={reloadAfter} />}
        />
        {actions.includes("pay") ? (
          <Action.PickDate
            title="Set as Paid…"
            icon={Icon.BankNote}
            type={Action.PickDate.Type.Date}
            shortcut={Shortcuts.SetAsPaid}
            onChange={(date) => setAsPaid(date ?? new Date())}
          />
        ) : null}
        {actions.includes("unpay") ? (
          <Action title="Set as Unpaid" icon={Icon.Undo} shortcut={Shortcuts.SetAsPaid} onAction={setAsUnpaid} />
        ) : null}
        {actions.includes("categorize") ? (
          <ActionPanel.Submenu title="Set Category" icon={Icon.Tag}>
            {costCategories.map(({ value, title, name }) => (
              <Action
                key={value}
                title={title}
                icon={name === cost.category ? Icon.CheckCircle : Icon.Circle}
                onAction={() => setCategory(value)}
              />
            ))}
          </ActionPanel.Submenu>
        ) : null}
        {actions.includes("rename") ? (
          <Action.Push
            title="Rename File"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Edit}
            target={<RenameCost cost={cost} reloadAfter={reloadAfter} />}
          />
        ) : null}
      </ActionPanel.Section>
      <ActionPanel.Section>
        {cost.number ? (
          <Action.CopyToClipboard
            title="Copy Document Number"
            content={cost.number}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        ) : null}
        {typeof gross_price === "number" ? (
          <Action.CopyToClipboard
            title="Copy Gross Price"
            content={toPriceInput(gross_price)}
            shortcut={Shortcuts.CopyDetail}
          />
        ) : null}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Upload Cost"
          icon={Icon.Upload}
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={() => openCommand("upload_cost")}
        />
        {actions.includes("delete") ? (
          <Action
            title="Delete Cost"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={deleteCost}
          />
        ) : null}
      </ActionPanel.Section>
    </ActionPanel>
  );
}
