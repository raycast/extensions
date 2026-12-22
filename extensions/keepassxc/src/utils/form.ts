import { type Form, showToast, Toast } from "@raycast/api";
import { useForm } from "@raycast/utils";

/**
 * Shows the validation errors of a form under their fields, focusing the first field,
 * which may be out of view, and a failure toast with the action that couldn't be done
 *
 * @param form - The `setValidationError` and `focus` of `useForm`
 * @param title - The title of the toast (e.g. "Can't Create Entry")
 * @param errors - The error messages, by field
 */
const showValidationErrors = <Field extends string>(
  form: { setValidationError: (id: Field, error: string) => void; focus: (id: Field) => void },
  title: string,
  errors: NoInfer<Partial<Record<Field, string>>>,
): void => {
  const entries = Object.entries(errors) as [Field, string][];
  entries.forEach(([field, error]) => form.setValidationError(field, error));
  form.focus(entries[0][0]);
  showToast(Toast.Style.Failure, title, entries[0][1]);
};

/**
 * `useForm` with `refuse`, refusing a submit with a failure toast
 *
 * The checks run in `onSubmit`, through `refuse` (not `validation`, whose refusals have no
 * toast). An instant check calls the same function from the field's `onBlur` or
 * `onChange`, and `useForm` clears an error once its field changes
 *
 * @param title - The title of the toast (e.g. "Can't Create Entry")
 * @param props - The props of `useForm`
 * @returns The result of `useForm`, with `refuse`
 */
const useFormWithToast = <T extends Form.Values>(title: string, props: Parameters<typeof useForm<T>>[0]) => {
  const form = useForm<T>(props);
  return {
    ...form,
    refuse: (errors: Partial<Record<Extract<keyof T, string>, string>>): void =>
      showValidationErrors<Extract<keyof T, string>>(form, title, errors),
  };
};

export { showValidationErrors, useFormWithToast };
