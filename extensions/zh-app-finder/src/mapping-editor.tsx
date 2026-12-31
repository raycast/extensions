import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  environment,
  Form,
  Icon,
  List,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useState } from "react";
import type { App } from "./scan";
import { lookup, Mapping, matchesTarget, saveMappings } from "./mappings";

type Props = { entries: Mapping[]; onChange: (next: Mapping[]) => void };

function commit({ entries, onChange }: Props, next: Mapping[]) {
  try {
    saveMappings(environment.supportPath, entries, next);
    onChange(next);
    return true;
  } catch (error) {
    void showFailureToast(error, { title: "未能保存自定义映射" });
    return false;
  }
}

export function MappingEditor(
  props: Props & { app: App; original?: Mapping; query?: string },
) {
  const { entries, app, original, query } = props;
  const { pop } = useNavigation();
  const { handleSubmit, itemProps, setValidationError } = useForm<{
    keyword: string;
  }>({
    initialValues: { keyword: original?.keyword ?? query ?? "" },
    validation: { keyword: FormValidation.Required },
    onSubmit: submit,
  });
  async function submit(values: { keyword: string }) {
    const keyword = values.keyword.trim();
    if (!keyword) return setValidationError("keyword", "请输入关键词");
    const existing = lookup(entries, keyword);
    if (existing && existing !== original) {
      if (original || matchesTarget(existing, app))
        return setValidationError(
          "keyword",
          "该关键词已绑定到 " + existing.name,
        );
      if (
        !(await confirmAlert({
          title: "更改「" + keyword + "」的目标应用？",
          message:
            existing.name +
            " · " +
            existing.path +
            "\n改为 " +
            app.name +
            " · " +
            app.path,
          primaryAction: { title: "确认更改" },
        }))
      )
        return;
    }
    const { name, path, bundleId } = app;
    const next = entries.filter((m) => m !== original && m !== existing);
    if (commit(props, [...next, { keyword, name, path, bundleId }])) {
      pop();
      await showToast({ title: "已保存「" + keyword + "」→ " + name });
    }
  }
  return (
    <Form
      navigationTitle={original ? "修改关键词" : "添加自定义映射"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="保存映射" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title={app.name} text={app.path} />
      <Form.TextField
        {...itemProps.keyword}
        title="关键词"
        autoFocus
        placeholder="例如：写作"
      />
      <Form.Description text="输入完整关键词时，此应用置顶。英文不区分大小写。可为同一应用多次添加不同关键词。映射只在本机保存，须手动修改或删除。" />
    </Form>
  );
}

export function MappingList(props: Props & { apps: App[] }) {
  const [entries, setEntries] = useState(props.entries);
  const state = {
    entries,
    onChange(next: Mapping[]) {
      setEntries(next);
      props.onChange(next);
    },
  };
  return (
    <List
      navigationTitle="管理自定义映射"
      searchBarPlaceholder="搜索关键词或应用"
    >
      <List.EmptyView
        icon={Icon.Tag}
        title="暂无自定义映射"
        description="返回应用列表，选中应用后按 ⌘ ⇧ K 添加关键词。"
      />
      {entries.map((m) => {
        const found = props.apps.some((a) => matchesTarget(m, a));
        return (
          <List.Item
            key={m.keyword}
            title={m.keyword}
            subtitle={{ value: m.name, tooltip: m.path }}
            icon={found ? { fileIcon: m.path } : Icon.ExclamationMark}
            accessories={found ? [] : [{ text: "目标不可用" }]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="修改关键词"
                  icon={Icon.Pencil}
                  target={<MappingEditor {...state} app={m} original={m} />}
                />
                <Action
                  title="删除映射"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={async () => {
                    if (
                      await confirmAlert({
                        title: "删除「" + m.keyword + "」→ " + m.name + "？",
                        message: m.path,
                        primaryAction: {
                          title: "删除",
                          style: Alert.ActionStyle.Destructive,
                        },
                      })
                    )
                      commit(
                        state,
                        entries.filter((entry) => entry !== m),
                      );
                  }}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
