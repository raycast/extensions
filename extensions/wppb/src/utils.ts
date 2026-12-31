import { unzipSync, strFromU8 } from "fflate";
import { mkdir, mkdtemp, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import fetch from "node-fetch";
import { repoName, repoURL } from "./constants";
import { FormValues } from "./types";

// Utility functions to replicate PHP string functions
const lcfirst = (str: string): string => str.charAt(0).toLowerCase() + str.slice(1);

const str_replace = (search: string, replace: string, subject: string): string => subject.split(search).join(replace);

const ucwords = (str: string, delimiter: string): string =>
  str
    .split(delimiter)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(delimiter);

const replaceContent = (content: string, values: FormValues): string => {
  const { pluginSlug, authorURL, pluginURL, pluginName, pluginDescription, authorName, authorEmail } = values;
  const replacements: { [key: string]: string } = {
    "http://example.com/plugin-name-uri/": pluginURL,
    "WordPress Plugin Boilerplate": pluginName,
    "This is a short description of what the plugin does. It's displayed in the WordPress admin area.":
      pluginDescription,
    "Your Name or Your Company": authorName,
    "http://example.com": authorURL,
    "plugin-name": pluginSlug,
    "Your Name <email@example.com>": `${authorName} <${authorEmail}>`,
    Plugin_Name: str_replace("-", "_", ucwords(pluginSlug, "-")),
    PLUGIN_NAME_VERSION: `${str_replace("-", "_", pluginSlug.toUpperCase())}_VERSION`,
  };

  let updatedContent = content;
  for (const [search, replace] of Object.entries(replacements)) {
    updatedContent = updatedContent.replace(new RegExp(search, "g"), replace);
  }
  updatedContent = updatedContent.replace(/plugin_name/g, lcfirst(str_replace("-", "", ucwords(pluginSlug, "-"))));

  return updatedContent;
};

export async function createPlugin(values: FormValues) {
  const { pluginSlug, outputDirectory } = values;
  if (!outputDirectory[0] || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(pluginSlug)) {
    throw new Error("Invalid plugin destination.");
  }

  const response = await fetch(repoURL, { size: 10 * 1024 * 1024 });
  if (!response.ok) throw new Error("Failed to download plugin template.");

  const prefix = repoName + "/plugin-name/";
  let size = 0;
  const files = unzipSync(new Uint8Array(await response.arrayBuffer()), {
    filter({ name, originalSize }) {
      if (!name.startsWith(prefix) || name.endsWith("/")) return false;
      const parts = name.slice(prefix.length).split("/");
      if (parts.some((part) => !part || part.includes("\0") || /[\\:]|[. ]$/.test(part))) {
        throw new Error("Invalid plugin template path.");
      }
      size += originalSize;
      if (size > 20 * 1024 * 1024) throw new Error("Plugin template too large.");
      return true;
    },
  });
  if (!Object.keys(files).length) throw new Error("Plugin template not found.");

  // Create only regular files in a fresh directory, never links from the archive.
  const staging = await mkdtemp(path.join(outputDirectory[0], ".wppb-"));
  try {
    for (const [name, data] of Object.entries(files)) {
      const { dir, base } = path.posix.parse(name.slice(prefix.length));
      const dest = path.join(staging, dir, base.replace("plugin-name", pluginSlug));
      await mkdir(path.dirname(dest), { recursive: true });
      await writeFile(dest, replaceContent(strFromU8(data), values), { flag: "wx" });
    }
    await rename(staging, path.join(outputDirectory[0], pluginSlug));
  } catch (error) {
    await rm(staging, { force: true, recursive: true });
    throw error;
  }
}

export const directoryExists = async (values: FormValues): Promise<boolean> => {
  try {
    const stats = await stat(`${values.outputDirectory[0]}/${values.pluginSlug}`);
    return stats.isDirectory();
  } catch {
    return false;
  }
};

export const validateUrl = (value: string): string | undefined => {
  if (!value) {
    return "The item is required.";
  }
  try {
    new URL(value);
  } catch {
    return "Invalid URL format.";
  }
};

// Function to validate an email address
export const validateEmail = (email: string): string | undefined => {
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  if (!email) {
    return "The email is required.";
  }
  if (!emailRegex.test(email)) {
    return "Invalid email format.";
  }
};
