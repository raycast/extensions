import { Action, ActionPanel, Detail, Form, useNavigation } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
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
  const { handleSubmit, itemProps, setValidationError, focus } =
    useForm<FormValues>({
      validation: {
        planned: FormValidation.Required,
        scored: FormValidation.Required,
        passed: FormValidation.Required,
        target: FormValidation.Required,
      },
      onSubmit: submit,
    });

  function invalid(id: keyof FormValues, message: string) {
    setValidationError(id, message);
    focus(id);
    return false;
  }

  function submit(values: FormValues) {
    // Editing a related field can make a previous cross-field error obsolete.
    fields.forEach(({ id }) => setValidationError(id, undefined));

    for (const { id, min, max } of fields) {
      const text = values[id].trim();
      const value = Number(text);
      if (
        !/^[0-9]+$/.test(text) ||
        !Number.isSafeInteger(value) ||
        value < min ||
        value > max
      ) {
        return invalid(
          id,
          `Enter a whole number from ${min} to ${max.toLocaleString("en-US")}.`,
        );
      }
    }

    const planned = Number(values.planned);
    const scored = Number(values.scored);
    const passed = Number(values.passed);
    const target = Number(values.target);
    if (scored > planned) {
      return invalid("scored", "Scored cases cannot exceed planned cases.");
    }
    if (passed > scored) {
      return invalid("passed", "Passing cases cannot exceed scored cases.");
    }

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
          <Action.SubmitForm title="Check Pass Rate" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Use a single set of planned pass/fail cases. Count only cases with a known result as scored." />
      {fields.map(({ id, title, placeholder }) => (
        <Form.TextField
          key={id}
          {...itemProps[id]}
          title={title}
          placeholder={placeholder}
        />
      ))}
    </Form>
  );
}
