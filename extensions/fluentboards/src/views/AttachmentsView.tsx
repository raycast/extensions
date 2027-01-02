import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import {
  addUrlAttachment,
  Attachment,
  deleteAttachment,
  listAttachments,
  uploadAttachmentFiles,
} from "../api/extras";
import { Task } from "../api/types";
import { cleanupTempFile, getClipboardImageFile } from "../utils/clipboard";
import { tr } from "../utils/i18n";

function UploadFilesForm({
  boardId,
  task,
  onSuccess,
}: {
  boardId: number;
  task: Pick<Task, "id" | "title">;
  onSuccess: () => void;
}) {
  const { pop } = useNavigation();
  const [files, setFiles] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    if (files.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Select at least one file", "请至少选择一个文件"),
      });
      return;
    }
    setSubmitting(true);
    try {
      await uploadAttachmentFiles(boardId, task.id, files);
      await showToast({
        style: Toast.Style.Success,
        title: tr(
          `Uploaded ${files.length} attachment(s)`,
          `已上传 ${files.length} 个附件`,
        ),
      });
      onSuccess();
      pop();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Failed to upload attachments", "上传附件失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Form
      isLoading={submitting}
      navigationTitle={`${tr("Upload Files", "上传文件")} · ${task.title}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={tr("Upload Files", "开始上传")}
            icon={Icon.Upload}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="files"
        title={tr("Select Files", "选择文件")}
        allowMultipleSelection
        value={files}
        onChange={setFiles}
      />
    </Form>
  );
}

function AddUrlAttachmentForm({
  task,
  onSuccess,
}: {
  task: Pick<Task, "id" | "title">;
  onSuccess: () => void;
}) {
  const { pop } = useNavigation();
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    if (!url.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Please enter a valid URL", "请输入有效的链接 URL"),
      });
      return;
    }
    setSubmitting(true);
    try {
      await addUrlAttachment(task.id, url.trim(), title.trim() || undefined);
      await showToast({
        style: Toast.Style.Success,
        title: tr("Link attachment added", "链接附件已添加"),
      });
      onSuccess();
      pop();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Failed to add link", "添加链接失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Form
      isLoading={submitting}
      navigationTitle={`${tr("Attach External URL", "添加外部链接")} · ${task.title}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={tr("Add Link", "添加链接")}
            icon={Icon.Link}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="url"
        title="URL"
        placeholder="https://..."
        value={url}
        onChange={setUrl}
      />
      <Form.TextField
        id="title"
        title={tr("Display Text (Optional)", "标题（选填）")}
        placeholder={tr(
          "Leave blank to auto-detect page title",
          "留空自动获取网页标题",
        )}
        value={title}
        onChange={setTitle}
      />
    </Form>
  );
}

export function AttachmentsView({
  boardId,
  task,
}: {
  boardId: number;
  task: Pick<Task, "id" | "title">;
}) {
  const {
    data: attachments = [],
    isLoading,
    revalidate,
  } = useCachedPromise(
    async (bId: number, tId: number) => listAttachments(bId, tId),
    [boardId, task.id],
  );

  async function handleUploadClipboardImage() {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: tr("Uploading clipboard image…", "正在读取剪贴板图片并上传…"),
    });
    let clipFile: Awaited<ReturnType<typeof getClipboardImageFile>> | null =
      null;
    try {
      clipFile = await getClipboardImageFile();
      await uploadAttachmentFiles(boardId, task.id, [clipFile.filePath]);
      toast.style = Toast.Style.Success;
      toast.title = tr("Clipboard image uploaded", "剪贴板截图已上传");
      revalidate();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = tr(
        "Failed to upload clipboard image",
        "上传剪贴板图片失败",
      );
      toast.message = error instanceof Error ? error.message : String(error);
    } finally {
      cleanupTempFile(clipFile);
    }
  }

  async function handleDelete(item: Attachment) {
    const ok = await confirmAlert({
      title: tr(
        `Delete attachment "${item.title}"?`,
        `删除附件「${item.title}」？`,
      ),
      primaryAction: {
        title: tr("Delete", "删除"),
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!ok) return;
    try {
      await deleteAttachment(task.id, item.id);
      await showToast({
        style: Toast.Style.Success,
        title: tr("Attachment deleted", "附件已删除"),
      });
      revalidate();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Failed to delete attachment", "删除附件失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const commonActions = (
    <>
      <Action
        title={tr("Upload Clipboard Image", "上传剪贴板截图")}
        icon={Icon.Image}
        shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
        onAction={handleUploadClipboardImage}
      />
      <Action.Push
        title={tr("Upload Local Files", "选择本地文件上传")}
        icon={Icon.Upload}
        shortcut={{ modifiers: ["cmd"], key: "u" }}
        target={
          <UploadFilesForm
            boardId={boardId}
            task={task}
            onSuccess={revalidate}
          />
        }
      />
      <Action.Push
        title={tr("Attach External URL", "添加外部链接")}
        icon={Icon.Link}
        shortcut={{ modifiers: ["cmd"], key: "l" }}
        target={<AddUrlAttachmentForm task={task} onSuccess={revalidate} />}
      />
      <Action
        title={tr("Refresh", "刷新")}
        icon={Icon.ArrowClockwise}
        shortcut={{ modifiers: ["cmd"], key: "r" }}
        onAction={revalidate}
      />
    </>
  );

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`${tr("Attachments (Pro)", "附件（Pro）")} · ${task.title}`}
      searchBarPlaceholder={tr("Search attachments…", "搜索附件…")}
    >
      {attachments.length === 0 && !isLoading ? (
        <List.EmptyView
          title={tr("No Attachments", "暂无附件")}
          description={tr(
            "Upload clipboard image (⇧⌘V), choose files (⌘U), or attach a URL (⌘L)",
            "可上传剪贴板截图（⇧⌘V）、选择本地文件（⌘U）或添加外部链接（⌘L）",
          )}
          actions={<ActionPanel>{commonActions}</ActionPanel>}
        />
      ) : (
        attachments.map((att) => {
          const openUrl = att.secure_url || att.full_url;
          const isLink = att.attachment_type === "url";
          return (
            <List.Item
              key={att.id}
              title={att.title || att.full_url}
              subtitle={att.attachment_type}
              icon={{
                source: isLink ? Icon.Link : Icon.Paperclip,
                tintColor: isLink ? Color.Blue : Color.Orange,
              }}
              accessories={[
                ...(att.file_size ? [{ tag: att.file_size }] : []),
                ...(att.created_at
                  ? [{ text: att.created_at.slice(0, 10) }]
                  : []),
              ]}
              actions={
                <ActionPanel>
                  {openUrl && (
                    <Action.OpenInBrowser
                      title={tr("Open in Browser", "在浏览器打开")}
                      url={openUrl}
                    />
                  )}
                  {commonActions}
                  {openUrl && (
                    <Action.CopyToClipboard
                      title={tr("Copy URL", "复制链接")}
                      content={openUrl}
                    />
                  )}
                  <Action
                    title={tr("Delete Attachment", "删除附件")}
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["ctrl"], key: "x" }}
                    onAction={() => handleDelete(att)}
                  />
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
