import type { Asset } from "@nohead/sdk"
import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  getSelectedFinderItems,
  Icon,
  Keyboard,
  open,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api"
import { useForm } from "@raycast/utils"
import { openAsBlob, statSync } from "node:fs"
import { basename } from "node:path"
import { fileURLToPath } from "node:url"
import { useEffect, useRef, useState } from "react"
import { assetUrl } from "../lib/assets"
import { may, signInAllows } from "../lib/auth"
import { messageOf } from "../lib/data"
import { nohead, web, type Project } from "../lib/nohead"
import { assetsUrl } from "../lib/urls"
import { PROJECT_ICON } from "./projects"
import { Problem } from "./problem"

interface Values {
  files: string[]
  alt: string
}

/** Whether a path is a file, not a folder or an app or document package. */
function isFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/**
 * The files to start with: those selected in Finder, else a file on the
 * clipboard. Finder is macOS only, and refuses when it isn't in front.
 */
async function suggestedFiles(): Promise<string[]> {
  try {
    const items = await getSelectedFinderItems()
    const files = items.map((item) => item.path).filter(isFile)
    if (files.length > 0) return files
  } catch {
    // Not on macOS, or Finder isn't the frontmost app.
  }
  try {
    const { file } = await Clipboard.read()
    const path = file?.startsWith("file:") ? fileURLToPath(file) : file
    if (path && isFile(path)) return [path]
  } catch {
    // Nothing readable on the clipboard.
  }
  return []
}

interface UploadProps {
  project: Project
  /** Projects to choose from, when the form isn't already in one. */
  projects?: Project[]
  onProjectChange?: (id: string) => void
  onUploaded?: () => void
  /** The command's first screen, which Raycast titles. */
  root?: boolean
}

/**
 * The upload form, to the projects it may upload to, or, when there are
 * none, what allows it: shown either way, so people see that Raycast can
 * upload.
 */
export function UploadForm(props: UploadProps) {
  const projects = (props.projects ?? [props.project]).filter((p) =>
    may("assets:write", p)
  )
  const [first] = projects
  return first ? (
    <UploadFields {...props} projects={projects} first={first} />
  ) : signInAllows("assets:write") ? (
    <Problem
      icon={Icon.Lock}
      title="Upload permission required"
      description="Your project access is view-only. Your organization admin can change it."
    />
  ) : (
    <Problem
      icon={Icon.Lock}
      title="Upload permission required"
      description="When connecting Raycast, only read access was granted. You can sign out and sign in again to allow “Change records and assets”."
    />
  )
}

function UploadFields(
  props: UploadProps & { projects: Project[]; first: Project }
) {
  const { pop } = useNavigation()
  const { projects } = props
  const [projectId, setProjectId] = useState(
    projects.some((p) => p.id === props.project.id)
      ? props.project.id
      : props.first.id
  )
  const project = projects.find((p) => p.id === projectId) ?? props.first
  // Once at a time: a second ⌘↵ mid-upload would upload the files again.
  const [uploading, setUploading] = useState(false)
  const busy = useRef(false)
  const { handleSubmit, itemProps, reset, setValue, values } = useForm<Values>({
    initialValues: { files: [], alt: "" },
    validation: {
      files: (value) =>
        !value || value.length === 0
          ? "Choose a file"
          : value.every(isFile)
            ? undefined
            : "Choose files, not folders",
    },
    async onSubmit(values) {
      if (busy.current) return false
      busy.current = true
      setUploading(true)
      try {
        return await upload(values)
      } finally {
        busy.current = false
        setUploading(false)
      }
    },
  })

  async function upload({ files, alt }: Values): Promise<boolean> {
    const client = nohead(project.id)
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Uploading",
    })
    const uploaded: Asset[] = []
    try {
      for (const [index, path] of files.entries()) {
        toast.title =
          files.length > 1
            ? `Uploading ${index + 1} of ${files.length}`
            : "Uploading"
        toast.message = basename(path)
        uploaded.push(
          await client.assets.upload(await openAsBlob(path), {
            filename: basename(path),
            alt: files.length === 1 && alt.trim() ? alt.trim() : undefined,
          })
        )
      }
    } catch (error) {
      toast.style = Toast.Style.Failure
      toast.title =
        uploaded.length > 0
          ? `Uploaded ${uploaded.length} of ${files.length}`
          : "Couldn’t upload"
      toast.message = messageOf(error)
      if (uploaded.length > 0) {
        // What's left, so uploading again doesn't repeat what's done.
        setValue("files", files.slice(uploaded.length))
        props.onUploaded?.()
      }
      return false
    }
    const last = uploaded[uploaded.length - 1]
    const url = last ? assetUrl(last) : null
    toast.style = Toast.Style.Success
    toast.title =
      uploaded.length > 1 ? `Uploaded ${uploaded.length} files` : "Uploaded"
    toast.message = uploaded.length === 1 ? last?.filename : undefined
    if (url && uploaded.length === 1)
      toast.primaryAction = {
        title: "Copy URL",
        shortcut: Keyboard.Shortcut.Common.Copy,
        onAction: () => void Clipboard.copy(url),
      }
    toast.secondaryAction = {
      title: "Open in Nohead",
      onAction: () => void open(assetsUrl(web(), project.id)),
    }
    props.onUploaded?.()
    // As a command of its own, the form stays: emptied, ready for more.
    reset({ files: [], alt: "" })
    pop()
    return true
  }

  // Once the person picks files, a late suggestion leaves them alone.
  const picked = useRef(false)
  useEffect(() => {
    void suggestedFiles().then((files) => {
      if (files.length > 0 && !picked.current) setValue("files", files)
    })
  }, [])

  return (
    <Form
      isLoading={uploading}
      navigationTitle={props.root ? undefined : `Upload to ${project.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Upload"
            icon={Icon.Upload}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      {projects.length > 1 && (
        <Form.Dropdown
          id="project"
          title="Project"
          value={project.id}
          onChange={(id) => {
            setProjectId(id)
            props.onProjectChange?.(id)
          }}
        >
          {projects.map((p) => (
            <Form.Dropdown.Item
              key={p.id}
              value={p.id}
              title={p.name}
              icon={PROJECT_ICON}
            />
          ))}
        </Form.Dropdown>
      )}
      <Form.FilePicker
        {...itemProps.files}
        onChange={(files) => {
          picked.current = true
          itemProps.files.onChange?.(files)
        }}
        title="Files"
        allowMultipleSelection
        canChooseDirectories={false}
        info="Starts with the files selected in Finder on a Mac, or a file you copied."
      />
      {(values.files?.length ?? 0) <= 1 && (
        <Form.TextField
          {...itemProps.alt}
          title="Alt Text"
          placeholder="What the image shows"
          info="Optional. Used wherever the asset appears, unless a record gives its own."
        />
      )}
    </Form>
  )
}
