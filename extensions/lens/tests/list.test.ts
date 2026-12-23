import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SendToLensAction } from "../src/components/list";
import { sendToLens } from "../src/lib/lens";

vi.mock("../src/lib/lens", () => ({
  openLens: vi.fn(),
  sendToLens: vi.fn(),
}));

const mockedSendToLens = vi.mocked(sendToLens);

beforeEach(() => {
  vi.resetAllMocks();
});

function actionHandler(element: ReactElement<{ onAction: () => Promise<void> }>) {
  return element.props.onAction;
}

describe("SendToLensAction", () => {
  it("forwards showHud and awaits onSent after a successful send", async () => {
    mockedSendToLens.mockResolvedValue(true);
    const { promise: send, resolve: finishSend } = Promise.withResolvers<void>();
    const onSent = vi.fn(() => send);
    const action = SendToLensAction({
      url: "https://example.com/",
      title: "Example",
      showHud: false,
      onSent,
    });

    const pending = actionHandler(action)();
    await Promise.resolve();

    expect(mockedSendToLens).toHaveBeenCalledWith("https://example.com/", "Example", { showHud: false });
    expect(onSent).toHaveBeenCalledTimes(1);

    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);

    finishSend();
    await pending;
    expect(settled).toBe(true);
  });

  it("does not call onSent when the send fails", async () => {
    mockedSendToLens.mockResolvedValue(false);
    const onSent = vi.fn();
    const action = SendToLensAction({ url: "https://example.com/", title: "Example", onSent });

    await actionHandler(action)();

    expect(onSent).not.toHaveBeenCalled();
  });
});
