import {
  ActionPanel,
  Action,
  Form,
  Icon,
  showToast,
  Toast,
  open,
  closeMainWindow,
  useNavigation,
  getPreferenceValues,
  LaunchProps,
  PopToRootType,
} from "@raycast/api";
import { FormValidation, MutatePromise, useForm } from "@raycast/utils";
import { addMilliseconds, format, startOfToday } from "date-fns";
import { ReactElement, useRef, useState } from "react";
import { createReminder } from "swift:../swift/AppleReminders";

import LocationForm from "./components/LocationForm";
import PriorityDropdown from "./components/PriorityDropdown";
import CustomizeCreateReminderForm from "./customize-create-reminder-form";
import { getIntervalValidationError, parseTags } from "./helpers";
import useCreateReminderFormLayout from "./hooks/useCreateReminderFormLayout";
import { Frequency, List, Reminder, useData } from "./hooks/useData";
import useLocations, { Location } from "./hooks/useLocations";
import usePostCreateActions from "./hooks/usePostCreateActions";
import ManageCreateActions from "./manage-create-actions";
import type { ParsedDueDate } from "./parse-due-date";
import { extractTitleDateAndRecurrence, type ParsedRecurrence, resolveDueDateFromNlp } from "./parse-recurrence";
import { runPostCreateActions } from "./post-create-shortcuts";

export type { Frequency };
export type NewReminder = {
  title: string;
  listId?: string;
  notes?: string;
  dueDate?: string;
  priority?: string;
  tags?: string[];
  recurrence?: {
    frequency: Frequency;
    interval: number;
    endDate?: string;
  };
  address?: string;
  proximity?: string;
  radius?: number;
  url?: string;
};

type CreateReminderValues = {
  title: string;
  notes: string;
  dueDate: Date | null;
  priority: string;
  tags: string;
  listId: string;
  isRecurring: boolean;
  frequency: string;
  interval: string;
  location: string;
  address: string;
  proximity: string;
  radius: string;
};

export type CreateReminderDraftValues = Partial<CreateReminderValues> & {
  url?: string;
};

type CreateReminderFormProps = {
  draftValues?: CreateReminderDraftValues;
  listId?: string;
  mutate?: MutatePromise<{ reminders: Reminder[]; lists: List[] } | undefined>;
};

type SubmitOptions = {
  closeWindowAfterCreate?: boolean;
};

export function CreateReminderForm({ draftValues, listId, mutate }: CreateReminderFormProps) {
  const { pop } = useNavigation();
  const { data, isLoading } = useData();
  const { value: formLayout, isLoading: isLoadingLayout } = useCreateReminderFormLayout();
  const { value: postCreateActions } = usePostCreateActions();

  const { locations, addLocation } = useLocations();
  const [dateText, setDateText] = useState("");
  const [draftUrl, setDraftUrl] = useState(draftValues?.url ?? "");

  const initialTitleNlpRef = useRef<
    { strippedTitle: string; dueDate: ParsedDueDate; recurrence: ParsedRecurrence | null } | null | undefined
  >(undefined);
  if (initialTitleNlpRef.current === undefined) {
    if (!draftValues?.dueDate && draftValues?.title) {
      const extracted = extractTitleDateAndRecurrence(draftValues.title);
      initialTitleNlpRef.current = extracted.dueDate
        ? { strippedTitle: extracted.title, dueDate: extracted.dueDate, recurrence: extracted.recurrence }
        : null;
    } else {
      initialTitleNlpRef.current = null;
    }
  }

  const nlpParseRef = useRef<ParsedDueDate | null>(initialTitleNlpRef.current?.dueDate ?? null);
  const titleNlpStrippedTitleRef = useRef<string | null>(initialTitleNlpRef.current?.strippedTitle ?? null);
  const dueDateSetByTitleNlpRef = useRef<boolean>(Boolean(initialTitleNlpRef.current));
  const dueDateManuallySetRef = useRef<boolean>(Boolean(draftValues?.dueDate));
  const recurrenceSourceRef = useRef<"title" | "date" | "manual" | null>(
    initialTitleNlpRef.current?.recurrence ? "title" : null,
  );
  const lastTitleRecurrenceKeyRef = useRef<string | null>(
    initialTitleNlpRef.current?.recurrence
      ? `${initialTitleNlpRef.current.recurrence.frequency}:${initialTitleNlpRef.current.recurrence.interval}:${initialTitleNlpRef.current.recurrence.matchedText.toLowerCase()}`
      : null,
  );

  const defaultList = data?.lists.find((list) => list.isDefault);

  const { selectDefaultList, selectTodayAsDefault } = getPreferenceValues<Preferences.CreateReminder>();
  let initialListId;
  if (listId !== "all") {
    initialListId = listId;
  } else if (draftValues?.listId) {
    initialListId = draftValues.listId;
  } else if (selectDefaultList && defaultList) {
    initialListId = defaultList.id;
  }

  let initialDueDate;
  if (draftValues?.dueDate) {
    initialDueDate = draftValues?.dueDate;
  } else if (initialTitleNlpRef.current) {
    initialDueDate = initialTitleNlpRef.current.dueDate.date;
  } else if (selectTodayAsDefault) {
    initialDueDate = addMilliseconds(startOfToday(), 1);
  }

  const submitOptionsRef = useRef<SubmitOptions | undefined>(undefined);

  async function submitReminder(values: CreateReminderValues, options?: SubmitOptions) {
    try {
      const resolvedTitle = titleNlpStrippedTitleRef.current?.trim() || values.title;

      const payload: NewReminder = {
        title: resolvedTitle,
        listId: values.listId,
      };

      if (draftUrl.trim()) {
        payload.url = draftUrl.trim();
      }

      if (values.notes?.trim()) {
        payload.notes = values.notes.trim();
      }

      if (values.dueDate) {
        const parsedNlp = nlpParseRef.current;
        const isDateTime = parsedNlp ? parsedNlp.isDateTime : !Form.DatePicker.isFullDay(values.dueDate);
        payload.dueDate = isDateTime ? values.dueDate.toISOString() : format(values.dueDate, "yyyy-MM-dd");
      }

      if (values.isRecurring) {
        payload.recurrence = {
          frequency: values.frequency as Frequency,
          interval: Number(values.interval),
        };
      }

      if (values.priority) {
        payload.priority = values.priority;
      }

      if (values.tags) {
        const parsedTags = parseTags(values.tags);
        if (parsedTags.length > 0) {
          payload.tags = parsedTags;
        }
      }

      if (values.location === "custom" || values.address) {
        payload.address = values.address;

        if (values.proximity) {
          payload.proximity = values.proximity;
        }

        if (values.radius) {
          payload.radius = parseInt(values.radius);
        }
      }

      const savedLocation = locations.find((location) => location.id === values.location);
      if (savedLocation) {
        payload.address = savedLocation.address;
        payload.proximity = savedLocation.proximity;
        payload.radius = parseInt(savedLocation.radius);
      }

      const reminder = await createReminder(payload);
      await runPostCreateActions(postCreateActions, "create-form");

      if (options?.closeWindowAfterCreate) {
        await closeMainWindow({ popToRootType: PopToRootType.Immediate });
      }

      await showToast({
        style: Toast.Style.Success,
        title: "Created Reminder",
        message: reminder.title,
        primaryAction: {
          title: "Open in Reminders",
          shortcut: { modifiers: ["cmd", "shift"], key: "o" },
          onAction: () => {
            open(reminder.openUrl);
          },
        },
      });

      // Redirect the user to the list if coming from an empty state
      if (listId && mutate) {
        await mutate();
        pop();
      }

      setValue("title", "");
      setValue("notes", "");
      setValue("tags", "");
      setValue("location", "");
      setValue("address", "");
      setValue("radius", "");
      setDateText("");
      setDraftUrl("");
      nlpParseRef.current = null;
      titleNlpStrippedTitleRef.current = null;
      dueDateSetByTitleNlpRef.current = false;
      dueDateManuallySetRef.current = false;
      recurrenceSourceRef.current = null;
      lastTitleRecurrenceKeyRef.current = null;
      setValue("dueDate", selectTodayAsDefault ? addMilliseconds(startOfToday(), 1) : null);

      focus("title");
    } catch (error) {
      console.log(error);
      const message = error instanceof Error ? error.message : JSON.stringify(error);

      await showToast({
        style: Toast.Style.Failure,
        title: "Unable to create reminder",
        message,
      });
    }
  }

  const { itemProps, handleSubmit, focus, values, setValue } = useForm<CreateReminderValues>({
    initialValues: {
      title: draftValues?.title ?? "",
      notes: draftValues?.notes ?? "",
      dueDate: initialDueDate,
      priority: draftValues?.priority,
      tags: draftValues?.tags ?? "",
      listId: initialListId,
      isRecurring: draftValues?.isRecurring ?? Boolean(initialTitleNlpRef.current?.recurrence),
      frequency: draftValues?.frequency ?? initialTitleNlpRef.current?.recurrence?.frequency,
      interval: draftValues?.interval ?? initialTitleNlpRef.current?.recurrence?.interval.toString(),
      location: draftValues?.location ?? "",
      address: draftValues?.address,
      proximity: draftValues?.proximity,
      radius: draftValues?.radius,
    },
    validation: {
      title: FormValidation.Required,
      interval: (value) => {
        if (!values.isRecurring) return;
        return getIntervalValidationError(value);
      },
      radius: (value) => {
        if (!values.address) return;
        if (isNaN(Number(value))) return "Radius must be a number";
      },
    },
    async onSubmit(values) {
      await submitReminder(values, submitOptionsRef.current);
    },
  });

  function handleTitleChange(value: string) {
    itemProps.title.onChange?.(value);

    const { title: strippedTitle, dueDate, recurrence } = extractTitleDateAndRecurrence(value);
    const nextRecurrenceKey = recurrence
      ? `${recurrence.frequency}:${recurrence.interval}:${recurrence.matchedText.toLowerCase()}`
      : null;

    if (dueDate || recurrence) {
      titleNlpStrippedTitleRef.current = strippedTitle;
    } else {
      titleNlpStrippedTitleRef.current = null;
    }

    if (recurrenceSourceRef.current !== "date") {
      const schedulePhraseChanged = nextRecurrenceKey !== lastTitleRecurrenceKeyRef.current;
      if (recurrenceSourceRef.current !== "manual" || schedulePhraseChanged) {
        lastTitleRecurrenceKeyRef.current = nextRecurrenceKey;
        if (recurrence) {
          setValue("isRecurring", true);
          setValue("frequency", recurrence.frequency);
          setValue("interval", recurrence.interval.toString());
          recurrenceSourceRef.current = "title";
        } else if (recurrenceSourceRef.current === "title" || recurrenceSourceRef.current === "manual") {
          setValue("isRecurring", false);
          recurrenceSourceRef.current = null;
        }
      }
    } else {
      lastTitleRecurrenceKeyRef.current = nextRecurrenceKey;
    }

    if (dateText.trim() || dueDateManuallySetRef.current) {
      return;
    }

    if (dueDate) {
      nlpParseRef.current = dueDate;
      dueDateSetByTitleNlpRef.current = true;
      setValue("dueDate", dueDate.date);
    } else if (dueDateSetByTitleNlpRef.current) {
      nlpParseRef.current = null;
      dueDateSetByTitleNlpRef.current = false;
      setValue("dueDate", selectTodayAsDefault ? addMilliseconds(startOfToday(), 1) : null);
    }
  }

  function handleDueDateTextChange(value: string) {
    setDateText(value);
    dueDateSetByTitleNlpRef.current = false;

    if (!value.trim()) {
      nlpParseRef.current = null;
      dueDateManuallySetRef.current = false;
      setValue("dueDate", null);
      if (recurrenceSourceRef.current === "date") {
        setValue("isRecurring", false);
        recurrenceSourceRef.current = null;
      }
      return;
    }

    dueDateManuallySetRef.current = true;
    const { dueDate, parsedDueDate, recurrence } = resolveDueDateFromNlp(value);

    if (recurrence) {
      setValue("isRecurring", true);
      setValue("frequency", recurrence.frequency);
      setValue("interval", recurrence.interval.toString());
      recurrenceSourceRef.current = "date";
    } else if (recurrenceSourceRef.current === "date") {
      setValue("isRecurring", false);
      recurrenceSourceRef.current = null;
    }

    nlpParseRef.current = parsedDueDate;
    setValue("dueDate", dueDate);
  }

  async function submitWithOptions(values: CreateReminderValues, options?: SubmitOptions) {
    submitOptionsRef.current = options;

    try {
      await handleSubmit(values);
    } finally {
      submitOptionsRef.current = undefined;
    }
  }

  let recurrenceDescription = "";
  if (values.frequency && !getIntervalValidationError(values.interval)) {
    const intervalNum = Number(values.interval);

    let repetitionPeriod = "";
    switch (values.frequency) {
      case "daily":
        repetitionPeriod = intervalNum > 1 ? `${intervalNum} days` : "day";
        break;
      case "weekdays":
        repetitionPeriod = intervalNum > 1 ? `${intervalNum} weeks on weekdays` : "week on weekdays";
        break;
      case "weekends":
        repetitionPeriod = intervalNum > 1 ? `${intervalNum} weekends` : "weekend";
        break;
      case "weekly":
        repetitionPeriod = intervalNum > 1 ? `${intervalNum} weeks` : "week";
        break;
      case "monthly":
        repetitionPeriod = intervalNum > 1 ? `${intervalNum} months` : "month";
        break;
      case "yearly":
        repetitionPeriod = intervalNum > 1 ? `${intervalNum} years` : "year";
        break;
      default:
        repetitionPeriod = "";
    }

    recurrenceDescription = repetitionPeriod ? `This reminder will repeat every ${repetitionPeriod}.` : "";
  }

  async function addLocationsAndSetValue(value: Location) {
    await addLocation(value);
    setValue("location", value.id);
  }

  const hasLocations = locations.length > 0;
  const isFieldEnabled = (fieldId: string) =>
    formLayout.some((item) => item.type === "field" && item.id === fieldId && item.enabled);
  const renderFieldNodes = (fieldId: string) => {
    switch (fieldId) {
      case "title":
        return [
          <Form.TextField
            key="title"
            {...itemProps.title}
            title="Title"
            placeholder="New Reminder (e.g. tomorrow 12:00 AM drive to Poland)"
            onChange={handleTitleChange}
          />,
        ];
      case "list":
        return [
          <Form.Dropdown key="listId" {...itemProps.listId} title="List" storeValue>
            {data?.lists.map((list) => {
              return (
                <Form.Dropdown.Item
                  key={list.id}
                  title={list.title}
                  value={list.id}
                  icon={{ source: Icon.Circle, tintColor: list.color }}
                />
              );
            })}
          </Form.Dropdown>,
        ];
      case "notes":
        return [<Form.TextArea key="notes" {...itemProps.notes} title="Notes" placeholder="Add some notes" />];
      case "dueDate":
        return [
          <Form.TextField
            key="dueDateText"
            id="dueDateText"
            title="Date"
            placeholder="tomorrow 3:45pm, every Friday 10am, daily 9am, every 2 weeks"
            value={dateText}
            onChange={handleDueDateTextChange}
            info="Supports natural language dates (e.g. 'tomorrow 3:45pm', 'in 2 hours') and recurrence (e.g. 'every day', 'every Friday 10am', 'every 2 weeks', 'weekdays')."
          />,
          <Form.DatePicker
            key="dueDate"
            {...itemProps.dueDate}
            title="Calendar"
            type={Form.DatePicker.Type.DateTime}
            onChange={(value) => {
              nlpParseRef.current = null;
              dueDateSetByTitleNlpRef.current = false;
              dueDateManuallySetRef.current = value !== null;
              itemProps.dueDate.onChange?.(value);
            }}
          />,
        ];
      case "recurrence":
        if (!isFieldEnabled("dueDate") || !values.dueDate) {
          return [];
        }

        return [
          <Form.Checkbox
            key="isRecurring"
            {...itemProps.isRecurring}
            label="Is Recurring"
            onChange={(checked) => {
              recurrenceSourceRef.current = "manual";
              itemProps.isRecurring.onChange?.(checked);
            }}
          />,
          ...(values.isRecurring
            ? [
                <Form.Dropdown
                  key="frequency"
                  {...itemProps.frequency}
                  title="Frequency"
                  onChange={(val) => {
                    recurrenceSourceRef.current = "manual";
                    itemProps.frequency.onChange?.(val);
                  }}
                >
                  <Form.Dropdown.Item title="Daily" value="daily" />
                  <Form.Dropdown.Item title="Weekdays" value="weekdays" />
                  <Form.Dropdown.Item title="Weekends" value="weekends" />
                  <Form.Dropdown.Item title="Weekly" value="weekly" />
                  <Form.Dropdown.Item title="Monthly" value="monthly" />
                  <Form.Dropdown.Item title="Yearly" value="yearly" />
                </Form.Dropdown>,
                <Form.TextField
                  key="interval"
                  {...itemProps.interval}
                  title="Interval"
                  placeholder="1"
                  onChange={(val) => {
                    recurrenceSourceRef.current = "manual";
                    itemProps.interval.onChange?.(val);
                  }}
                />,
                <Form.Description key="recurrenceDescription" text={recurrenceDescription} />,
              ]
            : []),
        ];
      case "priority":
        return [<PriorityDropdown key="priority" {...itemProps.priority} storeValue />];
      case "tags":
        return [
          <Form.TextField
            key="tags"
            {...itemProps.tags}
            title="Tags"
            placeholder="work, urgent or #work #urgent"
            info="Supports comma- or space-separated tags with or without #. Stored in Apple Reminders native tag format."
          />,
        ];
      case "location":
        return [
          ...(hasLocations
            ? [
                <Form.Dropdown key="location" {...itemProps.location} title="Location">
                  <Form.Dropdown.Item title="None" value="" />

                  {locations.map((location) => {
                    return (
                      <Form.Dropdown.Item
                        icon={location.icon}
                        key={location.id}
                        title={location.name}
                        value={location.id}
                      />
                    );
                  })}

                  <Form.Dropdown.Item icon={Icon.Pencil} title="Custom Location" value="custom" />
                </Form.Dropdown>,
              ]
            : []),
          ...(values.location === "custom" || !hasLocations
            ? [
                <Form.TextField key="address" {...itemProps.address} title="Address" placeholder="Enter an address" />,
                <Form.Dropdown
                  key="proximity"
                  {...itemProps.proximity}
                  title="Proximity"
                  info="Whether you want to trigger the reminder when arriving at the place or when leaving it"
                >
                  <Form.Dropdown.Item title="Arriving" value="enter" />
                  <Form.Dropdown.Item title="Leaving" value="leave" />
                </Form.Dropdown>,
                <Form.TextField
                  key="radius"
                  {...itemProps.radius}
                  title="Radius"
                  placeholder="100"
                  info="The minimum distance in meters from the place that would trigger the reminder"
                />,
              ]
            : []),
        ];
      default:
        return [];
    }
  };

  const renderedGroups = formLayout.reduce<ReactElement[][]>(
    (groups, item) => {
      const currentGroup = groups[groups.length - 1];

      if (item.type === "separator") {
        if (currentGroup.length > 0) {
          groups.push([]);
        }
        return groups;
      }

      if (!item.enabled) {
        return groups;
      }

      const nodes = renderFieldNodes(item.id);
      if (nodes.length > 0) {
        currentGroup.push(...nodes);
      }

      return groups;
    },
    [[]],
  );

  const visibleGroups = renderedGroups.filter((group) => group.length > 0);

  return (
    <Form
      isLoading={isLoading || isLoadingLayout}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            icon={Icon.Plus}
            onSubmit={(values) => submitWithOptions(values as CreateReminderValues)}
            title="Create Reminder"
          />
          <Action.SubmitForm
            icon={Icon.Window}
            onSubmit={(values) => submitWithOptions(values as CreateReminderValues, { closeWindowAfterCreate: true })}
            shortcut={{ modifiers: ["cmd", "shift"], key: "enter" }}
            title="Create Reminder and Close Window"
          />
          <Action.Push
            icon={Icon.Pin}
            title="Add Saved Location"
            shortcut={{ modifiers: ["cmd"], key: "l" }}
            target={<LocationForm onSubmit={addLocationsAndSetValue} />}
          />
          <Action.Push
            icon={Icon.Gear}
            title="Customize Create Reminder Form"
            target={<CustomizeCreateReminderForm />}
          />
          <Action.Push icon={Icon.Bolt} title="Manage Create Actions" target={<ManageCreateActions />} />
        </ActionPanel>
      }
      enableDrafts={!listId}
    >
      {visibleGroups.flatMap((group, index) => [
        ...(index > 0 ? [<Form.Separator key={`separator-${index}`} />] : []),
        ...group,
      ])}
    </Form>
  );
}

export default function Command({ draftValues }: LaunchProps<{ draftValues: CreateReminderDraftValues }>) {
  return <CreateReminderForm draftValues={draftValues} />;
}
