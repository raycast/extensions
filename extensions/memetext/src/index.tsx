import { Form, ActionPanel, Action, Toast, showToast, Clipboard } from "@raycast/api";
import { useState } from "react";

export default function Command() {
  const [line1, setLine1] = useState("");
  const [line2, setLine2] = useState("");
  const [fontSize, setFontSize] = useState("32");
  const [color, setColor] = useState("white");

  const handleSubmit = async () => {
    const overlayText = `${line1}\n${line2}`;
    await Clipboard.copy(overlayText);
    await showToast({
      style: Toast.Style.Success,
      title: "Overlay settings saved",
      message: `Copied "${line1}" / "${line2}" to clipboard`,
    });
  };

  return (
    <Form
      actions={
        <ActionPanel>
          <Action title="Copy Text" onAction={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Line 1 (top)"
        placeholder="Top text"
        value={line1}
        onChange={setLine1}
      />
      <Form.TextField
        title="Line 2 (bottom)"
        placeholder="Bottom text"
        value={line2}
        onChange={setLine2}
      />
      <Form.Dropdown
        title="Font size"
        value={fontSize}
        onChange={setFontSize}
      >
        <Form.Dropdown.Item title="Small (24px)" value="24" />
        <Form.Dropdown.Item title="Medium (32px)" value="32" />
        <Form.Dropdown.Item title="Large (48px)" value="48" />
        <Form.Dropdown.Item title="XL (64px)" value="64" />
      </Form.Dropdown>
      <Form.Dropdown
        title="Text color"
        value={color}
        onChange={setColor}
      >
        <Form.Dropdown.Item title="White" value="white" />
        <Form.Dropdown.Item title="Black" value="black" />
        <Form.Dropdown.Item title="Yellow" value="yellow" />
        <Form.Dropdown.Item title="Red" value="red" />
      </Form.Dropdown>
    </Form>
  );
}
