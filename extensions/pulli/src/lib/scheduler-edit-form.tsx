import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useMemo, useRef, useState } from "react";
import { showErrorToast } from "./error-toast";
import { getSchedulerSettingsURL } from "./flavor";
import type { SchedulerSettings } from "./generated/v1.generated";
import { openPulliURL } from "./open-pulli-action";
import { updateSchedulerConfig } from "./pulli-client";
import { WEEKDAYS_ORDERED } from "./scheduler-copy";
import {
	buildSchedulerPatch,
	buildTimeSlotOptions,
	initialEditValues,
	isEmptyPatch,
	parseRetryCycles,
	SCHEDULER_RETRY_MAX,
	SCHEDULER_RETRY_MIN,
	type SchedulerEditValues,
} from "./scheduler-settings";

interface SchedulerEditFormProps {
	config: SchedulerSettings;
	onSaved: () => void;
}

export function SchedulerEditForm({ config, onSaved }: SchedulerEditFormProps) {
	const { pop } = useNavigation();
	const [isSaving, setIsSaving] = useState(false);

	// Track live visibility toggles in refs so cross-field validators ignore
	// fields that are currently hidden.
	const togglesRef = useRef({
		workHoursEnabled: config.work_hours_enabled,
		retryFailed: config.retry_failed,
	});

	const { handleSubmit, itemProps, values } = useForm<SchedulerEditValues>({
		initialValues: initialEditValues(config),
		validation: {
			workDays: (selected) => {
				if (!togglesRef.current.workHoursEnabled) return undefined;
				if (!selected || selected.length === 0) return "Select at least one active day";
			},
			maxRetryCycles: (raw) => {
				if (!togglesRef.current.retryFailed) return undefined;
				const trimmed = (raw ?? "").trim();
				if (trimmed === "" && config.max_retry_cycles == null) return undefined;
				if (parseRetryCycles(trimmed) === null) {
					return `Enter a whole number from ${SCHEDULER_RETRY_MIN} to ${SCHEDULER_RETRY_MAX}`;
				}
			},
		},
		onSubmit: async (submitted) => {
			const patch = buildSchedulerPatch(config, submitted);
			if (isEmptyPatch(patch)) {
				pop();
				return;
			}
			setIsSaving(true);
			try {
				await updateSchedulerConfig(patch);
				onSaved();
				await showToast({ style: Toast.Style.Success, title: "Schedule updated" });
				pop();
			} catch (error) {
				await showErrorToast(error);
			} finally {
				setIsSaving(false);
			}
		},
	});

	togglesRef.current = {
		workHoursEnabled: values.workHoursEnabled,
		retryFailed: values.retryFailed,
	};

	const startOptions = useMemo(() => buildTimeSlotOptions(config.start_time), [config.start_time]);
	const endOptions = useMemo(() => buildTimeSlotOptions(config.end_time), [config.end_time]);

	return (
		<Form
			navigationTitle="Edit Schedule"
			isLoading={isSaving}
			actions={
				<ActionPanel>
					<Action.SubmitForm title="Save Schedule" icon={Icon.Check} onSubmit={handleSubmit} />
					<Action
						title="Open Scheduler Preferences"
						icon={Icon.Gear}
						onAction={() => openPulliURL(getSchedulerSettingsURL())}
					/>
				</ActionPanel>
			}
		>
			<Form.Checkbox
				title="Scheduled Hours"
				label="Only fetch during scheduled hours"
				{...itemProps.workHoursEnabled}
			/>

			{values.workHoursEnabled && (
				<>
					<Form.Dropdown title="Start Time" {...itemProps.startTime}>
						{startOptions.map((option) => (
							<Form.Dropdown.Item key={option.value} value={option.value} title={option.title} />
						))}
					</Form.Dropdown>

					<Form.Dropdown
						title="Stop Time"
						info="Overnight windows like 23:00 to 07:00 are supported."
						{...itemProps.endTime}
					>
						{endOptions.map((option) => (
							<Form.Dropdown.Item key={option.value} value={option.value} title={option.title} />
						))}
					</Form.Dropdown>

					<Form.TagPicker title="Active Days" placeholder="Add days" {...itemProps.workDays}>
						{WEEKDAYS_ORDERED.map((day) => (
							<Form.TagPicker.Item key={day.key} value={day.key} title={day.label} />
						))}
					</Form.TagPicker>
				</>
			)}

			{config.timezone != null && (
				<Form.Checkbox
					title="Timezone"
					label={`Use Mac's local timezone (currently ${config.timezone})`}
					{...itemProps.useLocalTimezone}
				/>
			)}

			<Form.Separator />

			<Form.Checkbox title="Prevent Sleep" label="Keep this Mac awake while fetching" {...itemProps.preventSleep} />
			<Form.Checkbox title="Retry Failed" label="Automatically retry failed fetches" {...itemProps.retryFailed} />

			{values.retryFailed && (
				<Form.TextField
					title="Max Retry Cycles"
					placeholder="3"
					info={`Whole number from ${SCHEDULER_RETRY_MIN} to ${SCHEDULER_RETRY_MAX}.`}
					{...itemProps.maxRetryCycles}
				/>
			)}
		</Form>
	);
}
