import {
  Action,
  ActionPanel,
  Form,
  Icon,
  closeMainWindow,
  openExtensionPreferences,
  useNavigation,
} from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import {
  AC_SET_MODES,
  formatNumber,
  setAirConditioner,
  setZone,
  type AcMode,
  type AcSetMode,
  type AcState,
} from "@oscartbeaumont/airtouch";
import { runControlAction, toError } from "../lib/actions";
import { getConfig, getDefaultAcId } from "../lib/config";
import { acSubtitle, formatMode, formatTemperature } from "../lib/format";
import { useAirTouchState } from "../lib/state";
import {
  setpointRangeForTarget,
  validateSetpointForAc,
} from "../lib/temperature";
import { StateErrorView } from "./feedback";

interface TemperatureFormProps {
  acId?: number;
  onDone?: () => void;
  standalone?: boolean;
}

interface TemperatureFormValues {
  acId: string;
  mode: string;
  temperature: string;
}

function validateDamper(value: string | undefined): string | undefined {
  const trimmed = (value ?? "").trim();
  if (trimmed === "") return "Enter a damper percentage from 0 to 100.";
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 100) {
    return "Enter a whole number from 0 to 100.";
  }
  return undefined;
}

export function TemperatureForm({
  acId,
  onDone,
  standalone = false,
}: TemperatureFormProps) {
  const { data, isLoading, error, revalidate } = useAirTouchState();
  const { pop } = useNavigation();
  const [initialized, setInitialized] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [selectionError, setSelectionError] = useState<Error | undefined>();
  const validationContext = useRef<{
    ac?: AcState;
    requestedMode?: AcSetMode;
  }>({});

  const form = useForm<TemperatureFormValues>({
    initialValues: { acId: "", mode: "keep", temperature: "" },
    validation: {
      temperature: (value) => {
        const { ac, requestedMode } = validationContext.current;
        if (!ac) return undefined;
        const validation = validateSetpointForAc(
          value ?? "",
          ac,
          requestedMode,
          { required: true },
        );
        return validation.ok ? undefined : validation.error;
      },
    },
    onSubmit: async (values) => {
      const acs = data?.acs ?? [];
      const selectedId =
        values.acId || (acs.length === 1 ? String(acs[0]!.id) : "");
      const ac = acs.find((candidate) => String(candidate.id) === selectedId);
      if (!ac) {
        setSelectionError(
          new Error(
            selectedId
              ? `AC unit (ID ${selectedId}) was not reported by the console.`
              : "No AC unit is selected.",
          ),
        );
        return false;
      }
      const requestedMode =
        values.mode !== "keep" && values.mode !== ""
          ? (values.mode as AcSetMode)
          : undefined;
      const validation = validateSetpointForAc(
        values.temperature,
        ac,
        requestedMode,
        { required: true },
      );
      if (!validation.ok) return false;
      const setpoint = validation.value;
      if (setpoint === undefined) return false;

      setSubmitting(true);
      try {
        const result = await runControlAction(
          "Updating temperature…",
          () =>
            setAirConditioner(getConfig, {
              acId: ac.id,
              mode: requestedMode,
              setpoint,
            }),
          (outcome) =>
            `${outcome.ac.name} set to ${formatTemperature(outcome.ac.setpoint)}`,
        );
        if (!result) return false;
        await revalidate();
        onDone?.();
        if (result.verified) {
          if (standalone) await closeMainWindow();
          else pop();
        }
        return true;
      } finally {
        setSubmitting(false);
      }
    },
  });
  const {
    handleSubmit,
    itemProps,
    reset,
    setValidationError,
    setValue,
    values,
  } = form;

  useEffect(() => {
    if (!data || initialized) return;
    let preferredId = acId;
    if (preferredId === undefined) {
      try {
        preferredId = getDefaultAcId();
      } catch (error) {
        setSelectionError(toError(error));
        return;
      }
    }
    const ac = data.acs.find((candidate) => candidate.id === preferredId);
    if (!ac) {
      setSelectionError(
        new Error(
          acId === undefined
            ? `The configured AC unit (ID ${preferredId}) was not reported by the console.`
            : `AC unit (ID ${preferredId}) was not reported by the console.`,
        ),
      );
      return;
    }
    reset({
      acId: String(ac.id),
      mode: "keep",
      temperature: ac.setpoint === null ? "" : formatNumber(ac.setpoint),
    });
    setInitialized(true);
  }, [acId, data, initialized, reset]);

  if (selectionError) {
    return <StateErrorView error={selectionError} onRetry={revalidate} />;
  }
  if (error && !data) {
    return <StateErrorView error={error} onRetry={revalidate} />;
  }

  if (!data || !initialized) {
    return (
      <Form
        isLoading={true}
        navigationTitle={standalone ? undefined : "Set Temperature"}
      />
    );
  }

  const acs = data.acs;
  const selectedId =
    values.acId || (acs.length === 1 ? String(acs[0]!.id) : "");
  const ac = acs.find((candidate) => String(candidate.id) === selectedId);
  if (!ac) {
    return (
      <StateErrorView
        error={
          new Error(
            `AC unit (ID ${selectedId || "unknown"}) was not reported by the console.`,
          )
        }
        onRetry={revalidate}
      />
    );
  }

  const requestedMode =
    values.mode !== "keep" && values.mode !== ""
      ? (values.mode as AcSetMode)
      : undefined;
  validationContext.current = { ac, requestedMode };
  const effectiveMode: AcMode = requestedMode ?? ac.mode;
  const range = setpointRangeForTarget(ac, requestedMode);
  const supportsModeSelection =
    ac.capabilitiesKnown && ac.supportedModes.length > 0;
  const rangeText = range
    ? `${range.min}–${range.max}°C`
    : "cool and heat ranges do not overlap";

  return (
    <Form
      isLoading={isLoading || submitting}
      navigationTitle={standalone ? undefined : "Set Temperature"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Set Temperature"
            icon={Icon.Temperature}
            onSubmit={handleSubmit}
          />
          <Action
            title="Open Extension Preferences"
            icon={Icon.Gear}
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    >
      {acs.length > 1 ? (
        <Form.Dropdown
          {...itemProps.acId}
          title="AC Unit"
          onChange={(value) => {
            const next = acs.find(
              (candidate) => String(candidate.id) === value,
            );
            reset({
              acId: value,
              mode: "keep",
              temperature: next
                ? next.setpoint === null
                  ? ""
                  : formatNumber(next.setpoint)
                : "",
            });
          }}
        >
          {acs.map((candidate) => (
            <Form.Dropdown.Item
              key={candidate.id}
              value={String(candidate.id)}
              title={`${candidate.name} (${candidate.on ? "On" : "Off"})`}
            />
          ))}
        </Form.Dropdown>
      ) : null}
      <Form.Dropdown
        {...itemProps.mode}
        title="Mode"
        onChange={(value) => {
          setValue("mode", value);
          setValidationError("temperature", undefined);
        }}
      >
        <Form.Dropdown.Item
          value="keep"
          title={`Keep current (${formatMode(ac.mode)})`}
        />
        {supportsModeSelection
          ? AC_SET_MODES.filter((mode) => ac.supportedModes.includes(mode)).map(
              (mode) => (
                <Form.Dropdown.Item
                  key={mode}
                  value={mode}
                  title={formatMode(mode)}
                />
              ),
            )
          : null}
      </Form.Dropdown>
      <Form.TextField
        {...itemProps.temperature}
        title="Target Temperature"
        placeholder="22.5"
        autoFocus={true}
        info={`${formatMode(effectiveMode)} range: ${rangeText}`}
      />
      <Form.Description title="Current" text={acSubtitle(ac)} />
      <Form.Description
        title="Target Range"
        text={
          range
            ? `${formatMode(effectiveMode)} · ${range.min}–${range.max}°C`
            : "Cool and heat ranges do not overlap."
        }
      />
      {!ac.capabilitiesKnown ? (
        <Form.Description
          title="Capabilities"
          text="The console did not report this unit's capabilities, so changes cannot be validated."
        />
      ) : null}
    </Form>
  );
}

interface ZoneDamperFormProps {
  zoneId: number;
  onDone?: () => void;
}

interface ZoneDamperFormValues {
  damper: string;
}

export function ZoneDamperForm({ zoneId, onDone }: ZoneDamperFormProps) {
  const { data, isLoading, error, revalidate } = useAirTouchState();
  const { pop } = useNavigation();
  const [initialized, setInitialized] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [selectionError, setSelectionError] = useState<Error | undefined>();

  const form = useForm<ZoneDamperFormValues>({
    initialValues: { damper: "" },
    validation: {
      damper: validateDamper,
    },
    onSubmit: async (values) => {
      const zones = data?.zones ?? [];
      const zone = zones.find((candidate) => candidate.id === zoneId);
      if (!zone) {
        setSelectionError(
          new Error(`Zone (ID ${zoneId}) was not reported by the console.`),
        );
        return false;
      }
      const parsedDamper = Number(values.damper.trim());
      if (
        !Number.isInteger(parsedDamper) ||
        parsedDamper < 0 ||
        parsedDamper > 100
      ) {
        return false;
      }

      setSubmitting(true);
      try {
        const result = await runControlAction(
          `Setting ${zone.name} damper…`,
          () => setZone(getConfig, { zone: zone.id, damper: parsedDamper }),
          (outcome) =>
            `${outcome.zone.name} damper set to ${outcome.zone.damper}%`,
        );
        if (!result) return false;
        await revalidate();
        onDone?.();
        if (result.verified) pop();
        return true;
      } finally {
        setSubmitting(false);
      }
    },
  });
  const { handleSubmit, itemProps, reset } = form;

  useEffect(() => {
    if (!data || initialized) return;
    const zone = data.zones.find((candidate) => candidate.id === zoneId);
    if (!zone) {
      setSelectionError(
        new Error(`Zone (ID ${zoneId}) was not reported by the console.`),
      );
      return;
    }
    reset({ damper: String(zone.damper) });
    setInitialized(true);
  }, [data, initialized, reset, zoneId]);

  if (error && !data) {
    return <StateErrorView error={error} onRetry={revalidate} />;
  }
  if (selectionError) {
    return <StateErrorView error={selectionError} onRetry={revalidate} />;
  }
  if (!data || !initialized) {
    return <Form isLoading={true} navigationTitle="Set Damper" />;
  }

  const zone = data.zones.find((candidate) => candidate.id === zoneId);
  if (!zone) {
    return (
      <StateErrorView
        error={
          new Error(`Zone (ID ${zoneId}) was not reported by the console.`)
        }
        onRetry={revalidate}
      />
    );
  }

  const toggleZone = async () => {
    const target = zone.on ? "off" : "on";
    const result = await runControlAction(
      `${target === "on" ? "Opening" : "Closing"} ${zone.name}…`,
      () => setZone(getConfig, { zone: zone.id, power: target }),
      (outcome) =>
        `${outcome.zone.name} ${target === "on" ? "opened" : "closed"}`,
    );
    if (!result) return;
    await revalidate();
    onDone?.();
    if (result.verified) pop();
  };

  return (
    <Form
      isLoading={isLoading || submitting}
      navigationTitle={`Set Damper — ${zone.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Set Damper"
            icon={Icon.SettingsSlider}
            onSubmit={handleSubmit}
          />
          <Action
            title={zone.on ? "Turn Zone off" : "Turn Zone on"}
            icon={Icon.Power}
            onAction={toggleZone}
          />
          <Action
            title="Open Extension Preferences"
            icon={Icon.Gear}
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        {...itemProps.damper}
        title="Damper Opening (%)"
        placeholder="0–100"
        autoFocus={true}
        info="0 is fully closed, 100 is fully open"
      />
      <Form.Description title="Zone" text={zone.name} />
      <Form.Description
        title="Current"
        text={`${zone.on ? "On" : "Off"} · ${zone.damper}% damper`}
      />
      {!zone.on ? (
        <Form.Description
          title="Note"
          text="Zones only receive conditioned air when both the zone and the AC unit are on."
        />
      ) : null}
    </Form>
  );
}
