import { Color, Form, Icon, type Image, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { relic } from "../lib/client";
import type { Environment, Project } from "../lib/relic";

const COLORS: Record<string, Color> = {
  blue: Color.Blue,
  cyan: Color.Blue,
  green: Color.Green,
  magenta: Color.Magenta,
  orange: Color.Orange,
  purple: Color.Purple,
  red: Color.Red,
  yellow: Color.Yellow,
};

function environmentIcon({ color }: Environment): Image.ImageLike {
  const tintColor = color?.startsWith("#") ? color : COLORS[color ?? ""];
  return { source: Icon.CircleFilled, tintColor: tintColor ?? Color.SecondaryText };
}

/** Caches project, environment, and folder names on disk, so the picker is ready at once. */
export function useProjects() {
  return useCachedPromise(() => relic.projects(), [], { onError: () => {} });
}

export function EnvironmentListDropdown(props: {
  projects: Project[];
  onChange: (environmentId: string) => void;
}) {
  return (
    <List.Dropdown tooltip="Environment" storeValue onChange={props.onChange}>
      {props.projects.map((project) => (
        <List.Dropdown.Section key={project.id} title={project.name}>
          {project.environments.map((environment) => (
            <List.Dropdown.Item
              key={environment.id}
              value={environment.id}
              title={environment.name}
              icon={environmentIcon(environment)}
              keywords={[project.name]}
            />
          ))}
        </List.Dropdown.Section>
      ))}
    </List.Dropdown>
  );
}

export function EnvironmentFormDropdown(props: {
  projects: Project[];
  value: string;
  onChange: (environmentId: string) => void;
}) {
  return (
    <Form.Dropdown
      id="environment"
      title="Environment"
      value={props.value}
      onChange={props.onChange}
    >
      {props.projects.map((project) => (
        <Form.Dropdown.Section key={project.id} title={project.name}>
          {project.environments.map((environment) => (
            <Form.Dropdown.Item
              key={environment.id}
              value={environment.id}
              title={`${project.name} / ${environment.name}`}
              icon={environmentIcon(environment)}
            />
          ))}
        </Form.Dropdown.Section>
      ))}
    </Form.Dropdown>
  );
}
