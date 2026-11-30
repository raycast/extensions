import { Action, ActionPanel, Clipboard, Form, Icon } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { COMPOSITION_NOTE, createStrengthSession, publishAnalysis, type StrengthAnalysis } from "./lib/strength-check";

function meter(score: number): string {
  return `${"●".repeat(score)}${"○".repeat(4 - score)}`;
}

export default function Command() {
  const mounted = useRef(true);
  const session = useRef(createStrengthSession({ readText: () => Clipboard.readText() }));
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [analysis, setAnalysis] = useState<StrengthAnalysis>({ status: "empty" });

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      session.current.clear();
      setPassword("");
      setAnalysis({ status: "empty" });
    };
  }, []);

  useEffect(() => {
    const token = session.current.generation;
    const value = password;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled || !mounted.current) {
        return;
      }
      const next = publishAnalysis(token, session.current.generation, value);
      if (next && mounted.current) {
        setAnalysis(next);
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [password]);

  function update(value: string): void {
    const token = session.current.generation;
    if (!session.current.setPassword(value, token)) {
      return;
    }
    setPassword(session.current.password);
  }

  function clear(): void {
    session.current.clear();
    setPassword("");
    setAnalysis({ status: "empty" });
  }

  const report = analysis.status === "ready" ? analysis.report : null;

  return (
    <Form
      enableDrafts={false}
      actions={
        <ActionPanel>
          <Action
            title={visible ? "Hide Password" : "Show Password"}
            icon={visible ? Icon.EyeDisabled : Icon.Eye}
            shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
            onAction={() => setVisible((current) => !current)}
          />
          <Action
            title="Paste Password"
            icon={Icon.Clipboard}
            shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
            onAction={() => {
              const token = session.current.generation;
              void session.current.paste().then((outcome) => {
                if (!mounted.current || outcome === "stale" || !session.current.isCurrent(token)) {
                  return;
                }
                setPassword(session.current.password);
              });
            }}
          />
          <Action
            title="Clear Password"
            icon={Icon.Trash}
            shortcut={{ modifiers: ["cmd"], key: "backspace" }}
            onAction={clear}
          />
        </ActionPanel>
      }
    >
      {visible ? (
        <Form.TextField
          id="password"
          title="Password"
          placeholder="A password to check"
          value={password}
          autoFocus
          onChange={update}
        />
      ) : (
        <Form.PasswordField
          id="password"
          title="Password"
          placeholder="A password to check"
          value={password}
          autoFocus
          onChange={update}
        />
      )}
      {analysis.status === "too-long" || analysis.status === "error" ? (
        <Form.Description title="Password" text={analysis.message} />
      ) : (
        <Form.Description
          title="Strength"
          text={report ? `${meter(report.score)} ${report.label}` : "Enter a password to check it on this Mac."}
        />
      )}
      {report ? (
        <>
          <Form.Description title="Guessing Resistance" text={report.guessingResistance} />
          <Form.Description title="Length" text={`${report.length}`} />
          <Form.Description
            title="Composition"
            text={`${report.composition.uppercase} uppercase, ${report.composition.lowercase} lowercase, ${report.composition.digits} digits, ${report.composition.symbols} symbols, ${report.composition.other} other. ${COMPOSITION_NOTE}`}
          />
          <Form.Description
            title="Patterns"
            text={
              report.patterns.length > 0
                ? report.patterns.join(", ")
                : "No dictionary word, keyboard pattern, repeat, or sequence found."
            }
          />
          <Form.Description title="Suggestions" text={report.recommendations.join(" ")} />
        </>
      ) : null}
    </Form>
  );
}
