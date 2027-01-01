import fs from "fs";
import { runPowerShellScript } from "@raycast/utils";
import { environment } from "@raycast/api";

interface OfficeResult {
  [key: string]: Result;
}
interface Result {
  PPTPath?: string;
  WORDPath?: string;
  EXCELPath?: string;
  OfficeVersion: string;
  Files: RecentPowerpointFile[];
}

interface RecentPowerpointFile {
  ItemName: string;
  FilePath: string;
  TimestampUTC: string;
}

export interface PowerPointFile {
  filename: string;
  timestampUTC: Date;
}

export interface PowerPointFiles {
  files: PowerPointFile[];
  pptExecutable?: string;
}

export interface WordFile {
  filename: string;
  timestampUTC: Date;
}

export interface WordFiles {
  files: WordFile[];
  wordExecutable?: string;
}

export interface ExcelFile {
  filename: string;
  timestampUTC: Date;
}

export interface ExcelFiles {
  files: ExcelFile[];
  excelExecutable?: string;
}

export async function recentMSOfficeFiles(): Promise<Result> {
  try {
    const data = fs.readFileSync(environment.assetsPath + "/office.ps1", "utf8");
    const result = await runPowerShellScript(data);
    const j = JSON.parse(result) as OfficeResult;
    const combinedFiles: RecentPowerpointFile[] = [];
    let PPTPath: string | undefined;
    let WORDPath: string | undefined;
    let EXCELPath: string | undefined;
    let OfficeVersion = "";

    for (const item of Object.values(j)) {
      if (item.Files) {
        if (Array.isArray(item.Files)) {
          combinedFiles.push(...item.Files);
        } else {
          combinedFiles.push(item.Files as unknown as RecentPowerpointFile);
        }
      }
      if (item.PPTPath) PPTPath = item.PPTPath;
      if (item.WORDPath) WORDPath = item.WORDPath;
      if (item.EXCELPath) EXCELPath = item.EXCELPath;
      if (item.OfficeVersion) OfficeVersion = item.OfficeVersion;
    }

    return {
      Files: newestPerPath(combinedFiles),
      PPTPath,
      WORDPath,
      EXCELPath,
      OfficeVersion,
    };
  } catch {
    throw new Error("Could not read Office files");
  }
}

function powershellDateStringToDate(dateString: string): Date {
  if (!dateString) return new Date(0);
  const ms = parseInt(dateString.replace(/\D/g, ""), 10);
  const date = new Date(ms);
  return date;
}

// The same file can be in the signed-out list and in one or more account lists.
function newestPerPath(files: RecentPowerpointFile[]): RecentPowerpointFile[] {
  const newest = new Map<string, RecentPowerpointFile>();
  for (const file of files) {
    const key = file.FilePath.toLowerCase();
    const seen = newest.get(key);
    if (!seen || powershellDateStringToDate(file.TimestampUTC) > powershellDateStringToDate(seen.TimestampUTC)) {
      newest.set(key, file);
    }
  }
  return [...newest.values()];
}

export async function recentPowerPointFiles(): Promise<PowerPointFiles> {
  const data = await recentMSOfficeFiles();
  const result = data.Files.map<PowerPointFile>((file) => {
    return {
      filename: file.FilePath,
      timestampUTC: powershellDateStringToDate(file.TimestampUTC),
    };
  });
  const files = result
    .filter((f) => f.filename.toLowerCase().endsWith(".pptx") || f.filename.toLowerCase().endsWith(".potx"))
    .sort((a, b) => b.timestampUTC.getTime() - a.timestampUTC.getTime());
  return {
    files,
    pptExecutable: data.PPTPath,
  };
}

export async function recentWordFiles(): Promise<WordFiles> {
  const data = await recentMSOfficeFiles();
  const result = data.Files.map<PowerPointFile>((file) => {
    return {
      filename: file.FilePath,
      timestampUTC: powershellDateStringToDate(file.TimestampUTC),
    };
  });
  const files = result
    .filter((f) => f.filename.toLowerCase().endsWith(".doc") || f.filename.toLowerCase().endsWith(".docx"))
    .sort((a, b) => b.timestampUTC.getTime() - a.timestampUTC.getTime());
  return {
    files,
    wordExecutable: data.WORDPath,
  };
}

export async function recentExcelFiles(): Promise<ExcelFiles> {
  const data = await recentMSOfficeFiles();
  const result = data.Files.map<PowerPointFile>((file) => {
    return {
      filename: file.FilePath,
      timestampUTC: powershellDateStringToDate(file.TimestampUTC),
    };
  });
  const files = result
    .filter((f) => f.filename.toLowerCase().endsWith(".xls") || f.filename.toLowerCase().endsWith(".xlsx"))
    .sort((a, b) => b.timestampUTC.getTime() - a.timestampUTC.getTime());
  return {
    files,
    excelExecutable: data.EXCELPath,
  };
}
