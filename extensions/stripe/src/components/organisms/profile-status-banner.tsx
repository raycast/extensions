import { Color, Detail, Icon, type Image } from "@raycast/api";
import { useProfileContext } from "@src/hooks";
import { formatAccountScope } from "@src/lib/account-switch";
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
 * Shows the active account and environment, for Detail views where ListContainer isn't available. Not used by any
 * command today: list views show the account in ListContainer's navigation title and dropdown instead.
 */
export const ProfileStatusBanner = ({ message }: ProfileStatusBannerProps = {}) => {
  const { activeProfile, activeEnvironment } = useProfileContext();

  const envText = `${getEnvironmentLabel(activeEnvironment)} Mode`;

  const heading = activeProfile ? formatAccountScope(activeProfile.name, activeEnvironment) : "No Account Selected";

  return (
    <Detail
      navigationTitle={heading}
      markdown={message ? `# ${heading}\n\n${message}` : `# ${heading}`}
      metadata={
        activeProfile && (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Account" text={activeProfile.name} />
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
