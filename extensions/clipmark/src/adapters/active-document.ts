import { runOSA } from "./automation";

// Preview may omit AXDocument. The window's document is safer than the first item in its documents list.
const locations = new Map([
  [
    "com.apple.Preview",
    `if (count of windows) is 0 then return ""
     set docLocation to missing value
     try
       set docLocation to path of document of front window
     end try
     if (docLocation is missing value or docLocation is "") and (count of documents) is 1 then
       set docLocation to path of front document
     end if`,
  ],
  [
    "com.apple.QuickTimePlayerX",
    `if (count of windows) is 0 then return ""
     try
       set movieFile to file of document of front window
     on error
       if (count of documents) is not 1 then return ""
       set movieFile to file of front document
     end try
     if movieFile is missing value then return ""
     set docLocation to POSIX path of movieFile`,
  ],
  ["com.microsoft.Word", "set docLocation to full name of active document"],
  ["com.microsoft.Excel", "set docLocation to full name of active workbook"],
  ["com.microsoft.Powerpoint", "set docLocation to full name of active presentation"],
]);

export const scriptedDocuments = new Set(locations.keys());

export async function activeDocument(bundleId: string): Promise<string | null> {
  const query = locations.get(bundleId);
  if (!query) return null;

  // Office may return a classic colon-delimited Mac path. Resolve it only if the file exists.
  const script = `
    if application id "${bundleId}" is not running then return ""
    try
      tell application id "${bundleId}"
        ${query}
      end tell
      if docLocation is missing value then return ""
      set docLocation to docLocation as text
      if docLocation starts with "/" or docLocation contains "://" then return docLocation
      if docLocation contains ":" then return POSIX path of (docLocation as alias)
    on error errText number errNumber
      if errNumber is -1743 then error errText number errNumber
    end try
    return ""`;
  return runOSA("AppleScript", script, bundleId);
}
