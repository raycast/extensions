import {
  Action,
  ActionPanel,
  AI,
  closeMainWindow,
  Color,
  environment,
  Form,
  getPreferenceValues,
  getSelectedText,
  Icon,
  List,
  LocalStorage,
  open,
  popToRoot,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { runAppleScript } from "@raycast/utils";

import { useEffect, useMemo, useState } from "react";

import { YoutubeTranscript } from "youtube-transcript";
import AdvancedURIPluginNotInstalled from "./components/Notifications/AdvancedURIPluginNotInstalled";
import { NoVaultFoundMessage } from "./components/Notifications/NoVaultFoundMessage";
import { GET_ACTIVE_APP_SCRIPT, GET_LINK_FROM_BROWSER_SCRIPT, SUPPORTED_BROWSERS } from "./scripts/browser";
import { SUMMARY_PROMPT } from "./utils/constants";

import { urlToMarkdown, useObsidianVaults, vaultPluginCheck } from "./utils/utils";

import { DestinationPicker } from "./components/DestinationPicker";
import { writeCapture } from "./utils/writeCapture";

export default function Capture() {
  const canAccessAI = environment.canAccess(AI);
  const { ready, vaults: allVaults } = useObsidianVaults();
  const { openObsidian = true } = getPreferenceValues<Preferences.Capture>();
  const vaults = useMemo(
    () => (openObsidian ? vaultPluginCheck(allVaults, "obsidian-advanced-uri")[0] : allVaults),
    [allVaults, openObsidian]
  );
  const [vaultPath, setVaultPath] = useState<string>();
  const [folder, setFolder] = useState<string>();
  const [title, setTitle] = useState("");
  const hasDuplicateName = (name: string) => allVaults.filter((v) => v.name === name).length > 1;
  const activeVault = vaults.find((v) => v.path === vaultPath);

  useEffect(() => {
    async function restoreDestination() {
      const [savedVault, savedPath] = await Promise.all([
        LocalStorage.getItem<string>("vault"),
        LocalStorage.getItem<string>("path"),
      ]);
      // A previously selected vault may no longer have Advanced URI enabled.
      // Resolve legacy names across all registered vaults before checking eligibility.
      const matches = allVaults.filter((v) => v.name === savedVault);
      const savedPathOrName = matches.length === 1 ? matches[0].path : savedVault;
      const saved = vaults.find((v) => v.path === savedPathOrName);
      setVaultPath(savedVault ? saved?.path : vaults[0]?.path);
      setFolder(saved ? savedPath ?? "inbox" : "inbox");
    }
    if (ready) restoreDestination().catch(() => setFolder("inbox"));
  }, [ready, allVaults, vaults]);

  const formatData = (
    content?: string,
    link?: string,
    highlight?: string,
    includePageContents = false,
    includeSummary = false
  ) => {
    const data = [];
    if (content) {
      data.push(content);
    }
    if (link) {
      data.push(`[${resourceInfo}](${link})`);
    }
    if (highlight) {
      data.push(`> ${selectedText}`);
    }
    if (includeSummary) {
      data.push(`---\n\n${summary}\n\n---`);
    }
    if (includePageContents) {
      data.push(pageContent);
    }
    return data.join("\n\n");
  };

  async function createNewNote({ fileName, content, link, path, highlight }: Form.Values) {
    try {
      if (!activeVault) throw new Error("Choose a vault before capturing.");
      if (!fileName.trim()) throw new Error("Enter a note title.");
      const data = formatData(content, link, highlight, includePageContents, includeSummary);
      if (openObsidian) {
        if (!activeVault.id && hasDuplicateName(activeVault.name)) {
          throw new Error("Cannot identify this vault. Disable Open Obsidian After Capture to save by path.");
        }
        const destination = [path, fileName].filter(Boolean).map(encodeURIComponent).join("/");
        const target = `obsidian://advanced-uri?vault=${encodeURIComponent(
          activeVault.id ?? activeVault.name
        )}&filepath=${destination}&data=${encodeURIComponent(data)}&mode=append`;
        await open(target);
      } else {
        await writeCapture(activeVault.path, path, fileName, data);
      }
      await Promise.allSettled([LocalStorage.setItem("vault", activeVault.path), LocalStorage.setItem("path", path)]);
      popToRoot();
      closeMainWindow();
      showHUD("Note Captured", { clearRootSearch: true });
    } catch (e) {
      showToast({
        style: Toast.Style.Failure,
        title: "Failed to capture",
        message: e instanceof Error ? e.message : String(e),
      });
    }
  }

  const [selectedText, setSelectedText] = useState<string>("");
  const [includeHighlight, setIncludeHighlight] = useState<boolean>(true);
  const [includeSummary, setIncludeSummary] = useState<boolean>(false);
  const [pageContent, setPageContent] = useState<string>("");
  const [pageContentMessage, setPageContentMessage] = useState<string>();
  const [summary, setSummary] = useState<string>("");
  const [selectedResource, setSelectedResource] = useState<string>("");
  const [includePageContents, setIncludePageContents] = useState<boolean>(false);
  const [resourceInfo, setResourceInfo] = useState<string>("");

  useEffect(() => {
    const setText = async () => {
      try {
        const activeApp = await runAppleScript(GET_ACTIVE_APP_SCRIPT);
        if (SUPPORTED_BROWSERS.includes(activeApp)) {
          const linkInfoStr = await runAppleScript(GET_LINK_FROM_BROWSER_SCRIPT(activeApp));
          const [url, title] = linkInfoStr.split("\t");
          if (url && title) {
            setSelectedResource(url);
            setResourceInfo(title);
            setContent(url);
          }
        }
      } catch (error) {
        console.log(error);
      }

      try {
        const data = await getSelectedText();
        if (data) {
          setSelectedText(data);
        }
      } catch (error) {
        console.log(error);
      }
    };

    const setContent = async (url: string) => {
      try {
        if (url.includes("youtube.com")) {
          setPageContentMessage("Include video transcript");
          const captions = await YoutubeTranscript.fetchTranscript(url);
          const formattedCaptions = captions
            .map((caption) => {
              return caption.text;
            })
            .join("\n");
          setPageContent(formattedCaptions);
        } else {
          setPageContentMessage("Include page content");
          const markdown = await urlToMarkdown(url);
          setPageContent(markdown);
        }
      } catch (error) {
        console.error(error);
        showToast({
          title: "Failed to fetch page content",
          style: Toast.Style.Failure,
        });
      }
    };
    setText();
  }, []);

  useEffect(() => {
    const generateSummary = async () => {
      showToast({
        style: Toast.Style.Animated,
        title: "Generating Summary",
      });
      const summary = await AI.ask(SUMMARY_PROMPT + pageContent);
      setSummary(summary);
      if (summary) {
        showToast({
          style: Toast.Style.Success,
          title: "Summary captured",
        });
      }
    };
    if (includeSummary) {
      generateSummary();
    }
  }, [includeSummary]);

  useEffect(() => {
    if (selectedText && selectedResource) {
      showToast({
        style: Toast.Style.Success,
        title: "Highlighted text, Source captured",
      });
    } else if (selectedText) {
      showToast({
        style: Toast.Style.Success,
        title: "Highlighted text captured",
      });
    } else if (selectedResource) {
      showToast({
        style: Toast.Style.Success,
        title: "Link captured",
      });
    } else if (pageContent) {
      showToast({
        style: Toast.Style.Success,
        title: "Page contents captured",
      });
    }
  }, [selectedText, selectedResource, pageContent]);

  if (!ready || folder === undefined) {
    return <List isLoading={true}></List>;
  } else if (allVaults.length === 0) {
    return <NoVaultFoundMessage />;
  } else if (vaults.length === 0) {
    return <AdvancedURIPluginNotInstalled />;
  } else {
    return (
      <Form
        actions={
          <ActionPanel>
            <Action.SubmitForm title="Capture" icon={Icon.Checkmark} onSubmit={createNewNote} />
            <Action
              title="Clear Capture"
              icon={Icon.Trash}
              shortcut={{ modifiers: ["opt"], key: "backspace" }}
              onAction={() => {
                setResourceInfo("");
                setSelectedResource("");
                setSelectedText("");
                showToast({
                  style: Toast.Style.Success,
                  title: "Capture Cleared",
                });
              }}
            />
            {activeVault && (
              <Action.Push
                title="Choose Note or Folder"
                icon={Icon.Folder}
                target={
                  <DestinationPicker
                    vaultPath={activeVault.path}
                    onSelect={(path, note) => {
                      setFolder(path);
                      if (note !== undefined) setTitle(note);
                    }}
                  />
                }
              />
            )}
          </ActionPanel>
        }
      >
        <Form.Dropdown
          id="vault"
          title="Vault"
          value={activeVault?.path ?? ""}
          onChange={(value) => {
            if (value && value !== activeVault?.path) {
              setVaultPath(value);
              setFolder("");
              setTitle("");
            }
          }}
        >
          {!activeVault && <Form.Dropdown.Item value="" title="Choose a vault…" />}
          {vaults.map((vault) => (
            <Form.Dropdown.Item
              key={vault.key}
              value={vault.path}
              title={hasDuplicateName(vault.name) ? vault.path : vault.name}
              icon="🧳"
            />
          ))}
        </Form.Dropdown>
        <Form.TextField
          id="path"
          title="Storage Path"
          placeholder="Vault root"
          value={folder}
          onChange={setFolder}
          info="Leave empty for the vault root or use Choose Note or Folder in Actions."
        />
        <Form.TextField
          title="Title"
          id="fileName"
          value={title}
          onChange={setTitle}
          placeholder="Title for the resource"
          autoFocus
        />

        {selectedText && (
          <Form.Checkbox
            id="highlight"
            title="Include Highlight"
            label=""
            value={includeHighlight}
            onChange={setIncludeHighlight}
          />
        )}
        {pageContent && (
          <Form.Checkbox
            id="page-contents"
            title={pageContentMessage}
            label=""
            value={includePageContents}
            onChange={setIncludePageContents}
          />
        )}
        {canAccessAI && pageContent && (
          <Form.Checkbox
            id="summary"
            title="Include AI Summary"
            label=""
            value={includeSummary}
            onChange={setIncludeSummary}
          />
        )}
        <Form.TextArea title="Note" id="content" placeholder={"Notes about the resource"} />
        {selectedResource && resourceInfo && (
          <Form.TagPicker id="link" title="Link" defaultValue={[selectedResource]}>
            <Form.TagPicker.Item
              value={selectedResource}
              title={resourceInfo}
              icon={{ source: Icon.Circle, tintColor: Color.Red }}
            />
          </Form.TagPicker>
        )}
        {selectedText && includeHighlight && <Form.Description title="Highlight" text={selectedText} />}
      </Form>
    );
  }
}
