export type DirectoryBrowserProps = {
  path: string;
  /** Highlight a collection result, even if it is on a later page. */
  focusPath?: string;
  onParentChanged?: (destination: string) => void;
  /** Reloads the parent list one level up when the folder disappears. */
  onMissing: () => void;
};
