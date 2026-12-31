import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from '@raycast/api';
import { useCachedPromise } from '@raycast/utils';
import dayjs from 'dayjs';
import { useEffect } from 'react';

import { getListTodos, ThingsError } from '../api';
import OpenInThings from '../components/OpenInThings';
import { getDeadlineColor, getTodoIcon } from '../helpers';
import { Todo } from '../types';

const REFRESH_INTERVAL_MS = 15 * 60_000;

function getWidgetIcon(todo: Todo): Widget.List.Item.Props['icon'] {
  const icon = getTodoIcon(todo);
  const notes = todo.notes.split('\n', 1)[0].trim();
  return notes ? { value: icon, tooltip: notes } : icon;
}

function getEmptyState(error?: Error): Widget.EmptyState.Props {
  if (error instanceof ThingsError) {
    if (error.type === 'APP_NOT_FOUND') {
      return { title: 'Things is unavailable', subtitle: 'Open Things, then try again.' };
    }
    if (error.type === 'PERMISSION_DENIED') {
      return { title: 'Things access needed', subtitle: 'Allow Things in macOS Automation.' };
    }
  }
  if (error) {
    return { title: 'Couldn’t load Today', subtitle: 'Open Today List for details or try again.' };
  }
  return { title: 'No to-dos for today' };
}

export default function ThingsToday() {
  const {
    data: todos,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(() => getListTodos('today', { background: true }), [], { onError: () => undefined });

  useEffect(() => {
    const timer = setInterval(revalidate, REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [revalidate]);

  const loadError = isLoading ? undefined : error;

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action
            title="Open Today List"
            icon={Icon.Sun}
            onAction={() => launchCommand({ name: 'show-today-list', type: LaunchType.UserInitiated })}
          />
          <Action
            title={loadError ? 'Try Again' : 'Refresh Today List'}
            icon={Icon.ArrowClockwise}
            onAction={revalidate}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState {...getEmptyState(loadError)} />
      {loadError
        ? null
        : todos?.slice(0, 12).map((todo) => (
            <Widget.List.Item
              key={todo.id}
              id={todo.id}
              title={todo.name}
              icon={getWidgetIcon(todo)}
              accessories={
                todo.dueDate
                  ? [
                      {
                        icon: { source: Icon.Flag, tintColor: getDeadlineColor(todo.dueDate) },
                        tooltip: `Due date: ${dayjs(todo.dueDate).format('dddd, MMMM D, YYYY')}`,
                      },
                    ]
                  : undefined
              }
              actions={
                <ActionPanel>
                  <OpenInThings id={todo.id} title="Open in Things" />
                </ActionPanel>
              }
            />
          ))}
    </Widget.List>
  );
}
