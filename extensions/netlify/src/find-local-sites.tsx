import {
  Action,
  ActionPanel,
  Application,
  environment,
  getDefaultApplication,
  getPreferenceValues,
  Icon,
  List,
  Keyboard,
} from '@raycast/api';
import { showFailureToast, useCachedPromise, usePromise } from '@raycast/utils';
import fs from 'fs';
import { homedir } from 'os';
import path from 'path';

import { OpenOnNetlify, OpenRepo } from './components/actions';
import { LoadErrorView } from './components/load-error';
import { findLocalSites, parseScanPaths } from './utils/local-sites';
import { formatDate } from './utils/format';
import { Directory } from './utils/interfaces';
import { snakeCaseToTitleCase } from './utils/helpers';

const SCAN_DEPTH = 4;

export default function Command() {
  const { scanPath } = getPreferenceValues<Preferences.FindLocalSites>();

  const {
    data: dirs,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(
    async (scanPath: string) => {
      const { found, missing } = parseScanPaths(scanPath, homedir());
      if (missing.length > 0) {
        showFailureToast(missing.map(tildifyPath).join(', '), {
          title:
            missing.length === 1
              ? 'Scan path not found'
              : 'Scan paths not found',
        });
      }
      return findLocalSites(found, SCAN_DEPTH);
    },
    [scanPath],
    { keepPreviousData: true, onError: () => {} },
  );

  const { data: textEditor } = usePromise(getDefaultTextEditor);
  const sections = [
    { title: 'Linked', dirs: dirs?.filter((dir) => dir.siteId) ?? [] },
    { title: 'Not linked', dirs: dirs?.filter((dir) => !dir.siteId) ?? [] },
  ].filter((section) => section.dirs.length > 0);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter local sites...">
      {error ? (
        <LoadErrorView error={error} what="Local Sites" onRetry={revalidate} />
      ) : (
        <List.EmptyView
          title="No Netlify Folders Found"
          description={`Searched ${scanPath}. Run \`netlify link\` in a repo to link it.`}
        />
      )}
      {sections.map((section) => (
        <List.Section
          key={section.title}
          title={section.title}
          subtitle={String(section.dirs.length)}
        >
          {section.dirs.map((dir) => (
            <LocalSiteItem
              key={dir.fullPath}
              dir={dir}
              textEditor={textEditor}
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

function LocalSiteItem({
  dir,
  textEditor,
}: {
  dir: Directory;
  textEditor?: Application | null;
}) {
  return (
    <List.Item
      title={dir.name}
      icon={Icon.Folder}
      subtitle={dir.subpath || tildifyPath(path.dirname(dir.fullPath))}
      keywords={[dir.fullPath]}
      accessories={[
        ...(dir.siteId
          ? []
          : [
              {
                icon: Icon.CircleDisabled,
                tooltip:
                  'Not linked: run `netlify link` here to connect it to a site',
              },
            ]),
        {
          date: new Date(dir.lastModified),
          tooltip: `Last modified ${formatDate(dir.lastModified)}`,
        },
      ]}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {textEditor && (
              <Action.Open
                application={textEditor.bundleId}
                icon={{ fileIcon: textEditor.path }}
                target={dir.fullPath}
                title={`Open in ${snakeCaseToTitleCase(textEditor.name)}`}
              />
            )}
            <Action.ShowInFinder
              path={dir.fullPath}
              shortcut={{ modifiers: ['cmd'], key: 'return' }}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            {dir.siteId && (
              <OpenOnNetlify
                url={`https://app.netlify.com/site-redirect/${dir.siteId}`}
                shortcut={Keyboard.Shortcut.Common.New}
              />
            )}
            {dir.remotes.map((remote) => (
              <OpenRepo key={remote.url} url={remote.url} />
            ))}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action.CopyToClipboard
              title="Copy Path"
              content={dir.fullPath}
              shortcut={Keyboard.Shortcut.Common.Pin}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

async function getDefaultTextEditor() {
  const exampleFile = path.join(environment.supportPath, 'blank.js');
  fs.mkdirSync(environment.supportPath, { recursive: true });
  if (!fs.existsSync(exampleFile)) {
    fs.writeFileSync(exampleFile, '// used to determine default text editor');
  }
  return getDefaultApplication(exampleFile).catch(() => null);
}

function tildifyPath(p: string): string {
  const home = homedir();
  return p === home || p.startsWith(home + path.sep)
    ? '~' + p.slice(home.length)
    : p;
}
