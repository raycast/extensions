import { showToast, Toast } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { showValidationErrors, useFormWithToast } from "./form";

vi.mock("@raycast/api", () => ({ showToast: vi.fn(), Toast: { Style: { Failure: "failure" } } }));
vi.mock("@raycast/utils", () => ({ useForm: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("showValidationErrors", () => {
  it("shows the errors under their fields, focuses the first one, and shows it in a toast with the title", () => {
    const form = { setValidationError: vi.fn(), focus: vi.fn() };
    showValidationErrors(form, "Title", { a: "Invalid A", b: "Invalid B" });
    expect(form.setValidationError.mock.calls).toEqual([
      ["a", "Invalid A"],
      ["b", "Invalid B"],
    ]);
    expect(form.focus).toHaveBeenCalledWith("a");
    expect(showToast).toHaveBeenCalledExactlyOnceWith(Toast.Style.Failure, "Title", "Invalid A");
  });
});

describe("useFormWithToast", () => {
  it("returns the form of useForm, with refuse showing the errors in a toast with the title", () => {
    const form = { setValidationError: vi.fn(), focus: vi.fn(), values: { a: "" } };
    vi.mocked(useForm).mockReturnValue(form as unknown as ReturnType<typeof useForm>);
    const props = { onSubmit: vi.fn() };
    // useForm is mocked: the hook runs without React
    const { values, refuse } = useFormWithToast<{ a: string }>("Can't Do", props);
    expect(useForm).toHaveBeenCalledExactlyOnceWith(props);
    expect(values).toBe(form.values);
    refuse({ a: "Invalid A" });
    expect(form.setValidationError).toHaveBeenCalledWith("a", "Invalid A");
    expect(form.focus).toHaveBeenCalledWith("a");
    expect(showToast).toHaveBeenCalledExactlyOnceWith(Toast.Style.Failure, "Can't Do", "Invalid A");
  });
});
