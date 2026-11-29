import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useEffect, useState } from "react";
import { reportCoupon } from "../lib/api";
import { detectShopContext } from "../lib/context";
import { normalizeDomain } from "../lib/domain";

interface ReportCouponFormProps {
  initialDomain?: string;
  initialUrl?: string;
  autoDetect?: boolean;
  onSuccess?: () => void;
}

const CODE_PATTERN = /^[A-Z0-9][A-Z0-9\-_.]{1,39}$/;

export function ReportCouponForm({
  initialDomain = "",
  initialUrl = "",
  autoDetect = false,
  onSuccess,
}: ReportCouponFormProps) {
  const { pop } = useNavigation();
  const [domain, setDomain] = useState(initialDomain);
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [sourceUrl, setSourceUrl] = useState(initialUrl);
  const [domainError, setDomainError] = useState<string | undefined>();
  const [codeError, setCodeError] = useState<string | undefined>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!autoDetect || initialDomain) return;
    let active = true;
    detectShopContext().then((ctx) => {
      if (!active || !ctx) return;
      setDomain((prev) => prev || ctx.domain);
      setSourceUrl((prev) => prev || ctx.url);
    });
    return () => {
      active = false;
    };
  }, [autoDetect, initialDomain]);

  async function handleSubmit() {
    const normalizedDomain = normalizeDomain(domain);
    const normalizedCode = code.trim().replace(/\s+/g, "").toUpperCase();

    if (!normalizedDomain) {
      setDomainError("Please enter a valid domain (e.g. example.com)");
      return;
    }
    if (!CODE_PATTERN.test(normalizedCode)) {
      setCodeError("Invalid code (2–40 characters, letters, numbers, - _ .)");
      return;
    }

    setIsSubmitting(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Submitting Coupon…",
    });

    try {
      const res = await reportCoupon({
        domain: normalizedDomain,
        code: normalizedCode,
        title: title.trim() || undefined,
        sourceUrl: sourceUrl.trim() || undefined,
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
      pop();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Submission Failed";
      toast.message = err instanceof Error ? err.message : "Unknown error";
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle="Submit Coupon"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Submit Coupon" icon={Icon.Upload} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Share a working coupon code with the Pricescout Community." />
      <Form.TextField
        id="domain"
        title="Store Domain"
        placeholder="e.g. example.com"
        value={domain}
        error={domainError}
        onChange={(value) => {
          setDomain(value);
          if (domainError) setDomainError(undefined);
        }}
      />
      <Form.TextField
        id="code"
        title="Coupon Code"
        placeholder="e.g. SAVE20"
        value={code}
        error={codeError}
        onChange={(value) => {
          setCode(value.toUpperCase());
          if (codeError) setCodeError(undefined);
        }}
      />
      <Form.TextField
        id="title"
        title="Description (Optional)"
        placeholder="e.g. 15% off orders over $50"
        value={title}
        onChange={setTitle}
      />
    </Form>
  );
}
