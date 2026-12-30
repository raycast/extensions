import { List } from "@raycast/api";
import * as path from "path";
import { useCallback, useMemo } from "react";
import { fileManager, fileState$ } from "../managers/fileManager";
import { ActionMenu } from "./actionMenu";
import { FileDetail } from "./fileDetail";

export function RootFileList() {
  const filePaths = fileState$.filePaths.use();
  const loading = fileState$.loading.use();
  const detailLoading = fileState$.detailLoading.use();

  // Loading a row's info only marks the detail panel as loading; the list itself stays mounted.
  const onSelect = useCallback((filePath: string | null) => {
    if (filePath) {
      fileManager.selectFile(filePath);
    }
  }, []);

  const $detail = useMemo(() => <FileDetail />, []);

  return (
    <List
      navigationTitle="FFmpeg"
      isShowingDetail={true}
      isLoading={loading || detailLoading}
      onSelectionChange={onSelect}
      filtering={true}
    >
      <List.Section title="Files">
        {filePaths.map((filePath) => {
          const filename = path.basename(filePath);
          return (
            <List.Item
              id={filePath}
              title={filename}
              // subtitle={filePath}
              key={filePath}
              quickLook={{ name: filename, path: filePath }}
              detail={$detail}
              actions={<ActionMenu />}
            />
          );
        })}
      </List.Section>
    </List>
  );
}
