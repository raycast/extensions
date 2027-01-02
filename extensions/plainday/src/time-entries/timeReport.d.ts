// The TimeReport methods the timer uses (see timeReport.js for what each does)
export interface Toggle {
  action?: "start" | "stop";
  content?: string;
  summary?: string;
  error?: string;
  jump?: { line: number; ch: number };
  pick?: boolean;
  choose?: unknown[];
}

export default class TimeReport {
  /** A block ID that ends a line */
  static BLOCK_ID: RegExp;
  /** A mark among the links that end a line */
  static TRAIL_MARK: RegExp;
  lines(text: string): string[];
  scan(lines: string[]): { visible: string[] };
  classify(line: string): { kind: string; body: string; entry?: string[] };
  openLines(lines: string[]): number[];
  anchorLine(lines: string[], line: number): number;
  itemLabel(line: string): string;
  lineLinks(body: string): { marks: { target: string }[] };
  trailLink(text: string): RegExpMatchArray | null;
  minutes(time: string): number | null;
  taskChoices(lines: string[]): { line: number; label: string }[];
  toggleText(text: string, line: number, now: string, daysAgo?: number, canStart?: boolean): Toggle;
}
