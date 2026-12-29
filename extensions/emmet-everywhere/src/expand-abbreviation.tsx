import {
  Action,
  ActionPanel,
  Clipboard,
  closeMainWindow,
  getPreferenceValues,
  Icon,
  List,
  popToRoot,
  PopToRootType,
  showHUD,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";
import { expandAbbreviation, type Expansion } from "./expansion";
import { moveCursor } from "./move-cursor";

function getIndent() {
  const { indentation } = getPreferenceValues<Preferences>();
  return indentation === "tab" ? "\t" : " ".repeat(Number(indentation));
}

const OUTPUT_HINT = { paste: "paste", copy: "copy", both: "paste and copy" };

export default function Command() {
  const { output, placeCursor, maxRepeat } = getPreferenceValues<Preferences>();
  const [abbreviation, setAbbreviation] = useState("");
  const [expansion, setExpansion] = useState<Expansion>();
  const html = expansion?.html;

  function handleChange(text: string) {
    setAbbreviation(text);
    // After an edit, Enter must expand again instead of pasting stale HTML.
    if (text !== abbreviation) setExpansion(undefined);
  }

  async function handleExpand() {
    try {
      setExpansion(expandAbbreviation(abbreviation.trim(), getIndent(), Number(maxRepeat)));
    } catch (error) {
      await showFailureToast(error, {
        title: "Invalid Emmet abbreviation",
        message: error instanceof Error ? error.message.split("\n")[0] : String(error),
      });
    }
  }

  async function handleCopy({ html }: Expansion) {
    await Clipboard.copy(html);
    await showHUD("Copied HTML to Clipboard", { clearRootSearch: true, popToRootType: PopToRootType.Immediate });
  }

  async function handlePaste({ html, cursor }: Expansion, alsoCopy = false) {
    // Pop to root last: it ends the command, so the cursor must be in place by then.
    await closeMainWindow({ popToRootType: PopToRootType.Suspended });
    try {
      if (alsoCopy) await Clipboard.copy(html);
      await Clipboard.paste(html);
    } catch (error) {
      // The window is already closed, so only a HUD is visible. Without popping to root, the user can retry.
      console.error(error);
      await showHUD("Could not paste HTML");
      return;
    }
    if (cursor && placeCursor) {
      try {
        await moveCursor(cursor);
      } catch (error) {
        console.error(error);
        await showHUD("Cursor not placed: allow Raycast under Privacy & Security → Accessibility and Automation");
      }
    }
    await popToRoot({ clearSearchBar: true });
  }

  return (
    <List
      filtering={false}
      searchText={abbreviation}
      onSearchTextChange={handleChange}
      searchBarPlaceholder="Emmet abbreviation, e.g. ul>li.item$*3"
      isShowingDetail={html !== undefined}
    >
      {abbreviation.trim() === "" ? (
        <List.EmptyView
          icon={Icon.Code}
          title="Type an Emmet abbreviation"
          description={`Press ⏎ to expand, ⏎ again to ${OUTPUT_HINT[output]} (change in settings)`}
        />
      ) : (
        <List.Item
          icon={Icon.Code}
          title={abbreviation}
          subtitle={html === undefined ? "⏎ to expand" : undefined}
          detail={html !== undefined && <List.Item.Detail markdown={"````html\n" + html + "\n````"} />}
          actions={
            <ActionPanel>
              {expansion === undefined ? (
                <Action title="Expand Abbreviation" icon={Icon.Wand} onAction={handleExpand} />
              ) : output === "copy" ? (
                <>
                  <Action title="Copy HTML" icon={Icon.CopyClipboard} onAction={() => handleCopy(expansion)} />
                  <Action title="Paste HTML" icon={Icon.Clipboard} onAction={() => handlePaste(expansion)} />
                </>
              ) : (
                <>
                  <Action
                    title={output === "both" ? "Paste and Copy HTML" : "Paste HTML"}
                    icon={Icon.Clipboard}
                    onAction={() => handlePaste(expansion, output === "both")}
                  />
                  <Action title="Copy HTML" icon={Icon.CopyClipboard} onAction={() => handleCopy(expansion)} />
                </>
              )}
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
