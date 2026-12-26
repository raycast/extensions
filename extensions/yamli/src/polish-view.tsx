import { Action, ActionPanel, List } from '@raycast/api';
import { useEffect, useState } from 'react';
import { marked } from './lib/direction.ts';
import { useGive } from './lib/give.ts';
import { polish, type PolishRequest } from './lib/polish.ts';

interface Result {
  variants?: string[];
  error?: string;
}

export function PolishView(request: PolishRequest) {
  const [{ variants, error }, setResult] = useState<Result>({});
  const { paste, copy } = useGive();

  useEffect(() => {
    // Aborted when the view is left; then there is nothing to report.
    const leaving = new AbortController();
    const report = (result: Result): void => {
      if (!leaving.signal.aborted) setResult(result);
    };
    polish(request, leaving.signal).then(
      (variants) => report({ variants }),
      (error: Error) => report({ error: error.message }),
    );
    return () => leaving.abort();
  }, []);

  return (
    <List isLoading={!variants && !error} searchBarPlaceholder="Search versions…">
      {error ? (
        <List.EmptyView title="Could Not Polish" description={error} />
      ) : (
        variants?.map((variant) => (
          <List.Item
            key={variant}
            title={marked(variant)}
            actions={
              <ActionPanel>
                {/* Raycast gives ↵ to the first action and ⌘↵ to the second. */}
                <Action
                  title="Copy Sentence"
                  shortcut={{ modifiers: ['cmd'], key: 'c' }}
                  onAction={() => copy(() => variant)}
                />
                <Action title="Paste Sentence" onAction={() => paste(() => variant)} />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
