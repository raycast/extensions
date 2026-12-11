import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useRef } from "react";
import { useStore } from "../hooks/useStore";
import { tagNameTaken } from "../lib/edits";
import type { Tag } from "../lib/types";
import { submitTagForm } from "../services/tags";
import { colors, getRandomColor, getTintColor } from "../utils/utils";

type TagFormValues = {
  name: string;
  color: string;
};

export default function CreateEditTagForm({ tag }: { tag?: Tag }) {
  const { tags } = useStore();
  const { pop } = useNavigation();
  // Saving closes the form once. Pressed twice, it must not close the screen below as well.
  const closed = useRef(false);

  const { handleSubmit, itemProps, setValidationError } = useForm<TagFormValues>({
    async onSubmit(values) {
      // The form goes as soon as the tag is saved, not once the notes' files have followed
      const outcome = await submitTagForm(tag, { name: values.name, color: values.color }, () => {
        if (!closed.current) {
          closed.current = true;
          pop();
        }
      });
      if (outcome === "taken") {
        setValidationError("name", "Tag already exists");
      }
    },
    initialValues: { name: tag?.name ?? "", color: tag?.color ?? getRandomColor().name },
    validation: {
      name: (value) => {
        if (!value) {
          return "Tag is required";
        } else if (value.length > 100) {
          return "Tag < 100 chars";
        } else if (tagNameTaken(tags, value, tag?.name)) {
          return "Tag already exists";
        }
      },
    },
  });

  return (
    <Form
      navigationTitle={tag ? "Edit Tag" : "Create Tag"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={tag ? "Save Tag" : "Create Tag"}
            icon={{ source: Icon.SaveDocument, tintColor: getTintColor("green") }}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField title="Name" placeholder="Tag Name" {...itemProps.name} />
      <Form.Dropdown title="Color" {...itemProps.color}>
        {Object.values(colors).map((color) => (
          <Form.Dropdown.Item
            key={color.name}
            value={color.name}
            title={color.name}
            icon={{ source: "dot.png", tintColor: color.tintColor }}
          />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
