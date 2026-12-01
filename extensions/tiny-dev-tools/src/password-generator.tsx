import { useRef, useState } from "react";
import { List, Action, ActionPanel, Icon, Keyboard, Toast, showToast, Clipboard } from "@raycast/api";
import { generatePassword, generatePassphrase, estimateBits, paramsFor, whichToRegenerate, type PasswordParams, type PasswordPreset } from "./lib/pure";
import { WORDLIST } from "./lib/wordlist";

const PWD_DEFAULT = 16;
const WORD_DEFAULT = 6;

const PRESETS: Array<{ id: PasswordPreset; label: string; hint: string }> = [
  { id: "say", label: "Easy to say", hint: "letters only" },
  { id: "read", label: "Easy to read", hint: "letters + digits, no ambiguous chars" },
  { id: "all", label: "All characters", hint: "letters + digits + symbols" },
];

/** 各档字符集大小（与 pure.ts classesFor 对应：say=52；read=62-6=56；all=91） */
const POOL_SIZE: Record<PasswordPreset, number> = { say: 52, read: 56, all: 91 };

function bitLabel(bits: number): string {
  if (bits < 45) return "Weak";
  if (bits < 70) return "Fair";
  return "Strong";
}

export default function Command() {
  const [query, setQuery] = useState("");
  const [preset, setPreset] = useState<PasswordPreset>("all");
  // 结果存 state、只在有效参数变化或显式重新生成时更新（spec「结果在参数不变时保持稳定」）。
  // 惰性初始化：首次渲染各生成一次；此后重渲染（Toast、焦点移动）不再触碰生成器
  const [password, setPassword] = useState(() => generatePassword({ length: PWD_DEFAULT, preset: "all" }));
  const [passphrase, setPassphrase] = useState(() => generatePassphrase(WORD_DEFAULT, WORDLIST));

  // 参数变化的入口只有三个（搜索栏、选预设、重新生成），在入口处按「哪些有效参数变了」决定重生成哪一行。
  // 上一组有效参数用 ref 记住；重渲染本身不触碰生成器
  const prev = useRef<PasswordParams>(paramsFor("", "all"));
  // force = 显式「重新生成」动作：参数不变也两行都换
  const applyParams = (next: PasswordParams, force = false) => {
    const rows = force ? { password: true, passphrase: true } : whichToRegenerate(prev.current, next);
    if (rows.password) setPassword(generatePassword({ length: next.pwdLen, preset: next.preset }));
    if (rows.passphrase) setPassphrase(generatePassphrase(next.wordCount, WORDLIST));
    prev.current = next;
  };

  const { pwdLen, wordCount } = paramsFor(query, preset);
  const pwdBits = estimateBits(pwdLen, POOL_SIZE[preset]);
  const ppBits = estimateBits(wordCount, WORDLIST.length);

  const pwdSub = `Password · ${pwdLen} chars · ~${Math.round(pwdBits)} bits ${bitLabel(pwdBits)}${pwdBits < 45 ? " · increase length for stronger output" : ""}`;
  const ppSub = `Passphrase · ${wordCount} words · ${Math.round(ppBits)} bits ${bitLabel(ppBits)}${ppBits < 45 ? " · more words for stronger output" : ""}`;

  return (
    <List
      searchText={query}
      onSearchTextChange={(t) => {
        setQuery(t);
        applyParams(paramsFor(t, preset));
      }}
      filtering={false}
      searchBarPlaceholder="Number to adjust length: password 8–64 / words 3–8 (empty = 16 chars / 6 words)"
      isShowingDetail={false}
    >
      {PRESETS.map((p) => (
        <List.Item
          key={p.id}
          id={`preset-${p.id}`}
          icon={p.id === preset ? Icon.CircleFilled : Icon.Circle}
          title={p.label}
          subtitle={`Preset · ${p.hint}${p.id === preset ? " · current" : ""}`}
          actions={
            <ActionPanel>
              <Action
                title="Use This Preset"
                icon={Icon.Check}
                onAction={() => {
                  if (p.id === preset) return; // 重复选用当前预设：参数没变，不重生成
                  setPreset(p.id);
                  applyParams(paramsFor(query, p.id)); // 预设只影响密码行
                }}
              />
            </ActionPanel>
          }
        />
      ))}

      <List.Item
        key="password"
        id="password"
        icon={Icon.Key}
        title={password}
        subtitle={pwdSub}
        actions={
          <ActionPanel>
            <Action.CopyToClipboard
              title="Copy"
              content={password}
              concealed
              onCopy={async () => {
                await showToast(Toast.Style.Success, "Password copied", `${pwdLen} chars · ${bitLabel(pwdBits)}`);
              }}
            />
            <Action
              title="Paste to Frontmost App"
              icon={Icon.Clipboard}
              shortcut={Keyboard.Shortcut.Common.Edit}
              onAction={async () => {
                await Clipboard.paste(password);
              }}
            />
            <Action
              title="Regenerate"
              icon={Icon.ArrowClockwise}
              shortcut={{ modifiers: ["cmd"], key: "r" }}
              onAction={() => applyParams(paramsFor(query, preset), true)}
            />
          </ActionPanel>
        }
      />

      <List.Item
        key="passphrase"
        id="passphrase"
        icon={Icon.Text}
        title={passphrase}
        subtitle={ppSub}
        actions={
          <ActionPanel>
            <Action.CopyToClipboard
              title="Copy"
              content={passphrase}
              concealed
              onCopy={async () => {
                await showToast(Toast.Style.Success, "Passphrase copied", `${wordCount} words · ${bitLabel(ppBits)}`);
              }}
            />
            <Action
              title="Paste to Frontmost App"
              icon={Icon.Clipboard}
              shortcut={Keyboard.Shortcut.Common.Edit}
              onAction={async () => {
                await Clipboard.paste(passphrase);
              }}
            />
            <Action
              title="Regenerate"
              icon={Icon.ArrowClockwise}
              shortcut={{ modifiers: ["cmd"], key: "r" }}
              onAction={() => applyParams(paramsFor(query, preset), true)}
            />
          </ActionPanel>
        }
      />
    </List>
  );
}
