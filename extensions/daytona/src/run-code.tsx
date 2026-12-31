import { Action, ActionPanel, Detail, Form, Toast, showToast, useNavigation } from "@raycast/api";
import { SandboxTerminalStateError, type InterpreterResult } from "@daytona/sdk/v2";
import { useState } from "react";
import { createDaytonaClient } from "./daytona-client";
import { getDaytonaPreferences, resolveDaytonaRegion } from "./daytona-preferences";
import { setToastFailure } from "./daytona-toast";
import { startSandbox } from "./sandbox-lifecycle";

const CodeLanguage = { PYTHON: "python", TYPESCRIPT: "typescript", JAVASCRIPT: "javascript" } as const;
type CodeLanguage = (typeof CodeLanguage)[keyof typeof CodeLanguage];

const START_TIMEOUT_SECONDS = 2 * 60;

type FormValues = {
  code: string;
};

function formatOutput({ logs, results, error }: InterpreterResult): string {
  const errorText = error && (error.traceback.join("\n") || `${error.name}: ${error.value}`);
  return [logs.stdout, logs.stderr, ...results.map((result) => result.text), errorText]
    .map((part) => part?.trimEnd())
    .filter(Boolean)
    .join("\n");
}

function RunResultDetail(props: { language: string; sandboxId: string; exitCode: number | string; output: string }) {
  const outputBlock = props.output.trim().length > 0 ? props.output : "(no output)";

  return (
    <Detail
      markdown={[
        "# Execution Result",
        "",
        `- Language: \`${props.language}\``,
        `- Sandbox ID: \`${props.sandboxId}\``,
        `- Exit Code: \`${props.exitCode}\``,
        "",
        "## Output",
        "```",
        outputBlock,
        "```",
      ].join("\n")}
    />
  );
}

export default function RunCodeCommand() {
  const { push } = useNavigation();
  const [code, setCode] = useState("");
  const [language, setLanguage] = useState<CodeLanguage>(CodeLanguage.PYTHON);

  function detectCodeLanguage(input: string): CodeLanguage | null {
    const trimmed = input.trim();
    if (!trimmed) return null;

    const tsPatterns = [
      /\binterface\s+[A-Z]\w*/m,
      /\btype\s+[A-Z]\w*\s*=/m,
      /\bimplements\s+[A-Z]\w*/m,
      /:\s*(string|number|boolean|unknown|any|void|never|Record<|Array<)/m,
      /\bas\s+const\b/m,
      /\bsatisfies\b/m,
    ];
    if (tsPatterns.some((pattern) => pattern.test(trimmed))) {
      return CodeLanguage.TYPESCRIPT;
    }

    const pythonPatterns = [
      /^\s*def\s+\w+\s*\(/m,
      /^\s*class\s+\w+\s*[:(]/m,
      /^\s*from\s+\w+(\.\w+)*\s+import\s+/m,
      /^\s*import\s+\w+(\.\w+)*(?!.*\bfrom\b)/m,
      /\bif\s+__name__\s*==\s*["']__main__["']\s*:/m,
      /^\s*print\(.+\)\s*$/m,
    ];
    if (pythonPatterns.some((pattern) => pattern.test(trimmed))) {
      return CodeLanguage.PYTHON;
    }

    const jsPatterns = [
      /^\s*import\s.*\bfrom\s+["']/m,
      /\b(const|let|var)\s+\w+\s*=/m,
      /\bfunction\s+\w+\s*\(/m,
      /\b(console\.log|require\(|module\.exports)\b/m,
    ];
    if (jsPatterns.some((pattern) => pattern.test(trimmed))) {
      return CodeLanguage.JAVASCRIPT;
    }

    return null;
  }

  function handleCodeChange(nextCode: string) {
    setCode(nextCode);

    const detectedLanguage = detectCodeLanguage(nextCode);
    if (detectedLanguage && detectedLanguage !== language) {
      setLanguage(detectedLanguage);
    }
  }

  async function handleSubmit(values: FormValues) {
    if (!values.code.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Code is required",
      });
      return;
    }

    const toast = await showToast({ style: Toast.Style.Animated, title: "Running code in sandbox" });

    let sandboxId: string | undefined;

    try {
      const preferences = getDaytonaPreferences();
      const sandbox = await createDaytonaClient(preferences).create({
        region: resolveDaytonaRegion(preferences),
        waitSeconds: START_TIMEOUT_SECONDS,
        createTimeoutSeconds: START_TIMEOUT_SECONDS,
        // Daytona deletes the sandbox if this command is closed before it can.
        lifecyclePolicy: {
          timeoutSeconds: 60 * 60,
          onTimeout: "delete",
          idleExpirySeconds: 5 * 60,
          onIdleTimeout: "delete",
        },
      });
      sandboxId = sandbox.id;

      if (sandbox.state !== "started" && !(await startSandbox(sandbox))) {
        throw new Error("The sandbox did not start in time. Try again later.");
      }

      const result = await sandbox.runCode(values.code, { language });
      const exitCode = result.process.exitCode ?? result.process.reason;

      toast.style = Toast.Style.Success;
      toast.title = "Code executed";
      toast.message = `Exit code ${exitCode}`;

      push(
        <RunResultDetail
          language={language}
          sandboxId={sandbox.id}
          exitCode={exitCode}
          output={formatOutput(result)}
        />,
      );
    } catch (error) {
      if (error instanceof SandboxTerminalStateError) sandboxId = error.sandboxId;
      setToastFailure(toast, "Execution failed", error);
    } finally {
      if (sandboxId) {
        try {
          await createDaytonaClient().delete(sandboxId);
        } catch {
          // Ignore cleanup errors for this quick-run command.
        }
      }
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Run Code" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="code"
        title="Code Snippet"
        placeholder="Paste code to execute"
        value={code}
        onChange={handleCodeChange}
      />
      <Form.Dropdown
        id="language"
        title="Language"
        info="TypeScript and JavaScript run on Deno. Load modules with import instead of require()."
        value={language}
        onChange={(value) => setLanguage(value as CodeLanguage)}
      >
        <Form.Dropdown.Item title="Python" value={CodeLanguage.PYTHON} />
        <Form.Dropdown.Item title="TypeScript" value={CodeLanguage.TYPESCRIPT} />
        <Form.Dropdown.Item title="JavaScript" value={CodeLanguage.JAVASCRIPT} />
      </Form.Dropdown>
    </Form>
  );
}
