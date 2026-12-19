/** Build smb:// and UNIX paths for shares and folders. */

export function smbUrl(host: string, share: string, relativePath = ""): string {
  const parts = [share, ...relativePath.split("/").filter(Boolean)].map(encodeURIComponent);
  return `smb://${host}/${parts.join("/")}`;
}

export function unixPath(volumePath: string, relativePath = ""): string {
  const base = volumePath.replace(/\/$/, "");
  const rel = relativePath.split("/").filter(Boolean).join("/");
  return rel ? `${base}/${rel}` : base;
}
