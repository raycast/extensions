import { Action, ActionPanel, Detail, Form, useNavigation } from "@raycast/api";
import { useState } from "react";
import { checkPassTarget, maxCases } from "./check-pass-target";

const fields = [
  {
    id: "planned",
    title: "Planned Cases",
    placeholder: "100",
    min: 1,
    max: maxCases,
  },
  {
    id: "scored",
    title: "Scored Cases",
    placeholder: "80",
    min: 0,
    max: maxCases,
  },
  {
    id: "passed",
    title: "Passing Cases",
    placeholder: "72",
    min: 0,
    max: maxCases,
  },
  {
    id: "target",
    title: "Pass Target (%)",
    placeholder: "85",
    min: 1,
    max: 100,
  },
] as const;

type FormValues = Record<(typeof fields)[number]["id"], string>;
const percent = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 4,
});

export default function Command() {
  const { push } = useNavigation();
  const [errors, setErrors] = useState<Partial<FormValues>>({});

  function submit(values: FormValues) {
    const nextErrors: Partial<FormValues> = {};
    const [planned, scored, passed, target] = fields.map(({ id, min, max }) => {
      const text = (values[id] ?? "").trim();
      const value = /^[0-9]+$/.test(text) ? Number(text) : NaN;
      if (!Number.isSafeInteger(value) || value < min || value > max) {
        nextErrors[id] =
          `Enter a whole number from ${min} to ${max.toLocaleString("en-US")}.`;
      }
      return value;
    });

    if (!nextErrors.planned && !nextErrors.scored && scored > planned) {
      nextErrors.scored = "Scored cases cannot exceed planned cases.";
    }
    if (!nextErrors.scored && !nextErrors.passed && passed > scored) {
      nextErrors.passed = "Passing cases cannot exceed scored cases.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const result = checkPassTarget(planned, scored, passed, target);
    const passRateBounds = `${percent.format(result.minimumPassRate)}–${percent.format(result.maximumPassRate)}`;
    const outcomes = {
      target_met: {
        label: "Target Met",
        explanation: `The ${passed} known passes reach the ${result.requiredPasses} required.`,
      },
      target_missed: {
        label: "Target Missed",
        explanation: `At most ${passed + result.missingCases} cases can pass. The target requires ${result.requiredPasses}.`,
      },
      unresolved: {
        label: "Unresolved",
        explanation: `At least ${result.requiredMissingPasses} of the ${result.missingCases} unscored cases must pass.`,
      },
    };
    const { label, explanation } = outcomes[result.decision];

    push(
      <Detail
        navigationTitle="Evaluation Pass Rate"
        markdown={`# ${label}\n\n${explanation}\n\nThe pass-rate bounds cover all ${planned} planned cases and assume equally weighted pass/fail results. Percentages may be rounded for display.`}
        metadata={
          <Detail.Metadata>
            <Detail.Metadata.Label
              title="Pass-Rate Bounds"
              text={passRateBounds}
            />
            <Detail.Metadata.Label title="Pass Target" text={`${target}%`} />
            <Detail.Metadata.Label
              title="Coverage"
              text={`${percent.format(result.coverage)} (${scored} of ${planned})`}
            />
            <Detail.Metadata.Label
              title="Passing Cases"
              text={String(passed)}
            />
            <Detail.Metadata.Label
              title="Unscored Cases"
              text={String(result.missingCases)}
            />
          </Detail.Metadata>
        }
      />,
    );
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Check Pass Rate" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Use a single set of planned pass/fail cases. Count only cases with a known result as scored." />
      {fields.map(({ id, title, placeholder }) => (
        <Form.TextField
          key={id}
          id={id}
          title={title}
          placeholder={placeholder}
          error={errors[id]}
          onChange={() => setErrors({})}
        />
      ))}
    </Form>
  );
}
