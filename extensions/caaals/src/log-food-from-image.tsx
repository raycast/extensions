import {
  Action,
  ActionPanel,
  Clipboard,
  environment,
  Form,
  getSelectedFinderItems,
  Icon,
  LaunchProps,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { execFile } from "node:child_process";
import { mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { useEffect, useState } from "react";
import { MealReview } from "./components/MealReview";
import type { MealType } from "./types";
import { dateOf, errorMessage, formatDate, formatMealType, getDefaultMeal, mealIcon, MEALS, today } from "./utils";

const IMAGE_FILE = /\.(jpe?g|png|heic|heif|webp|tiff?|gif|bmp)$/i;

/** A photo selected in Finder, else one on the clipboard. Null when there is neither. */
async function findPhoto(): Promise<{ file: string; from: string } | null> {
  try {
    const selected = (await getSelectedFinderItems()).find((item) => IMAGE_FILE.test(item.path));
    if (selected) return { file: selected.path, from: "Selected in Finder" };
  } catch {
    // Finder is not in front: nothing is selected there.
  }
  try {
    const { file } = await Clipboard.read();
    if (file) {
      const copied = file.startsWith("file://") ? fileURLToPath(file) : file;
      if (IMAGE_FILE.test(copied)) return { file: copied, from: "From the clipboard" };
    }
  } catch {
    // Nothing readable on the clipboard.
  }
  return null;
}

/**
 * The photo as a JPEG no wider or taller than 1600 px, in base64. macOS's own
 * `sips` does it, so a HEIC from an iPhone or a large screenshot is sent in a
 * form and at a size the API takes.
 */
async function preparePhoto(file: string): Promise<string> {
  await mkdir(environment.supportPath, { recursive: true });
  const out = path.join(environment.supportPath, `photo-${Date.now()}.jpg`);
  try {
    await promisify(execFile)("/usr/bin/sips", [
      "-s",
      "format",
      "jpeg",
      "-s",
      "formatOptions",
      "80",
      "-Z",
      "1600",
      file,
      "--out",
      out,
    ]);
    return (await readFile(out)).toString("base64");
  } catch {
    throw new Error("That file couldn't be read as a photo.");
  } finally {
    await rm(out, { force: true });
  }
}

export default function LogFoodFromImage(props: LaunchProps<{ arguments: Arguments.LogFoodFromImage }>) {
  return <PhotoForm note={props.arguments?.note?.trim()} />;
}

/**
 * The photo is always shown before it is sent: what is on the clipboard may not
 * be the meal, and an analysis keeps the photo with the log.
 *
 * `photo`, `meal` and `day` are what the form opens on: coming back from the
 * review to add a note keeps the photo, the meal and the day that were chosen.
 */
function PhotoForm({ note, photo, meal, day }: { note?: string; photo?: string; meal?: MealType; day?: string }) {
  const { push } = useNavigation();
  const [files, setFiles] = useState<string[]>(photo ? [photo] : []);
  const [from, setFrom] = useState<string | null>(null);
  const [isLooking, setIsLooking] = useState(!photo);
  const [fileError, setFileError] = useState<string | undefined>();
  const [dayError, setDayError] = useState<string | undefined>();

  useEffect(() => {
    // A photo that was already chosen is kept. Finder and the clipboard are not asked again.
    if (photo) return;
    let cancelled = false;
    findPhoto()
      .then((found) => {
        if (cancelled || !found) return;
        setFiles([found.file]);
        setFrom(found.from);
      })
      .finally(() => {
        if (!cancelled) setIsLooking(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(values: { note: string; meal: MealType; day: Date | null }) {
    const file = files[0];
    if (!file) {
      setFileError("Choose a photo");
      return;
    }
    const day = values.day ? formatDate(values.day) : today();
    if (day > today()) {
      setDayError("Choose today or an earlier day");
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: "Getting your photo ready" });
    try {
      const base64 = await preparePhoto(file);
      await toast.hide();
      const caption = values.note.trim() || undefined;
      push(
        <MealReview
          source={{ kind: "image", base64, mimeType: "image/jpeg", caption }}
          meal={values.meal}
          date={day}
          form={(start) =>
            start.blank ? (
              <PhotoForm meal={start.meal} day={day} />
            ) : (
              <PhotoForm note={caption} photo={file} meal={start.meal} day={day} />
            )
          }
        />,
      );
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't use that photo";
      toast.message = errorMessage(err);
    }
  }

  return (
    <Form
      isLoading={isLooking}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Analyze" icon={Icon.Wand} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="photo"
        title="Photo"
        allowMultipleSelection={false}
        value={files}
        error={fileError}
        info="Copy a photo or select one in Finder before you run this command and it's filled in for you."
        onChange={(chosen) => {
          setFiles(chosen);
          setFrom(null);
          if (fileError) setFileError(undefined);
        }}
      />
      {from && <Form.Description text={from} />}
      <Form.TextField
        id="note"
        title="Note"
        placeholder="Chicken curry, no rice"
        defaultValue={note}
        info="Optional. What you say here is trusted over what the photo seems to show."
      />
      <Form.Dropdown id="meal" title="Meal" defaultValue={meal ?? getDefaultMeal()}>
        {MEALS.map((m) => (
          <Form.Dropdown.Item key={m} value={m} title={formatMealType(m)} icon={mealIcon(m)} />
        ))}
      </Form.Dropdown>
      <Form.DatePicker
        id="day"
        title="Day"
        type={Form.DatePicker.Type.Date}
        defaultValue={day ? dateOf(day) : new Date()}
        max={new Date()}
        error={dayError}
        onChange={() => {
          if (dayError) setDayError(undefined);
        }}
      />
    </Form>
  );
}
