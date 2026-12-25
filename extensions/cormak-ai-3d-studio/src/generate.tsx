import {
  Action,
  ActionPanel,
  Clipboard,
  Detail,
  Form,
  Icon,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { randomUUID } from "node:crypto";
import { useRef, useState } from "react";
import { api } from "./auth";
import { importPhoto, readClipboardPhoto, readPhoto } from "./images";
import { JobDetail, ModelList } from "./models";
import {
  AccountActions,
  aiSettings,
  billing,
  Refresh,
  report,
  Session,
  useRemote,
} from "./session";
import {
  ApiError,
  InputError,
  message,
  type Account,
  type ImageInput,
  type Input,
  type InputMode,
  type Preset,
  type Quote,
} from "./wire";

const titles: Record<InputMode, string> = {
  reference: "Image to 3D",
  multi: "Multi-View to 3D",
  text: "Text to 3D",
};
const views = ["Front", "Back", "Left", "Right"] as const;
type View = (typeof views)[number];
type Values = Partial<Record<View, string[]>> & {
  preset: string;
  prompt?: string;
  url?: string;
};

export function Generate({ mode }: { mode: InputMode }) {
  return (
    <Session>
      {(account, refresh) => (
        <Generator
          key={account.user_id}
          account={account}
          refreshAccount={refresh}
          mode={mode}
        />
      )}
    </Session>
  );
}

function Generator({
  mode,
  account,
  refreshAccount,
}: {
  mode: InputMode;
  account: Account;
  refreshAccount: () => void;
}) {
  const { push } = useNavigation();
  const remote = useRemote(
    () => api<{ presets: Preset[] }>("capabilities"),
    [],
  );
  const presets =
    remote.value?.presets.filter(
      (preset) => preset.kind === "model3d" && preset.options.input === mode,
    ) ?? [];
  const [clipboard, setClipboard] = useState<ImageInput>();
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const review = async (values: Values) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const prompt = values.prompt?.trim() || "";
      if (prompt.length > 800 || (mode === "text" && !prompt))
        throw new InputError("Enter a description of up to 800 characters.");
      const images: { label: string; value: ImageInput }[] = [];
      if (mode === "reference") {
        const file = values.Front?.[0];
        const url = values.url?.trim();
        if (
          Number(Boolean(file)) +
            Number(Boolean(url)) +
            Number(Boolean(clipboard)) !==
          1
        ) {
          throw new InputError(
            "Choose one image source: a file, a direct HTTPS link, or an image file from the clipboard.",
          );
        }
        const value = file
          ? await readPhoto(file)
          : url
            ? await importPhoto(url)
            : clipboard;
        if (value) images.push({ label: "Reference", value });
      }
      if (mode === "multi") {
        if (!values.Front?.[0])
          throw new InputError(
            "Choose a front view and at least one other view.",
          );
        for (const view of views) {
          const path = values[view]?.[0];
          if (path) images.push({ label: view, value: await readPhoto(path) });
        }
        if (
          new Set(images.map(({ value }) => value.data)).size !==
            images.length ||
          images.length < 2
        ) {
          throw new InputError(
            "Use two to four different photos of the same object.",
          );
        }
      }
      const preset = presets.find((item) => item.id === values.preset);
      if (!preset) throw new InputError("Choose a generation preset.");
      const input: Input = {
        prompt,
        ...(images.length
          ? {
              image: images[0].value,
              additional_images: images.slice(1).map(({ value }) => value),
            }
          : {}),
      };
      const quote = await api<Quote>("quote", { price_id: preset.id });
      push(
        <Review
          account={account}
          preset={preset}
          original={quote}
          input={input}
          images={images}
        />,
      );
    } catch (error) {
      await report(error);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  if (!account.consent || !presets.length) {
    return (
      <Detail
        isLoading={remote.busy}
        markdown={[
          "# " + titles[mode],
          !account.consent
            ? "Review and accept AI data processing in Cormak to enable generation."
            : remote.error
              ? message(remote.error)
              : remote.busy
                ? "Checking available presets…"
                : "Cormak has no available presets for this mode. Refresh to check again.",
        ].join("\n\n")}
        actions={
          <ActionPanel>
            {!account.consent && (
              <Action.OpenInBrowser
                title="Review AI Data Processing"
                url={aiSettings}
              />
            )}
            <Refresh
              onAction={() => {
                refreshAccount();
                remote.refresh();
              }}
            />
            <Action.Push
              title="My 3D Models"
              target={<ModelList navigationTitle="My 3D Models" />}
            />
            <AccountActions />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <Form
      isLoading={busy || remote.busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Review Price" onSubmit={review} />
          {mode === "reference" && (
            <Action
              title={
                clipboard
                  ? "Clear Clipboard Image"
                  : "Use Image File from Clipboard"
              }
              icon={Icon.Clipboard}
              shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
              onAction={async () => {
                if (clipboard) {
                  setClipboard(undefined);
                  return;
                }
                try {
                  const { file } = await Clipboard.read();
                  if (!file)
                    throw new InputError(
                      "Copy an image file in Finder, or paste a direct HTTPS link into the URL field.",
                    );
                  setClipboard(await readClipboardPhoto(String(file)));
                } catch (error) {
                  await report(error);
                }
              }}
            />
          )}
          <Action.Push
            title="My 3D Models"
            target={<ModelList navigationTitle="My 3D Models" />}
          />
          <AccountActions />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="preset" title="Preset" defaultValue={presets[0].id}>
        {presets.map((item) => (
          <Form.Dropdown.Item
            key={item.id}
            value={item.id}
            title={item.options.label}
          />
        ))}
      </Form.Dropdown>
      {mode === "reference" && (
        <>
          <Form.FilePicker
            id="Front"
            title="Image File"
            allowMultipleSelection={false}
            canChooseDirectories={false}
          />
          <Form.TextField id="url" title="Image URL" placeholder="https://…" />
          {clipboard && (
            <Form.Description text="An image file from the clipboard is selected." />
          )}
        </>
      )}
      {mode === "multi" &&
        views.map((view) => (
          <Form.FilePicker
            key={view}
            id={view}
            title={view}
            allowMultipleSelection={false}
            canChooseDirectories={false}
          />
        ))}
      {mode !== "text" && (
        <Form.Description text="PNG, JPEG, or WebP. Up to 2.25 MB per photo." />
      )}
      {mode === "multi" && (
        <Form.Description text="Use a front view and one to three other views of the same object." />
      )}
      <Form.TextArea
        id="prompt"
        title={mode === "text" ? "Description" : "Texture Description"}
        placeholder={
          mode === "text"
            ? "Describe the object, material, and shape"
            : "Optional"
        }
      />
    </Form>
  );
}

function Review({
  account,
  preset,
  original,
  input,
  images,
}: {
  account: Account;
  preset: Preset;
  original: Quote;
  input: Input;
  images: { label: string; value: ImageInput }[];
}) {
  const [quote, setQuote] = useState(original);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const id = useRef(randomUUID());
  const inFlight = useRef(false);
  const { push } = useNavigation();

  const refresh = async () => {
    if (inFlight.current || uncertain) return;
    inFlight.current = true;
    setBusy(true);
    try {
      setQuote(await api<Quote>("quote", { price_id: preset.id }));
      setError("");
    } catch (error) {
      setError(message(error));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const submit = async () => {
    if (inFlight.current) return;
    if (!uncertain && Date.parse(quote.expires_at) <= Date.now()) {
      await refresh();
      return;
    }
    inFlight.current = true;
    setBusy(true);
    try {
      const session = await api<Account>("account");
      if (session.user_id !== account.user_id)
        throw new InputError("The Cormak account changed. Start a new review.");
      const job = await api<Pick<JobId, "id">>("jobs", {
        ...input,
        id: id.current,
        price_id: quote.price_id,
        credits: quote.credits,
        version: quote.version,
        ticket: quote.ticket,
      });
      await showToast({
        title: "Generation queued",
        style: Toast.Style.Success,
      });
      push(<JobDetail id={job.id} />);
    } catch (error) {
      if (error instanceof ApiError && error.code === "quote_changed") {
        setUncertain(false);
        setError(message(error));
      } else if (error instanceof ApiError && error.status === 402) {
        setUncertain(false);
        setQuote({ ...quote, funded: false });
        setError(message(error));
      } else if (
        error instanceof ApiError &&
        error.status === 409 &&
        error.code === "idempotency_conflict"
      ) {
        setUncertain(false);
        setError(message(error));
      } else if (
        (error instanceof ApiError && error.status < 500) ||
        error instanceof InputError
      ) {
        setError(message(error));
      } else {
        setUncertain(true);
        setError(
          "Cormak did not confirm whether it accepted the request. Retry this same request or check My 3D Models.",
        );
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const reviewRuns = quote.review_runs_remaining;
  const sponsored = reviewRuns !== undefined;
  const pricing = sponsored
    ? `**0 AI credits** · ${reviewRuns} sponsored review runs remaining`
    : `**${quote.credits} AI credits maximum**`;
  const funding = sponsored
    ? "Cormak funds this review run. Submitting uses one run from the review allowance."
    : quote.funded
      ? "Cormak reserves the maximum. When the model is ready, Cormak charges the settled price and releases unused credits."
      : "Your verified purchased balance does not cover this quote. Open Cormak Billing, then refresh the quote.";

  return (
    <Detail
      navigationTitle="Review and Generate"
      isLoading={busy}
      markdown={[
        "# Review and Generate",
        `${pricing} · ${titles[preset.options.input]} · GLB`,
        funding,
        "Cormak sends your selected inputs to its 3D provider for generation.",
        ...images.map(
          ({ label, value }) =>
            `**${label}**\n\n![${label}](data:${value.mime_type};base64,${value.data})`,
        ),
        error,
      ]
        .filter(Boolean)
        .join("\n\n")}
      actions={
        <ActionPanel>
          {(quote.funded || uncertain) && (
            <Action
              title={uncertain ? "Retry Same Request" : "Generate 3D Model"}
              icon={Icon.Box}
              onAction={submit}
            />
          )}
          {!uncertain && <Refresh onAction={refresh} />}
          <Action.Push
            title="My 3D Models"
            target={<ModelList navigationTitle="My 3D Models" />}
          />
          {!sponsored && (
            <Action.OpenInBrowser title="Buy Credits" url={billing} />
          )}
        </ActionPanel>
      }
    />
  );
}

type JobId = { id: string };
