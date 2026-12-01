import { useEffect, useState } from "react";
import { List, Action, ActionPanel, Icon, Keyboard, Toast, showToast, Clipboard } from "@raycast/api";
import { hashText, hmacSha256, parseHashInput, detectAnyText, copyableText } from "./lib/pure";
import { usePrefill } from "./lib/prefill";

/** 占位行守卫：无真实结果时不写剪贴板（空串会清空用户现有的内容），Toast 提示 */
async function guardedUse(value: string): Promise<string | null> {
  const text = copyableText(value);
  if (text === null) await showToast(Toast.Style.Failure, "Nothing to copy");
  return text;
}

export default function Command() {
  const { text: prefill, loaded: prefillLoaded } = usePrefill(detectAnyText, true); // 原文注入：首尾空白参与哈希
  const [query, setQuery] = useState("");
  const [edited, setEdited] = useState(false); // 用户输入过即锁存：晚到的预填不得覆盖用户输入

  // 预填注入：仅在用户尚未输入时写入（与全部命令同一锁存语义）
  useEffect(() => {
    if (prefill && !edited) setQuery(prefill);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill]);
  const { text, key } = parseHashInput(query);
  const hasText = text.length > 0;
  const hasKey = key.length > 0;

  const rows: Array<{ id: string; subtitle: string; value: string }> = hasText
    ? [
        { id: "md5", subtitle: "MD5", value: hashText(text, "md5") },
        { id: "md5-upper", subtitle: "MD5 uppercase", value: hashText(text, "md5").toUpperCase() },
        { id: "sha1", subtitle: "SHA-1", value: hashText(text, "sha1") },
        { id: "sha1-upper", subtitle: "SHA-1 uppercase", value: hashText(text, "sha1").toUpperCase() },
        { id: "sha256", subtitle: "SHA-256", value: hashText(text, "sha256") },
        { id: "sha256-upper", subtitle: "SHA-256 uppercase", value: hashText(text, "sha256").toUpperCase() },
        { id: "sha512", subtitle: "SHA-512", value: hashText(text, "sha512") },
        { id: "sha512-upper", subtitle: "SHA-512 uppercase", value: hashText(text, "sha512").toUpperCase() },
        { id: "hmac", subtitle: hasKey ? "HMAC-SHA256" : "HMAC-SHA256 (add ` || key` to enable)", value: hasKey ? hmacSha256(key, text) : "" },
        {
          id: "hmac-upper",
          subtitle: hasKey ? "HMAC-SHA256 uppercase" : "HMAC-SHA256 uppercase (add ` || key` to enable)",
          value: hasKey ? hmacSha256(key, text).toUpperCase() : "",
        },
      ]
    : [];

  return (
    <List
      isLoading={!prefillLoaded}
      searchText={query}
      onSearchTextChange={(t) => {
        setEdited(true);
        setQuery(t);
      }}
      filtering={false}
      searchBarPlaceholder="text || key (leave key empty to skip HMAC)"
      isShowingDetail={false}
    >
      {hasText ? (
        rows.map((row) => (
          <List.Item
            key={row.id}
            id={row.id}
            icon={Icon.Hashtag}
            title={row.value || "—"}
            subtitle={row.subtitle}
            actions={
              <ActionPanel>
                {/* 先判断再复制：HMAC 未启用时该行为空，不得清空剪贴板 */}
                <Action
                  title="Copy"
                  icon={Icon.Clipboard}
                  onAction={async () => {
                    const text = await guardedUse(row.value);
                    if (text === null) return;
                    await Clipboard.copy(text);
                    await showToast(Toast.Style.Success, "Copied", text);
                  }}
                />
                <Action
                  title="Paste to Frontmost App"
                  icon={Icon.Clipboard}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  onAction={async () => {
                    const text = await guardedUse(row.value);
                    if (text === null) return;
                    await Clipboard.paste(text);
                  }}
                />
              </ActionPanel>
            }
          />
        ))
      ) : (
        <List.EmptyView
          title="Enter text to hash"
          description='Type text in the search bar; use "text || key" for HMAC (split on first ||, no trimming)'
          icon={Icon.Hashtag}
        />
      )}
    </List>
  );
}
