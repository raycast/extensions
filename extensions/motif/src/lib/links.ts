export const INSTALL_GUIDE = "https://github.com/yosofbadr/motif#install";

/** Deep links that Motif.app opens. The app's bundle id is `com.yosofbadr.motif`. */

/** The id keeps its slash: `motif://component/react-bits/tilted-card`. */
export const componentLink = (id: string) => `motif://component/${id.split("/").map(encodeURIComponent).join("/")}`;

export const shortlistLink = (id: number) => `motif://shortlist/${id}`;

export function searchLink(query: string, library?: string): string {
  const parts = [`q=${encodeURIComponent(query)}`, ...(library ? [`library=${encodeURIComponent(library)}`] : [])];
  return `motif://search?${parts.join("&")}`;
}
