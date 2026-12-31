import { FieldError } from "./forms";
import type { Channel } from "./catalog";
import type { Field, Route, Values } from "./types";

const content = new Set([
  "subject",
  "text",
  "html",
  "category",
  "image",
  "video",
  "audio",
  "sticker",
  "document",
  "location",
  "interactive",
  "rich_link",
  "contact_cards",
  "binary",
  "media_urls",
  "template",
]);
const types: Record<string, string> = {
  message: "Write a Message",
  text: "Text",
  image: "Image",
  video: "Video",
  audio: "Audio",
  document: "Document",
  sticker: "Sticker",
  location: "Location",
  contact_cards: "Contact Cards",
  rich_link: "Rich Link",
  interactive: "Interactive Message",
  binary: "Binary SMS",
  template: "Use a Template",
};

export function messageModes(operation: Route, channel: Channel) {
  const names =
    channel === "email"
      ? ["message", "template"]
      : [
          "text",
          "image",
          "video",
          "audio",
          "document",
          "sticker",
          "location",
          "contact_cards",
          "rich_link",
          "interactive",
          "binary",
          "template",
        ];
  return names
    .filter((name) => name === "message" || operation.body.some((field) => field.name === name))
    .map((id) => ({
      id,
      title: channel === "sms" && id === "text" ? "Text or MMS" : types[id],
    }));
}

export function composerFields(operation: Route, channel: Channel, mode: string, values: Values): Field[] {
  const selected = new Set(mode === "message" ? ["subject", "text", "html", "category"] : [mode]);
  if (mode !== "template" && channel === "sms") selected.add("category");
  if (channel === "email") selected.add("category");
  if (mode === "text" && channel === "sms") {
    selected.add("media_urls");
    selected.add("subject");
  }
  if (mode !== "template" && channel === "amb") {
    selected.add("text");
    selected.add("category");
  }
  const ordered = [
    "from",
    "to",
    "cc",
    "bcc",
    "reply_to",
    "subject",
    "text",
    "html",
    "template",
    "image",
    "video",
    "audio",
    "document",
    "sticker",
    "location",
    "contact_cards",
    "rich_link",
    "interactive",
    "binary",
    "media_urls",
    "category",
    "attachments",
    "tags",
  ];
  return (
    operation.body
      // SMS reserves these public fields for unshipped features. Keep them out of
      // both the controls and payload, including values retained from older drafts.
      .filter(
        (field) =>
          channel !== "sms" ||
          ![
            "scheduled_at",
            "broadcast_id",
            "campaign_id",
            "audience_id",
            "contact_id",
            "topic_id",
            "personalization",
          ].includes(field.name),
      )
      .filter((field) => !content.has(field.name) || selected.has(field.name))
      .filter((field) => !(channel === "email" && mode === "template" && field.name === "parameters"))
      .map((field) => {
        if (channel === "amb" && mode !== "text" && field.name === "text")
          return {
            ...field,
            fields: field.fields?.filter((child) => child.name !== "link_previews"),
          };
        if (
          channel === "amb" &&
          field.name === mode &&
          mode !== "text" &&
          mode !== "template" &&
          mode !== "interactive"
        )
          return { ...field, required: true };
        if (channel === "sms" && field.name === "options")
          return {
            ...field,
            fields: field.fields?.filter(
              (child) =>
                !["max_price_per_segment", "track_clicks"].includes(child.name) &&
                !(mode === "binary" && child.name === "smart_encoding"),
            ),
          };
        if (channel === "sms" && mode === "binary") {
          // Binary SMS cannot inherit a category or use smart encoding. A profile
          // can still supply its sender. UDH is mandatory on the send contract.
          if (field.name === "category") return { ...field, required: true, values: ["transactional"] };
          if (field.name === "binary")
            return {
              ...field,
              required: true,
              fields: field.fields?.map((child) => (child.name === "udh" ? { ...child, required: true } : child)),
            };
        }
        // Profiles can supply sender and free-text category defaults.
        if (
          channel === "sms" &&
          mode !== "template" &&
          !String(values.messaging_profile_id ?? "").trim() &&
          ["from", "category"].includes(field.name)
        )
          return { ...field, required: true };
        if (field.name === "template")
          return {
            ...field,
            required: true,
            fields: field.fields
              ?.filter((child) => !["slug", "name"].includes(child.name))
              .map((child) => (child.name === "id" ? { ...child, required: true } : child)),
          };
        if (field.name === "interactive" && channel === "amb") {
          const variants = ["list_picker", "quick_reply", "event", "dynamic", "imessage_app"];
          const selected = String(values.appleInteractiveType ?? "list_picker");
          return {
            ...field,
            required: true,
            fields: field.fields
              ?.filter((child) => !variants.includes(child.name) || child.name === selected)
              .map((child) => (child.name === selected ? { ...child, required: true } : child)),
          };
        }
        return field;
      })
      .sort(
        (a, b) =>
          (ordered.includes(a.name) ? ordered.indexOf(a.name) : 99) -
          (ordered.includes(b.name) ? ordered.indexOf(b.name) : 99),
      )
  );
}

export function defaultComposeValues(channel: Channel, initialValues: Values = {}, defaultEmailFrom?: string): Values {
  const sender = defaultEmailFrom?.trim();
  if (channel === "email" && sender && !String(initialValues.from ?? "").trim()) {
    return { ...initialValues, from: sender };
  }
  return initialValues;
}

export function primaryField(field: Field): boolean {
  return (
    field.required ||
    content.has(field.name) ||
    ["from", "to", "cc", "bcc", "reply_to", "attachments", "tags"].includes(field.name)
  );
}

export function validateMessageContent(channel: Channel, body: Values): void {
  if (body.template) return;
  if (channel === "amb" && body.rich_link && Object.keys(body.rich_link as Values).length === 0)
    throw new FieldError("rich_link", "Add a rich link preview or a URL for Apple to preview.");
  const hasContent =
    [
      "text",
      "html",
      "image",
      "video",
      "audio",
      "sticker",
      "document",
      "location",
      "interactive",
      "rich_link",
      "contact_cards",
      "binary",
    ].some((name) => body[name]) ||
    (channel === "sms" && Array.isArray(body.media_urls) && body.media_urls.length > 0);
  if (!hasContent)
    throw new FieldError(
      channel === "email" || channel === "sms" ? "text" : "text.body",
      "Enter a message or select a template.",
    );
  if (channel === "email" && !body.subject) throw new FieldError("subject", "Enter a subject.");
}
