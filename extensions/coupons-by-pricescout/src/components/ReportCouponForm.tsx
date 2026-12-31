import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { reportCoupon } from "../lib/api";
import { detectShopContext } from "../lib/context";
import { normalizeDomain } from "../lib/domain";

interface ReportCouponFormProps {
  initialDomain?: string;
  autoDetect?: boolean;
  isRoot?: boolean;
  onSuccess?: () => void;
}

interface ReportFormValues {
  domain: string;
  code: string;
  title: string;
}

const CODE_PATTERN = /^[A-Z0-9][A-Z0-9\-_.]{1,39}$/;

export function ReportCouponForm({
  initialDomain = "",
  autoDetect = false,
  isRoot = false,
  onSuccess,
}: ReportCouponFormProps) {
  const { pop } = useNavigation();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const domainEditedRef = useRef(false);

  const { handleSubmit, itemProps, setValue } = useForm<ReportFormValues>({
    initialValues: {
      domain: initialDomain,
      code: "",
      title: "",
    },
    validation: {
      domain: (value) => {
        if (!value || !normalizeDomain(value)) {
          return "Please enter a valid domain (e.g. example.com)";
        }
      },
      code: (value) => {
        const normalized = (value || "").trim().replace(/\s+/g, "").toUpperCase();
        if (!CODE_PATTERN.test(normalized)) {
          return "Invalid code (2–40 characters, letters, numbers, - _ .)";
        }
      },
    },
    async onSubmit(values) {
      const normalizedDomain = normalizeDomain(values.domain);
      const normalizedCode = values.code.trim().replace(/\s+/g, "").toUpperCase();
      if (!normalizedDomain) return;

      setIsSubmitting(true);
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Submitting Coupon…",
      });

      try {
        const res = await reportCoupon({
          domain: normalizedDomain,
          code: normalizedCode,
          title: values.title.trim() || undefined,
        });

        const statusMessages: Record<string, string> = {
          approved: "Approved immediately! Thanks for sharing.",
          duplicate: "Code is already active — counted as confirmation!",
          already_reported: "You already submitted this code.",
          pending: "Thank you! The code will be reviewed.",
        };

        toast.style = Toast.Style.Success;
        toast.title = `${normalizedCode} Submitted`;
        toast.message = statusMessages[res.status || "pending"] || "Thank you!";

        onSuccess?.();
        if (!isRoot) {
          pop();
        }
      } catch (err) {
        toast.style = Toast.Style.Failure;
        toast.title = "Submission Failed";
        toast.message = err instanceof Error ? err.message : "Unknown error";
      } finally {
        setIsSubmitting(false);
      }
    },
  });

  const { isLoading: isDetecting } = usePromise(detectShopContext, [], {
    execute: autoDetect && !initialDomain,
    onData: (ctx) => {
      if (ctx?.domain && !domainEditedRef.current) {
        setValue("domain", ctx.domain);
      }
    },
  });

  return (
    <Form
      isLoading={isSubmitting || isDetecting}
      navigationTitle={isRoot ? undefined : "Submit Coupon"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Submit Coupon" icon={Icon.Upload} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Share a working coupon code with the Pricescout Community." />
      <Form.TextField
        {...itemProps.domain}
        title="Store Domain"
        placeholder="e.g. example.com"
        onChange={(value) => {
          domainEditedRef.current = true;
          itemProps.domain.onChange?.(value);
        }}
      />
      <Form.TextField
        {...itemProps.code}
        title="Coupon Code"
        placeholder="e.g. SAVE20"
        onChange={(value) => itemProps.code.onChange?.(value.toUpperCase())}
      />
      <Form.TextField {...itemProps.title} title="Description (Optional)" placeholder="e.g. 15% off orders over $50" />
    </Form>
  );
}
