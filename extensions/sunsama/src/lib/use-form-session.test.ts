import { expect, it, vi } from "vitest";

let session: string | undefined;
vi.mock("react", () => ({
  useRef: <T>(current: T) => ({ current }),
  useState: <T>(value: T) => [value, () => undefined],
  useEffect: (run: () => void) => run(),
}));
vi.mock("./mcp", () => ({
  shownSession: () => "first",
  connectedSession: async () => session,
}));

it("doesn't submit picks made under another sign-in", async () => {
  const { useFormSession } = await import("./use-form-session");
  const reset = vi.fn();
  const submitSession = useFormSession(reset);

  session = "first";
  expect(await submitSession(true)).toBe("first");
  expect(reset).not.toHaveBeenCalled();

  session = "second";
  await expect(submitSession(true)).rejects.toThrow("signed in again");
  expect(reset).toHaveBeenCalledTimes(1);
  expect(await submitSession(true)).toBe("second");
});

it("lets a first sign-in through when nothing was picked", async () => {
  const { useFormSession } = await import("./use-form-session");
  session = "second";
  expect(await useFormSession(() => undefined)(false)).toBe("second");
});
