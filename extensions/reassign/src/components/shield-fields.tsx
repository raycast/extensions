import { Form, Icon } from "@raycast/api";
import type { ActivityType, Area } from "../lib/schedule-model";

export interface ShieldValue {
  on: boolean;
  areaIds: string[];
  activityTypeIds: string[];
}

/**
 * The time shield of a group, as in the web app: a switch, and the areas and activities when it is on.
 * On with no picks accepts any block. Off sends no shield (reassign#2112).
 */
export function ShieldFields(props: {
  areas: Area[];
  activityTypes: ActivityType[];
  value: ShieldValue;
  onChange: (next: Partial<ShieldValue>) => void;
}) {
  const { areas, activityTypes, value, onChange } = props;
  return (
    <>
      <Form.Checkbox
        id="shieldOn"
        title="Time Shield"
        label="On"
        value={value.on}
        onChange={(on) => onChange({ on })}
        info="A shield names the areas and activity types that belong in this group. With no picks, it accepts any activity."
      />
      {value.on && (
        <>
          <Form.TagPicker
            id="shieldAreaIds"
            title="Shield Areas"
            value={value.areaIds}
            onChange={(areaIds) => onChange({ areaIds })}
            info="The activities in this group should have one of these areas. Leave it empty to accept any area."
          >
            {areas.map((area) => (
              <Form.TagPicker.Item
                key={area.id}
                value={area.id}
                title={area.name}
                icon={{ source: Icon.Dot, tintColor: area.color }}
              />
            ))}
          </Form.TagPicker>
          <Form.TagPicker
            id="shieldActivityTypeIds"
            title="Shield Activity Types"
            value={value.activityTypeIds}
            onChange={(activityTypeIds) => onChange({ activityTypeIds })}
            info="Leave it empty to accept any activity type."
          >
            {activityTypes.map((type) => (
              <Form.TagPicker.Item key={type.id} value={type.id} title={type.name} />
            ))}
          </Form.TagPicker>
        </>
      )}
    </>
  );
}
