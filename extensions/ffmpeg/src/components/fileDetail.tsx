import { Color, List } from "@raycast/api";
import { filesize as fileSizeFormat } from "filesize";
import * as path from "path";
import { Fragment } from "react";
import { fileState$ } from "../managers/fileManager";
import { FileType } from "../type/file";
import { formatDb } from "../utils/ffmpeg";

export function FileDetail() {
  const loading = fileState$.detailLoading.use();
  const selectedFilePath = fileState$.selectedFilePath.use();
  const fileInfo = fileState$.fileInfo.use();
  const fileSize = fileState$.fileSize.use();
  const fileType = fileState$.fileType.use();
  const hasAudioStream = fileState$.hasAudioStream.use();
  const previewImage = fileState$.previewImage.use();
  const loudness = fileState$.loudness.use();

  const previewImagePath = previewImage[selectedFilePath];
  const markdownString = previewImagePath
    ? `<img src="${previewImagePath}" alt="alt text" height="200" width="auto" />`
    : undefined;

  if (loading) {
    return (
      <List.Item.Detail
        markdown={markdownString}
        metadata={
          <List.Item.Detail.Metadata>
            <List.Item.Detail.Metadata.Label title="Loading..." />
          </List.Item.Detail.Metadata>
        }
      />
    );
  }

  if (fileType === FileType.video || fileType === FileType.audio) {
    return (
      <List.Item.Detail
        markdown={markdownString}
        metadata={
          <List.Item.Detail.Metadata>
            <List.Item.Detail.Metadata.TagList title="Basic File Info">
              <List.Item.Detail.Metadata.TagList.Item
                text={fileType.charAt(0).toUpperCase() + fileType.slice(1)}
                color={Color.Green}
              />
              <List.Item.Detail.Metadata.TagList.Item text={fileSizeFormat(fileSize)} color={Color.Magenta} />
              {fileType === FileType.video && !hasAudioStream && (
                <List.Item.Detail.Metadata.TagList.Item text={"No Audio"} color={Color.Red} />
              )}
            </List.Item.Detail.Metadata.TagList>
            <List.Item.Detail.Metadata.Label title="File Name" text={path.basename(selectedFilePath)} />
            <List.Item.Detail.Metadata.Label title="File Path" text={selectedFilePath} />
            <List.Item.Detail.Metadata.Separator />

            {fileInfo.map((section, sectionIndex) => {
              let sectionTagColor = Color.Blue;
              switch (section.type) {
                case "video":
                  sectionTagColor = Color.Blue;
                  break;
                case "audio":
                  sectionTagColor = Color.Orange;
                  break;
                case "other":
                  sectionTagColor = Color.Red;
                  break;
                default:
                  break;
              }
              return (
                <Fragment key={sectionIndex}>
                  <List.Item.Detail.Metadata.TagList title={section.title}>
                    <List.Item.Detail.Metadata.TagList.Item text={section.type} color={sectionTagColor} />
                  </List.Item.Detail.Metadata.TagList>
                  {section.data.map((item, index) => {
                    return <List.Item.Detail.Metadata.Label title={item.title} text={item.value} key={index} />;
                  })}
                  <List.Item.Detail.Metadata.Separator />
                </Fragment>
              );
            })}

            {loudness && (
              <>
                <List.Item.Detail.Metadata.TagList title="Loudness">
                  <List.Item.Detail.Metadata.TagList.Item text="EBU R128" color={Color.Purple} />
                </List.Item.Detail.Metadata.TagList>
                <List.Item.Detail.Metadata.Label title="Integrated" text={formatDb(loudness.integrated, "LUFS")} />
                <List.Item.Detail.Metadata.Label title="Loudness Range" text={formatDb(loudness.lra, "LU")} />
                <List.Item.Detail.Metadata.Label title="True Peak" text={formatDb(loudness.truePeak, "dBTP")} />
                <List.Item.Detail.Metadata.Label title="Sample Peak" text={formatDb(loudness.samplePeak, "dBFS")} />
              </>
            )}
          </List.Item.Detail.Metadata>
        }
      />
    );
  }

  return (
    <List.Item.Detail
      markdown={markdownString}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Unsupport file type" />
        </List.Item.Detail.Metadata>
      }
    />
  );
}
