import { Action, ActionPanel, Clipboard, Form, Icon, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { createDefaultConfig } from "./lib/defaults";
import { evaluateProfilePolicy, policyStateLabel } from "./lib/policy-compliance";
import { isPasswordType } from "./lib/modes";
import { builtinProfiles, profileFromActiveMode, type PasswordProfile } from "./lib/profiles";
import { showSafeFailure } from "./show-safe-failure";
import { createRaycastConfigStore, createRaycastProfileStore, createRaycastVisibilityStore } from "./lib/storage";
import { COMPOSITION_NOTE, createStrengthSession, publishAnalysis, type StrengthAnalysis } from "./lib/strength-check";
import { type PasswordConfig } from "./lib/types";
import { interactiveRecovery } from "./lib/validate";
import { visibilityMessage } from "./lib/visibility";

function meter(score: number): string {
  return `${"●".repeat(score)}${"○".repeat(4 - score)}`;
}

export default function Command() {
  const mounted = useRef(true);
  const session = useRef(createStrengthSession({ readText: () => Clipboard.readText() }));
  const [password, setPassword] = useState("");
  const [analysis, setAnalysis] = useState<StrengthAnalysis>({ status: "empty" });
  const [policyId, setPolicyId] = useState("none");
  const [sessionVisible, setSessionVisible] = useState<boolean | null>(null);
  const visibilityStore = useRef(createRaycastVisibilityStore());
  const settingsQuery = usePromise(async () => {
    const [loadedProfiles, loadedConfig, loadedVisibility] = await Promise.all([
      createRaycastProfileStore().load(),
      createRaycastConfigStore().load(),
      visibilityStore.current.load(),
    ]);
    return {
      profiles: loadedProfiles.status === "valid" ? loadedProfiles.profiles : [],
      config: interactiveRecovery(loadedConfig).config,
      visibility: loadedVisibility,
    };
  });
  const profiles = settingsQuery.data?.profiles ?? [];
  const currentConfig = settingsQuery.data?.config ?? createDefaultConfig();
  const loadedVisibility = settingsQuery.data?.visibility;
  const visibilityWritable =
    loadedVisibility === undefined || loadedVisibility.status === "valid" || loadedVisibility.status === "missing";
  const storedVisible =
    loadedVisibility?.status === "valid" || loadedVisibility?.status === "missing"
      ? loadedVisibility.preferences.strength
      : false;
  const visible = sessionVisible ?? storedVisible;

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
  const recoveryPolicy = policyId === "current" && !isPasswordType(currentConfig.type);
  const selectedPolicy = recoveryPolicy ? null : policyProfile(policyId, profiles, currentConfig);
  const compliance = selectedPolicy && password.length > 0 ? evaluateProfilePolicy(password, selectedPolicy) : null;

  return (
    <Form
      enableDrafts={false}
      isLoading={settingsQuery.isLoading}
      actions={
        <ActionPanel>
          <Action
            title={visible ? "Hide Password" : "Show Password"}
            icon={visible ? Icon.EyeDisabled : Icon.Eye}
            shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
            onAction={() => setSessionVisible(!visible)}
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
          <Action
            title="Save Visibility Default"
            icon={Icon.Gear}
            onAction={() => {
              void (async () => {
                if (!visibilityWritable) {
                  await showSafeFailure(visibilityMessage("read-only"));
                  return;
                }
                const loaded = await visibilityStore.current.load();
                if (loaded.status !== "valid" && loaded.status !== "missing") {
                  await showSafeFailure(
                    visibilityMessage(loaded.status === "unsupported-version" ? "read-only" : "corrupt"),
                  );
                  return;
                }
                const saved = await visibilityStore.current.save(loaded.revision, {
                  ...loaded.preferences,
                  strength: visible,
                });
                if (!saved.ok) {
                  await showSafeFailure(visibilityMessage(saved.reason));
                  return;
                }
                await showToast({ style: Toast.Style.Success, title: "Visibility default saved" });
              })();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="policy" title="Policy" value={policyId} storeValue={false} onChange={setPolicyId}>
        <Form.Dropdown.Item value="none" title="No Policy" />
        <Form.Dropdown.Item value="current" title="Current Generator Settings" />
        {builtinProfiles().map((profile) => (
          <Form.Dropdown.Item key={profile.id} value={profile.id} title={profile.name} />
        ))}
        {profiles.map((profile) => (
          <Form.Dropdown.Item key={profile.id} value={profile.id} title={profile.name} />
        ))}
      </Form.Dropdown>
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
      {recoveryPolicy ? (
        <Form.Description
          title="Policy"
          text="Recovery codes are not a password policy. Choose a password profile to check this password."
        />
      ) : null}
      {compliance ? (
        <>
          <Form.Separator />
          <Form.Description title="Policy" text={policyStateLabel(compliance.state)} />
          {compliance.requirements.map((item) => (
            <Form.Description
              key={item.id}
              title={item.label}
              text={`${requirementLabel(item.status)}. ${item.detail}`}
            />
          ))}
          <Form.Description
            title="Strength and Policy"
            text="These results are independent. A compliant password can still be weak, and a strong password can still violate a policy."
          />
        </>
      ) : null}
    </Form>
  );
}

function requirementLabel(status: "passed" | "failed" | "cannot-evaluate" | "not-applicable"): string {
  if (status === "passed") {
    return "Passed";
  }
  if (status === "failed") {
    return "Failed";
  }
  if (status === "cannot-evaluate") {
    return "Cannot evaluate";
  }
  return "Not applicable";
}

function policyProfile(
  policyId: string,
  profiles: readonly PasswordProfile[],
  config: PasswordConfig,
): PasswordProfile | null {
  if (policyId === "none") {
    return null;
  }
  if (policyId === "current") {
    if (!isPasswordType(config.type)) {
      return null;
    }
    return profileFromActiveMode(config, "Current", "00000000-0000-4000-8000-0000000000aa");
  }
  return [...builtinProfiles(), ...profiles].find((profile) => profile.id === policyId) ?? null;
}
