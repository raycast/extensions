import { Action, Icon, Image, Keyboard } from '@raycast/api';

import { getGitProviderIcon } from '../utils/icons';
import { GitProvider } from '../utils/interfaces';
import { withUtm } from '../utils/utm';

export const OpenOnNetlify = ({
  url,
  title = 'Open on Netlify',
  icon = 'logo-netlify-monogram.svg',
  shortcut,
}: {
  url: string;
  title?: string;
  icon?: Image.ImageLike;
  shortcut?: Keyboard.Shortcut;
}) => (
  <Action.OpenInBrowser
    icon={icon}
    shortcut={shortcut}
    title={title}
    url={withUtm(url)}
  />
);

export const OpenRepo = ({ url }: { url: string }) => {
  const hostname = new URL(url).host;
  let provider, title;
  if (/github/.test(hostname)) {
    provider = 'github';
    title = 'Open on GitHub';
  } else if (/gitlab/.test(hostname)) {
    provider = 'gitlab';
    title = 'Open on GitLab';
  } else if (/bitbucket/.test(hostname)) {
    provider = 'bitbucket';
    title = 'Open on BitBucket';
  } else if (/azure/.test(hostname)) {
    provider = 'azure';
    title = 'Open on Azure DevOps';
  } else {
    title = 'Open Repository';
  }
  return (
    <Action.OpenInBrowser
      icon={
        provider ? getGitProviderIcon(provider as GitProvider) : Icon.CodeBlock
      }
      shortcut={Keyboard.Shortcut.Common.Refresh}
      title={title}
      url={url}
    />
  );
};

export const OpenGitProfile = ({
  provider,
  username,
}: {
  provider: GitProvider;
  username: string;
}) => {
  let title, url, shortcut: Keyboard.KeyEquivalent;
  if (provider === 'github') {
    title = 'Open GitHub Profile';
    url = `https://github.com/${username}`;
    shortcut = 'g';
  } else if (provider === 'gitlab') {
    title = 'Open GitLab Profile';
    url = `https://gitlab.com/${username}`;
    shortcut = 'l';
  } else if (provider === 'bitbucket') {
    title = 'Open BitBucket Profile';
    url = `https://bitbucket.org/${username}`;
    shortcut = 'b';
  } else {
    return null;
  }
  return (
    <Action.OpenInBrowser
      icon={getGitProviderIcon(provider)}
      title={title}
      shortcut={{ key: shortcut, modifiers: ['cmd', 'shift'] }}
      url={url}
    />
  );
};
