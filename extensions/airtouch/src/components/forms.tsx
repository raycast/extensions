import {
  Action,
  ActionPanel,
  Form,
  Icon,
  closeMainWindow,
  openExtensionPreferences,
  useNavigation,
} from "@raycast/api";
import { useEffect, useState } from "react";
import {
  AC_SET_MODES,
  formatNumber,
  setAirConditioner,
  setZone,
  type AcMode,
  type AcSetMode,
  type ZoneState,
} from "@oscartbeaumont/airtouch";
import { runControlAction } from "../lib/actions";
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

export function TemperatureForm({
  acId,
  onDone,
  standalone = false,
}: TemperatureFormProps) {
  const { data, isLoading, error, revalidate } = useAirTouchState();
  const { pop } = useNavigation();
  const [selectedAcId, setSelectedAcId] = useState("");
  const [selectedMode, setSelectedMode] = useState("keep");
  const [temperatureText, setTemperatureText] = useState("");
  const [touched, setTouched] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!data || initialized) return;
    const preferredId = acId ?? getDefaultAcId();
    const ac =
      data.acs.find((candidate) => candidate.id === preferredId) ?? data.acs[0];
    if (!ac) return;
    setSelectedAcId(String(ac.id));
    setTemperatureText(ac.setpoint === null ? "" : formatNumber(ac.setpoint));
    setSelectedMode("keep");
    setTouched(false);
    setInitialized(true);
  }, [acId, data, initialized]);

  if (error && !data) {
    return <StateErrorView error={error} onRetry={revalidate} />;
  }

  const acs = data?.acs ?? [];
  const ac =
    acs.find((candidate) => String(candidate.id) === selectedAcId) ?? acs[0];

  if (!ac) {
    if (isLoading || !data) {
      return <Form isLoading={true} navigationTitle="Set Temperature" />;
    }
    return (
      <StateErrorView
        error={new Error("The console reported no AC units.")}
        onRetry={revalidate}
      />
    );
  }

  const requestedMode =
    selectedMode !== "keep" && selectedMode !== ""
      ? (selectedMode as AcSetMode)
      : undefined;
  const effectiveMode: AcMode = requestedMode ?? ac.mode;
  const range = setpointRangeForTarget(ac, requestedMode);
  const validation = validateSetpointForAc(temperatureText, ac, requestedMode, {
    required: true,
  });
  const validationError =
    touched && !validation.ok ? validation.error : undefined;
  const supportsModeSelection =
    ac.capabilitiesKnown && ac.supportedModes.length > 0;
  const rangeText = range
    ? `${range.min}–${range.max}°C`
    : "cool and heat ranges do not overlap";

  const submit = async () => {
    setTouched(true);
    if (!validation.ok) return false;
    if (validation.value === undefined) return false;
    setSubmitting(true);
    const result = await runControlAction(
      "Updating temperature…",
      () =>
        setAirConditioner(getConfig, {
          acId: ac.id,
          mode: requestedMode,
          setpoint: validation.value,
        }),
      (outcome) =>
        `${outcome.ac.name} set to ${formatTemperature(outcome.ac.setpoint)}`,
    );
    setSubmitting(false);
    if (!result) return false;
    await revalidate();
    onDone?.();
    if (result.verified) {
      if (standalone) await closeMainWindow();
      else pop();
    }
    return true;
  };

  return (
    <Form
      isLoading={isLoading || submitting}
      navigationTitle="Set Temperature"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Set Temperature"
            icon={Icon.Temperature}
            onSubmit={submit}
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
          id="ac"
          title="AC Unit"
          value={String(ac.id)}
          onChange={(value) => {
            const next = acs.find(
              (candidate) => String(candidate.id) === value,
            );
            setSelectedAcId(value);
            setSelectedMode("keep");
            setTouched(false);
            if (next) {
              setTemperatureText(
                next.setpoint === null ? "" : formatNumber(next.setpoint),
              );
            }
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
        id="mode"
        title="Mode"
        value={selectedMode}
        onChange={(value) => {
          setSelectedMode(value);
          setTouched(false);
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
        id="temperature"
        title="Target Temperature"
        placeholder="22.5"
        autoFocus={true}
        value={temperatureText}
        error={validationError}
        onChange={(value) => setTemperatureText(value)}
        onBlur={() => setTouched(true)}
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
  zoneId?: number;
  onDone?: () => void;
}

export function ZoneDamperForm({ zoneId, onDone }: ZoneDamperFormProps) {
  const { data, isLoading, error, revalidate } = useAirTouchState();
  const { pop } = useNavigation();
  const [damperText, setDamperText] = useState("");
  const [touched, setTouched] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!data || initialized) return;
    const zone =
      data.zones.find((candidate) => candidate.id === zoneId) ?? data.zones[0];
    if (!zone) return;
    setDamperText(String(zone.damper));
    setTouched(false);
    setInitialized(true);
  }, [data, initialized, zoneId]);

  if (error && !data) {
    return <StateErrorView error={error} onRetry={revalidate} />;
  }

  const zones = data?.zones ?? [];
  const zone: ZoneState | undefined =
    zones.find((candidate) => candidate.id === zoneId) ?? zones[0];

  if (!zone) {
    if (isLoading || !data) {
      return <Form isLoading={true} navigationTitle="Set Damper" />;
    }
    return (
      <StateErrorView
        error={new Error("The console reported no zones.")}
        onRetry={revalidate}
      />
    );
  }

  const trimmed = damperText.trim();
  const parsedDamper = Number(trimmed);
  const validationError =
    trimmed === ""
      ? "Enter a damper percentage from 0 to 100."
      : !Number.isInteger(parsedDamper) ||
          parsedDamper < 0 ||
          parsedDamper > 100
        ? "Enter a whole number from 0 to 100."
        : undefined;
  const shownError = touched ? validationError : undefined;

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

  const submit = async () => {
    setTouched(true);
    if (validationError) return false;
    setSubmitting(true);
    const result = await runControlAction(
      `Setting ${zone.name} damper…`,
      () => setZone(getConfig, { zone: zone.id, damper: parsedDamper }),
      (outcome) => `${outcome.zone.name} damper set to ${outcome.zone.damper}%`,
    );
    setSubmitting(false);
    if (!result) return false;
    await revalidate();
    onDone?.();
    if (result.verified) pop();
    return true;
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
            onSubmit={submit}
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
        id="damper"
        title="Damper Opening (%)"
        placeholder="0–100"
        autoFocus={true}
        value={damperText}
        error={shownError}
        onChange={(value) => setDamperText(value)}
        onBlur={() => setTouched(true)}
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
