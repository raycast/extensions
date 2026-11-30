import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Writable } from "node:stream";
import { pathToFileURL } from "node:url";
import { environment } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { decodeJPEGFromStream, decodePNGFromStream, encodePNGToStream, make } from "pureimage";
import type { Context } from "pureimage";
import { useEffect, useRef, useState } from "react";
import { downloadAvatar, initialAvatar, isAvatarUrl } from "./avatars";

const avatarSize = 96;
const maxAvatarPixels = 4_000_000;
const avatarDataPattern = /^data:image\/(jpeg|png|gif|webp|avif|heic|heif|tiff);base64,/;

export function useProfileAvatar(name: string, source: string | undefined, presenceColor: string | undefined): string {
  const request = useRef<AbortController>(null);
  const { data: downloaded } = usePromise(
    async (url: string | undefined) => {
      if (isAvatarUrl(url)) return downloadAvatar(url, request.current?.signal);
    },
    [source],
    { abortable: request, execute: isAvatarUrl(source) },
  );
  const photo = isAvatarUrl(source) ? (downloaded ?? undefined) : source;
  const border = environment.appearance === "light" ? "#FFFFFF" : "#242424";
  const { data: picture } = usePromise(renderAvatar, [photo, presenceColor, border], { execute: !!photo });
  const image = picture ?? initialAvatar(name);
  const imageUrl = useAvatarFile(image);
  const url = isAvatarUrl(image) ? image : imageUrl;
  if (!url) return "";
  const sized = new URL(url);
  sized.searchParams.set("raycast-width", String(avatarSize));
  sized.searchParams.set("raycast-height", String(avatarSize));
  return `![Profile picture](<${sized.href}>)`;
}

function useAvatarFile(image: string) {
  const [file, setFile] = useState<{ image: string; url: string }>();
  useEffect(() => {
    if (isAvatarUrl(image)) return;
    let active = true;
    const written = writeAvatarFile(image);
    void written.then((result) => {
      if (active) setFile(result && { image, url: result.url });
    });
    return () => {
      active = false;
      void written.then((result) => {
        if (result) return removeAvatarDirectory(result.directory);
      });
    };
  }, [image]);
  return file?.image === image ? file.url : undefined;
}

async function writeAvatarFile(image: string) {
  const initialPrefix = "data:image/svg+xml,";
  const match = avatarDataPattern.exec(image);
  let directory: string | undefined;
  try {
    if (!match && !image.startsWith(initialPrefix)) return;
    const bytes = match
      ? Buffer.from(image.slice(match[0].length), "base64")
      : decodeURIComponent(image.slice(initialPrefix.length));
    directory = await mkdtemp(join(tmpdir(), "webex-profile-"));
    const file = join(directory, `avatar.${match?.[1] ?? "svg"}`);
    await writeFile(file, bytes, { mode: 0o600 });
    return { directory, url: pathToFileURL(file).href };
  } catch {
    if (directory) await removeAvatarDirectory(directory);
  }
}

async function removeAvatarDirectory(directory: string) {
  await rm(directory, { recursive: true, force: true }).catch(() => undefined);
}

async function renderAvatar(photo?: string, presenceColor?: string, border = "#242424") {
  if (!photo) return;
  const match = avatarDataPattern.exec(photo);
  if (match?.[1] !== "jpeg" && match?.[1] !== "png") return photo;

  try {
    const bytes = Buffer.from(photo.slice(match[0].length), "base64");
    const image = await decodeAvatar(bytes, match[1]);
    if (!image) return photo;

    const output = make(avatarSize, avatarSize);
    output.data.fill(0);
    const ctx = output.getContext("2d");
    const cropSize = Math.min(image.width, image.height);
    const offsetX = Math.floor((image.width - cropSize) / 2);
    const offsetY = Math.floor((image.height - cropSize) / 2);
    const center = avatarSize / 2;

    ctx.save();
    circle(ctx, center, center);
    ctx.clip();
    ctx.drawImage(image, offsetX, offsetY, cropSize, cropSize, 0, 0, avatarSize, avatarSize);
    ctx.restore();

    if (presenceColor) {
      const badgeCenter = avatarSize - 14;
      circle(ctx, badgeCenter, 12);
      ctx.fillStyle = border;
      ctx.fill();
      circle(ctx, badgeCenter, 9);
      ctx.fillStyle = presenceColor;
      ctx.fill();
    }

    const chunks: Buffer[] = [];
    const stream = new Writable({
      write(chunk: Buffer, _encoding, done) {
        chunks.push(chunk);
        done();
      },
    });
    await encodePNGToStream(output, stream);
    return `data:image/png;base64,${Buffer.concat(chunks).toString("base64")}`;
  } catch {
    return photo;
  }
}

function circle(ctx: Context, center: number, radius: number) {
  ctx.beginPath();
  ctx.arc(center, center, radius, 0, 2 * Math.PI);
  ctx.closePath();
}

function decodeAvatar(bytes: Buffer, format: string) {
  if (format === "jpeg") {
    return decodeJPEGFromStream(Readable.from([bytes]), { maxResolutionInMP: 4, maxMemoryUsageInMB: 64 });
  }
  if (bytes.length < 24 || bytes.readUInt32BE(16) * bytes.readUInt32BE(20) > maxAvatarPixels) return;
  return decodePNGFromStream(Readable.from([bytes]));
}
