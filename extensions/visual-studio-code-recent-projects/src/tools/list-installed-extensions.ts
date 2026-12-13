import { getLocalExtensions } from "../lib/vscode";

type Input = {
  /** Optional part of the extension name or ID to match, ignoring case. */
  query?: string;
};

export default async function listInstalledExtensions({ query }: Input) {
  const search = query?.trim().toLowerCase();
  const extensions = (await getLocalExtensions()) ?? [];

  return extensions
    .filter(({ id, name }) => !search || id.toLowerCase().includes(search) || name.toLowerCase().includes(search))
    .map(({ id, name, version }) => ({ id, name, version }));
}
