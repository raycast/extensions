import { List, Icon } from '@raycast/api';
import dayjs from 'dayjs';

import { getDeadlineColor, getLocalToday, getTodoIcon } from '../helpers';

import TodoListItemActions from './TodoListItemActions';
import { CommandListName, Todo, List as TList } from '../types';

const getDueDateAccessory = (dueDate: string): List.Item.Accessory => {
  const diff = dayjs(dueDate).diff(getLocalToday(), 'day');
  const color = getDeadlineColor(dueDate);

  let text;
  if (Math.abs(diff) >= 15) {
    text = dayjs(dueDate).format('MMM D');
  } else if (diff === 0) {
    text = 'Due today';
  } else if (diff > 0) {
    text = `${diff} day${diff === 1 ? '' : 's'} left`;
  } else {
    text = `${-diff} day${diff === -1 ? '' : 's'} ago`;
  }

  return {
    text: { value: text, color },
    icon: { source: Icon.Flag, tintColor: color },
    tooltip: `Due date: ${dayjs(dueDate).format('dddd, MMMM D, YYYY')}`,
  };
};

type TodoListItemProps = {
  todo: Todo;
  refreshTodos: () => Promise<void>;
  commandListName: CommandListName;
  loadTodos?: () => Promise<Todo[]>;
  displayActivationDates?: boolean;
  tags?: string[];
  lists?: TList[];
};

export default function TodoListItem({
  todo,
  refreshTodos,
  commandListName,
  loadTodos,
  displayActivationDates,
  tags,
  lists,
}: TodoListItemProps) {
  const keywords = [
    todo.name,
    ...todo.notes.split(' '),
    todo.tags,
    todo.project?.name ?? '',
    todo.project?.tags ?? '',
    todo.area?.name ?? '',
    todo.project?.area?.name ?? '',
  ];

  const accessories: List.Item.Accessory[] = [];

  if (todo.tags) {
    for (const tag of todo.tags.split(', ').filter(Boolean)) {
      accessories.push({ tag, tooltip: `Tags: ${todo.tags}` });
    }
  }

  if (todo.activationDate && displayActivationDates) {
    const date = new Date(todo.activationDate);
    accessories.push({
      icon: Icon.Calendar,
      date,
      tooltip: `Start date: ${dayjs(todo.activationDate).format('dddd, MMMM D, YYYY')}`,
    });
  }

  if (todo.dueDate) {
    accessories.push(getDueDateAccessory(todo.dueDate));
  }

  return (
    <List.Item
      key={todo.id}
      title={todo.name}
      subtitle={todo.notes}
      icon={getTodoIcon(todo)}
      keywords={keywords}
      accessories={accessories}
      actions={
        <TodoListItemActions
          todo={todo}
          refreshTodos={refreshTodos}
          commandListName={commandListName}
          loadTodos={loadTodos}
          lists={lists}
          tags={tags}
        />
      }
    />
  );
}
