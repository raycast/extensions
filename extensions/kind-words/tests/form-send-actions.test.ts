import { beforeEach, describe, expect, it, vi } from "vitest";

const paste = vi.fn(async () => {});
const copy = vi.fn(async () => {});
const close = vi.fn(async () => {});
const hud = vi.fn(async () => {});
const pop = vi.fn();
const root = vi.fn();
const sent = vi.fn(async () => {});
const failure = vi.fn();
const toast = vi.fn();

vi.mock("react", () => ({ useRef: (current: boolean) => ({ current }) }));
vi.mock("@raycast/utils", () => ({ showFailureToast: failure }));
vi.mock("@raycast/api", () => ({
  Action: { SubmitForm: "submit" },
  Clipboard: { paste, copy },
  closeMainWindow: close,
  getPreferenceValues: () => ({ primaryAction: "paste" }),
  Icon: {},
  popToRoot: root,
  PopToRootType: { Suspended: "suspended" },
  showHUD: hud,
  showToast: toast,
  Toast: { Style: { Failure: "failure" } },
  useNavigation: () => ({ pop }),
}));

const { FormSendActions } = await import("../src/lib/actions");
const text = "Thanks for the review.";

// Use both submit callbacks from one rendered action panel so they share the in-flight guard.
function panel(returnAfterSend = false) {
  const [primary, secondary] = FormSendActions({ text, onSent: sent, returnAfterSend }).props.children;
  return { sendPaste: primary.props.onSubmit, sendCopy: secondary.props.onSubmit };
}

beforeEach(() => vi.resetAllMocks());

describe("FormSendActions", () => {
  it("delivers only once when Paste is pressed twice and Copy is pressed while busy", async () => {
    const { sendPaste, sendCopy } = panel();
    expect(await Promise.all([sendPaste(), sendPaste(), sendCopy()])).toEqual([true, false, false]);
    expect(close).toHaveBeenCalledExactlyOnceWith({ popToRootType: "suspended" });
    expect(close).toHaveBeenCalledBefore(paste);
    expect(paste).toHaveBeenCalledExactlyOnceWith(text);
    expect(copy).not.toHaveBeenCalled();
    expect(sent).toHaveBeenCalledOnce();
    expect(sent).toHaveBeenCalledBefore(root);
    expect(root).toHaveBeenCalledOnce();
    expect(pop).not.toHaveBeenCalled();
  });

  it.each(["paste", "copy"])("returns one view to the answer after a successful %s", async (action) => {
    const { sendPaste, sendCopy } = panel(true);
    expect(await (action === "paste" ? sendPaste() : sendCopy())).toBe(true);
    expect(action === "paste" ? paste : copy).toHaveBeenCalledExactlyOnceWith(text);
    expect(sent).toHaveBeenCalledBefore(pop);
    expect(pop).toHaveBeenCalledOnce();
    expect(root).not.toHaveBeenCalled();
  });

  it("keeps a successful copy successful if the HUD and onSent fail", async () => {
    hud.mockRejectedValueOnce(new Error("HUD unavailable"));
    sent.mockRejectedValueOnce(new Error("history unavailable"));
    expect(await panel().sendCopy()).toBe(true);
    expect(copy).toHaveBeenCalledExactlyOnceWith(text);
    expect(hud).toHaveBeenCalledWith("Copied to Clipboard", { popToRootType: "suspended" });
    expect(sent).toHaveBeenCalledOnce();
    expect(root).toHaveBeenCalledOnce();
    expect(failure).not.toHaveBeenCalled();
  });

  it("returns to the answer after clipboard fallback even if the HUD fails", async () => {
    paste.mockRejectedValueOnce(new Error("no target"));
    hud.mockRejectedValueOnce(new Error("HUD unavailable"));
    expect(await panel(true).sendPaste()).toBe(true);
    expect(paste).toHaveBeenCalledBefore(copy);
    expect(copy).toHaveBeenCalledExactlyOnceWith(text);
    expect(sent).toHaveBeenCalledOnce();
    expect(pop).toHaveBeenCalledOnce();
    expect(root).not.toHaveBeenCalled();
  });

  it("keeps the form open on total failure, then allows another press", async () => {
    const { sendPaste } = panel(true);
    paste.mockRejectedValueOnce(new Error("no target"));
    copy.mockRejectedValueOnce(new Error("no clipboard"));
    expect(await sendPaste()).toBe(false);
    expect(hud).toHaveBeenCalledWith(expect.stringContaining("Couldn't paste or copy"), { popToRootType: "suspended" });
    expect(sent).not.toHaveBeenCalled();
    expect(pop).not.toHaveBeenCalled();
    expect(root).not.toHaveBeenCalled();
    expect(await sendPaste()).toBe(true);
    expect(sent).toHaveBeenCalledOnce();
    expect(pop).toHaveBeenCalledOnce();
  });

  it("reports a failed direct copy without clearing the draft", async () => {
    const error = new Error("no clipboard");
    copy.mockRejectedValueOnce(error);
    expect(await panel().sendCopy()).toBe(false);
    expect(failure).toHaveBeenCalledWith(error, { title: "Couldn't copy" });
    expect(sent).not.toHaveBeenCalled();
    expect(root).not.toHaveBeenCalled();
    expect(pop).not.toHaveBeenCalled();
  });

  it("uses ordinary actions for an unfinished note so neither press submits the form", async () => {
    const blockedReason = "Fill in the blank.";
    const actions = FormSendActions({ text, blockedReason, onSent: sent }).props.children;
    expect(actions).toHaveLength(2);
    for (const action of actions) {
      expect(action.props.onSubmit).toBeUndefined();
      await action.props.onAction();
    }
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: blockedReason }));
    expect(copy).not.toHaveBeenCalled();
    expect(paste).not.toHaveBeenCalled();
    expect(sent).not.toHaveBeenCalled();
  });
});
