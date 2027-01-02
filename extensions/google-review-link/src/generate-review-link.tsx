import {
  Action,
  ActionPanel,
  Detail,
  Form,
  Icon,
  Toast,
  showToast,
  useNavigation,
} from "@raycast/api";
import QRCode from "qrcode";
import { useState } from "react";

const WRITE_REVIEW_BASE =
  "https://search.google.com/local/writereview?placeid=";
const MAPS_SEARCH_BASE = "https://www.google.com/maps/search/?api=1&query=";
const TOKINO_MAKER_URL =
  "https://tokino.ai/google-review-link?utm_source=raycast&utm_medium=referral&utm_campaign=integration-listings";

function buildGoogleReviewLink(placeId: string): string {
  return WRITE_REVIEW_BASE + encodeURIComponent(placeId.trim());
}

function buildGoogleMapsSearchLink(businessName: string): string {
  return MAPS_SEARCH_BASE + encodeURIComponent(businessName.trim());
}

interface ResultProps {
  reviewUrl: string;
  qrDataUrl: string;
  linkType: "direct_write_review" | "google_maps_search";
  inputValue: string;
}

function ReviewLinkResult({
  reviewUrl,
  qrDataUrl,
  linkType,
  inputValue,
}: ResultProps) {
  const heading =
    linkType === "direct_write_review"
      ? "Direct Google Write-a-Review Link"
      : "Google Maps Business Search Link";

  const markdown = [
    `# ${heading}`,
    "",
    `**URL:** [${reviewUrl}](${reviewUrl})`,
    "",
    `![Google Review QR Code](${qrDataUrl})`,
    "",
    linkType === "google_maps_search"
      ? "> Tip: Supply a Google Place ID for a direct `writereview?placeid=...` URL."
      : "",
    "",
    `Need a ready-to-print QR card for your counter or receipts? Make one free at [Tokino](${TOKINO_MAKER_URL}).`,
  ]
    .filter((line) => line !== undefined)
    .join("\n");

  return (
    <Detail
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Input" text={inputValue} />
          <Detail.Metadata.Label
            title="Link Type"
            text={
              linkType === "direct_write_review"
                ? "Direct Review Form"
                : "Google Maps Search"
            }
          />
          <Detail.Metadata.Link
            title="Review URL"
            target={reviewUrl}
            text="Open in Browser"
          />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Link
            title="Printable QR Card"
            target={TOKINO_MAKER_URL}
            text="Make Free at Tokino"
          />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.CopyToClipboard
            title="Copy Review Link"
            content={reviewUrl}
          />
          <Action.OpenInBrowser title="Open Review Link" url={reviewUrl} />
          <Action.CopyToClipboard
            title="Copy QR Code Data URL"
            content={qrDataUrl}
            icon={Icon.Image}
          />
          <Action.OpenInBrowser
            title="Make Free Printable QR Card"
            url={TOKINO_MAKER_URL}
            icon={Icon.Globe}
          />
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const { push } = useNavigation();
  const [mode, setMode] = useState<"placeId" | "businessName">("placeId");
  const [value, setValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  async function handleSubmit() {
    const trimmed = value.trim();
    if (!trimmed) {
      await showToast({
        style: Toast.Style.Failure,
        title:
          mode === "placeId"
            ? "Enter a Google Place ID"
            : "Enter a Business Name",
      });
      return;
    }

    setIsLoading(true);
    try {
      const reviewUrl =
        mode === "placeId"
          ? buildGoogleReviewLink(trimmed)
          : buildGoogleMapsSearchLink(trimmed);
      const qrDataUrl = await QRCode.toDataURL(reviewUrl, {
        width: 320,
        margin: 2,
        errorCorrectionLevel: "M",
      });
      push(
        <ReviewLinkResult
          reviewUrl={reviewUrl}
          qrDataUrl={qrDataUrl}
          linkType={
            mode === "placeId" ? "direct_write_review" : "google_maps_search"
          }
          inputValue={trimmed}
        />,
      );
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to generate QR code",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Generate Review Link & QR Code"
            onSubmit={handleSubmit}
            icon={Icon.Link}
          />
          <Action.OpenInBrowser
            title="Make Free Printable QR Card"
            url={TOKINO_MAKER_URL}
            icon={Icon.Globe}
          />
        </ActionPanel>
      }
    >
      <Form.Dropdown
        id="mode"
        title="Input Type"
        value={mode}
        onChange={(newValue) => setMode(newValue as "placeId" | "businessName")}
      >
        <Form.Dropdown.Item
          value="placeId"
          title="Google Place ID (direct write-a-review URL)"
        />
        <Form.Dropdown.Item
          value="businessName"
          title="Business Name (Google Maps search URL)"
        />
      </Form.Dropdown>
      <Form.TextField
        id="value"
        title={mode === "placeId" ? "Google Place ID" : "Business Name"}
        placeholder={
          mode === "placeId"
            ? "ChIJN1t_tDeuEmsRUsoyG83frY4"
            : "Acme Plumbing Austin TX"
        }
        value={value}
        onChange={setValue}
      />
      <Form.Description
        title="Printable QR Card"
        text="Need a ready-to-print QR card for your counter or receipts? Make one free at tokino.ai/google-review-link."
      />
    </Form>
  );
}
