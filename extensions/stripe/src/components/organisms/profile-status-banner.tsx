import { Color, Detail, Icon, type Image } from "@raycast/api";
import { useProfileContext } from "@src/hooks";
import { getEnvironmentLabel } from "@src/utils/environment-helpers";

interface ProfileStatusBannerProps {
  /**
   * Custom message to display instead of the default
   */
  message?: string;
}

const keyStatusIcon = (hasKey: boolean): Image.ImageLike =>
  hasKey ? { source: Icon.CheckCircle, tintColor: Color.Green } : { source: Icon.XMarkCircle, tintColor: Color.Red };

/**
 * Component that displays the current profile and environment status
 * Use this in Detail or Form views where ListContainer isn't available
 */
export const ProfileStatusBanner = ({ message }: ProfileStatusBannerProps = {}) => {
  const { activeProfile, activeEnvironment } = useProfileContext();

  const envText = `${getEnvironmentLabel(activeEnvironment)} Mode`;

  const defaultMessage = activeProfile
    ? `**Profile:** ${activeProfile.name}\n**Environment:** ${envText}`
    : "No profile selected";

  const displayMessage = message || defaultMessage;

  return (
    <Detail
      markdown={`# Status\n\n${displayMessage}`}
      metadata={
        activeProfile && (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Active Profile" text={activeProfile.name} />
            <Detail.Metadata.Label title="Environment" text={envText} />
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label
              title="Test API Key"
              text={activeProfile.testApiKey ? "Configured" : "Missing"}
              icon={keyStatusIcon(!!activeProfile.testApiKey)}
            />
            <Detail.Metadata.Label
              title="Live API Key"
              text={activeProfile.liveApiKey ? "Configured" : "Missing"}
              icon={keyStatusIcon(!!activeProfile.liveApiKey)}
            />
          </Detail.Metadata>
        )
      }
    />
  );
};
