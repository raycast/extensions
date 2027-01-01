import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Detail,
  Form,
  Icon,
  Keyboard,
  showToast,
  Toast,
} from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { OdtInstallErrorDetail } from "./lib/error-detail";
import { codeBlock, evalOdt, OdtNotFoundError } from "./lib/odt";
import { openAppTool } from "./lib/open-app";

interface HostPort {
  host: string;
  port: string;
}

interface ParamItem {
  enabled: boolean;
  key: string;
  value: string;
}

interface DiagnosticItem {
  sev: string;
  code: string;
  msg: string;
}

interface ConnStrOutputs {
  uri: string;
  env: string;
  cli: string;
  redacted: string;
  jdbc?: string;
  prisma?: string;
  sqlalchemy?: string;
  libpq?: string;
  json?: string;
}

interface ConnStrResult {
  ok: boolean;
  error?: string;
  dialect?: string;
  scheme?: string;
  is_ado_net?: boolean;
  username?: string;
  password?: string;
  hosts?: HostPort[];
  database?: string;
  params?: ParamItem[];
  diagnostics?: DiagnosticItem[];
  outputs?: ConnStrOutputs;
  outputs_redacted?: ConnStrOutputs;
}

type ExportFormat =
  | "uri"
  | "redacted"
  | "env"
  | "cli"
  | "prisma"
  | "jdbc"
  | "sqlalchemy"
  | "libpq"
  | "json";

const BASE_PROTOCOL_OPTIONS = [
  { value: "postgresql", title: "postgresql:// (PostgreSQL)" },
  { value: "postgres", title: "postgres:// (PostgreSQL)" },
  { value: "mongodb+srv", title: "mongodb+srv:// (MongoDB SRV)" },
  { value: "mongodb", title: "mongodb:// (MongoDB)" },
  { value: "rediss", title: "rediss:// (Redis TLS)" },
  { value: "redis", title: "redis:// (Redis)" },
  { value: "mysql", title: "mysql:// (MySQL)" },
  { value: "mariadb", title: "mariadb:// (MariaDB)" },
  { value: "sqlserver", title: "sqlserver:// (SQL Server)" },
  { value: "mssql", title: "mssql:// (SQL Server)" },
  { value: "adonet", title: "ADO.NET (SQL Server ; KV)" },
];

const DEFAULT_PORT: Record<string, string> = {
  postgresql: "5432",
  postgres: "5432",
  "mongodb+srv": "",
  mongodb: "27017",
  rediss: "6379",
  redis: "6379",
  mysql: "3306",
  mariadb: "3306",
  sqlserver: "1433",
  mssql: "1433",
  adonet: "1433",
};

function fallbackSchemeForDialect(dialect?: string): string {
  switch ((dialect ?? "").toLowerCase()) {
    case "mongo":
      return "mongodb";
    case "redis":
      return "redis";
    case "mysql":
      return "mysql";
    case "mssql":
      return "adonet";
    default:
      return "postgresql";
  }
}

function parseParamsText(text: string, isAdoNet: boolean): ParamItem[] {
  const trimmed = text.trim().replace(/^\?/, "");
  if (!trimmed) return [];
  const sep = isAdoNet ? ";" : "&";
  const items: ParamItem[] = [];
  for (const part of trimmed.split(sep)) {
    const p = part.trim();
    if (!p) continue;
    const eq = p.indexOf("=");
    if (eq === -1) {
      items.push({ enabled: true, key: p, value: "" });
    } else {
      const k = p.slice(0, eq).trim();
      const v = p.slice(eq + 1);
      if (k) items.push({ enabled: true, key: k, value: v });
    }
  }
  return items;
}

function formatParamsText(params: ParamItem[], isAdoNet: boolean): string {
  const active = params.filter((p) => p.enabled && p.key.trim());
  if (active.length === 0) return "";
  const sep = isAdoNet ? ";" : "&";
  return active
    .map((p) => (p.value ? `${p.key.trim()}=${p.value}` : p.key.trim()))
    .join(sep);
}

function quoteAdoNetVal(v: string): string {
  if (v.includes(";") || v.includes('"') || v.includes("'")) {
    return `"${v.replace(/"/g, '""')}"`;
  }
  return v;
}

function formatHostForUri(h: string): string {
  // Only wrap IPv6 literals (contains ':' and not comma-separated host:port lists)
  if (h.includes(":") && !h.startsWith("[") && !h.includes(",")) {
    return `[${h}]`;
  }
  return h;
}

function buildRawStringFromFields(fields: {
  scheme: string;
  host: string;
  port: string;
  extraHosts: HostPort[];
  database: string;
  username: string;
  password: string;
  paramsText: string;
}): string {
  const isAdo = fields.scheme === "adonet";
  const h = fields.host.trim();
  const p = fields.port.trim();
  const db = fields.database.trim();
  const u = fields.username;
  const pw = fields.password;
  const activeParams = parseParamsText(fields.paramsText, isAdo);
  const allHosts: HostPort[] = [
    ...(h || p ? [{ host: h, port: p }] : []),
    ...fields.extraHosts.filter((eh) => eh.host.trim() || eh.port.trim()),
  ];

  if (allHosts.length === 0 && !db && !u && !pw && activeParams.length === 0) {
    return "";
  }

  if (isAdo) {
    const parts: string[] = [];
    if (h) parts.push(p ? `Server=${h},${p}` : `Server=${h}`);
    else if (p) parts.push(`Server=,${p}`);
    if (db) parts.push(`Database=${quoteAdoNetVal(db)}`);
    if (u) parts.push(`User Id=${quoteAdoNetVal(u)}`);
    if (pw) parts.push(`Password=${quoteAdoNetVal(pw)}`);
    for (const item of activeParams) {
      parts.push(`${item.key}=${quoteAdoNetVal(item.value)}`);
    }
    return `${parts.join(";")};`;
  }

  let out = `${fields.scheme}://`;
  if (u || pw) {
    out += u;
    if (pw) out += `:${pw}`;
    out += "@";
  }
  if (allHosts.length > 0) {
    out += allHosts
      .map((item) => {
        const fh = formatHostForUri(item.host.trim());
        const fp = item.port.trim();
        return fp && fields.scheme !== "mongodb+srv" ? `${fh}:${fp}` : fh;
      })
      .join(",");
  }
  if (db) {
    out += `/${db}`;
  }
  if (activeParams.length > 0) {
    out += `?${activeParams.map((item) => (item.value ? `${item.key}=${item.value}` : item.key)).join("&")}`;
  }
  return out;
}

function getOutputByFormat(
  outputs: ConnStrOutputs | undefined,
  fmt: ExportFormat,
): string {
  if (!outputs) return "";
  switch (fmt) {
    case "uri":
      return outputs.uri;
    case "redacted":
      return outputs.redacted;
    case "env":
      return outputs.env;
    case "cli":
      return outputs.cli;
    case "prisma":
      return outputs.prisma ?? "";
    case "jdbc":
      return outputs.jdbc ?? "";
    case "sqlalchemy":
      return outputs.sqlalchemy ?? "";
    case "libpq":
      return outputs.libpq ?? "";
    case "json":
      return outputs.json ?? "";
  }
}

function isAbortErr(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const err = e as { name?: string; code?: string };
  return err.name === "AbortError" || err.code === "ABORT_ERR";
}

interface BreakdownDetailProps {
  parsed: ConnStrResult | null;
  fixed: ConnStrResult;
  rawInput: string;
  selectedFormat: ExportFormat;
}

function ConnStrBreakdownDetail({
  parsed,
  fixed,
  rawInput,
  selectedFormat,
}: BreakdownDetailProps) {
  const outputs = fixed.outputs;
  const redactedOutputs = fixed.outputs_redacted;
  const remainingDiags = fixed.diagnostics ?? [];
  const remainingErrors = remainingDiags.filter((d) => d.sev === "err");
  const remainingWarnings = remainingDiags.filter((d) => d.sev !== "err");
  const remainingCodes = new Set(
    remainingDiags.map((d) => `${d.code}:${d.msg}`),
  );
  const autoFixedDiags = (parsed?.diagnostics ?? []).filter(
    (d) => !remainingCodes.has(`${d.code}:${d.msg}`),
  );
  const uriChanged = Boolean(
    outputs?.uri && rawInput && outputs.uri !== rawInput,
  );
  const dialectTitle = (fixed.dialect ?? "database").toUpperCase();

  const selectedValue =
    getOutputByFormat(outputs, selectedFormat) || (outputs?.uri ?? "");
  const hasPassword = Boolean(fixed.password);
  const selectedRedacted =
    selectedFormat === "redacted"
      ? (outputs?.redacted ??
        (hasPassword
          ? "[Redacted preview unavailable. Use Copy to copy concealed output.]"
          : selectedValue))
      : getOutputByFormat(redactedOutputs, selectedFormat) ||
        (outputs?.redacted ?? "") ||
        (hasPassword
          ? "[Redacted preview unavailable. Use Copy to copy concealed output.]"
          : selectedValue);

  const sections: string[] = [
    `## ${dialectTitle} Connection String Breakdown`,
    "",
    `### Selected Format (${selectedFormat.toUpperCase()} · Redacted Preview)`,
    codeBlock(selectedRedacted, selectedFormat === "json" ? "json" : "text"),
  ];

  if (autoFixedDiags.length > 0) {
    sections.push(
      "",
      `### Auto-Fixed (${autoFixedDiags.length})`,
      ...autoFixedDiags.map((d) => `- ${d.msg}`),
    );
  }
  if (remainingErrors.length > 0) {
    sections.push(
      "",
      `### Errors (${remainingErrors.length})`,
      ...remainingErrors.map((d) => `- **Error:** ${d.msg}`),
    );
  }
  if (remainingWarnings.length > 0) {
    sections.push(
      "",
      `### Warnings (${remainingWarnings.length})`,
      ...remainingWarnings.map((d) => `- **Warning:** ${d.msg}`),
    );
  }
  if (autoFixedDiags.length === 0 && remainingDiags.length === 0) {
    sections.push(
      "",
      uriChanged
        ? "Normalized canonical connection string."
        : "Valid, no issues found.",
    );
  }

  const hostsDisplay = (fixed.hosts ?? [])
    .map((h) => (h.port ? `${h.host}:${h.port}` : h.host))
    .filter(Boolean)
    .join(", ");
  const activeParams = (fixed.params ?? []).filter((p) => p.enabled);
  const statusTag =
    remainingErrors.length > 0
      ? {
          text: `${remainingErrors.length} Error${remainingErrors.length === 1 ? "" : "s"}`,
          color: Color.Red,
        }
      : remainingWarnings.length > 0
        ? {
            text: `${remainingWarnings.length} Warning${remainingWarnings.length === 1 ? "" : "s"}`,
            color: Color.Orange,
          }
        : autoFixedDiags.length > 0
          ? { text: `Auto-Fixed ${autoFixedDiags.length}`, color: Color.Blue }
          : { text: "Valid", color: Color.Green };

  return (
    <Detail
      navigationTitle={`Connection String · ${dialectTitle}`}
      markdown={sections.join("\n")}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item
              text={statusTag.text}
              color={statusTag.color}
            />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title="Dialect" text={dialectTitle} />
          <Detail.Metadata.Label title="Scheme" text={fixed.scheme || "-"} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label
            title="Host"
            text={hostsDisplay || "(local / socket)"}
          />
          <Detail.Metadata.Label
            title="Database"
            text={fixed.database || "-"}
          />
          <Detail.Metadata.Label
            title="Username"
            text={fixed.username || "-"}
          />
          <Detail.Metadata.TagList title="Password">
            <Detail.Metadata.TagList.Item
              text={fixed.password ? "Redacted" : "None"}
              color={fixed.password ? Color.SecondaryText : Color.Green}
            />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label
            title="Parameters"
            text={
              activeParams.length > 0
                ? `${activeParams.length} (${activeParams.map((p) => p.key).join(", ")})`
                : "None"
            }
          />
        </Detail.Metadata>
      }
      actions={
        outputs ? (
          <ActionPanel>
            <ActionPanel.Section title="Copy & Export">
              <Action.CopyToClipboard
                title={
                  selectedFormat === "redacted"
                    ? "Copy Redacted URI"
                    : `Copy ${selectedFormat.toUpperCase()} Output (Concealed)`
                }
                icon={Icon.Clipboard}
                content={selectedValue}
                concealed={selectedFormat !== "redacted"}
              />
              {rawInput ? (
                <Action.CopyToClipboard
                  title="Copy Raw Input (Concealed)"
                  icon={Icon.Text}
                  content={rawInput}
                  concealed
                />
              ) : null}
              {selectedFormat !== "uri" ? (
                <Action.CopyToClipboard
                  title="Copy Fixed URI (Concealed)"
                  icon={Icon.Link}
                  content={outputs.uri}
                  concealed
                />
              ) : null}
              {selectedFormat !== "redacted" ? (
                <Action.CopyToClipboard
                  title="Copy Redacted URI"
                  icon={Icon.EyeDisabled}
                  content={outputs.redacted}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
              ) : null}
              <Action.CopyToClipboard
                title="Copy Env Entry (Concealed)"
                icon={Icon.Document}
                content={outputs.env}
                concealed
              />
              <Action.CopyToClipboard
                title="Copy CLI Command (Concealed)"
                icon={Icon.Terminal}
                content={outputs.cli}
                concealed
              />
              {outputs.prisma ? (
                <Action.CopyToClipboard
                  title="Copy Prisma Datasource (Concealed)"
                  icon={Icon.Code}
                  content={outputs.prisma}
                  concealed
                />
              ) : null}
              {outputs.jdbc ? (
                <Action.CopyToClipboard
                  title="Copy JDBC URL (Concealed)"
                  icon={Icon.CodeBlock}
                  content={outputs.jdbc}
                  concealed
                />
              ) : null}
              {outputs.sqlalchemy ? (
                <Action.CopyToClipboard
                  title="Copy SQLAlchemy URL (Concealed)"
                  icon={Icon.CodeBlock}
                  content={outputs.sqlalchemy}
                  concealed
                />
              ) : null}
              {outputs.libpq ? (
                <Action.CopyToClipboard
                  title="Copy Libpq String (Concealed)"
                  icon={Icon.CodeBlock}
                  content={outputs.libpq}
                  concealed
                />
              ) : null}
              {outputs.json ? (
                <Action.CopyToClipboard
                  title="Copy JSON (Concealed)"
                  icon={Icon.CodeBlock}
                  content={outputs.json}
                  concealed
                />
              ) : null}
            </ActionPanel.Section>
          </ActionPanel>
        ) : undefined
      }
    />
  );
}

interface FieldsSnapshot {
  rawInput: string;
  scheme: string;
  host: string;
  port: string;
  extraHosts: HostPort[];
  database: string;
  username: string;
  password: string;
  paramsText: string;
}

export default function FixConnectionStringCommand() {
  const [rawInput, setRawInput] = useState("");
  const [scheme, setScheme] = useState("postgresql");
  const [host, setHost] = useState("");
  const [port, setPort] = useState("");
  const [extraHosts, setExtraHosts] = useState<HostPort[]>([]);
  const [database, setDatabase] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [maskPassword, setMaskPassword] = useState(true);
  const [paramsText, setParamsText] = useState("");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("uri");

  const [parsedResult, setParsedResult] = useState<ConnStrResult | null>(null);
  const [fixedResult, setFixedResult] = useState<ConnStrResult | null>(null);
  const [inputError, setInputError] = useState<string | undefined>(undefined);
  const [installError, setInstallError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const fieldsRef = useRef<FieldsSnapshot>({
    rawInput: "",
    scheme: "postgresql",
    host: "",
    port: "",
    extraHosts: [],
    database: "",
    username: "",
    password: "",
    paramsText: "",
  });
  const lastEditSourceRef = useRef<"raw" | "fields">("raw");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const reqIdRef = useRef(0);

  const cancelPending = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    reqIdRef.current += 1;
  }, []);

  useEffect(() => cancelPending, [cancelPending]);

  const clearAllFields = useCallback(() => {
    fieldsRef.current = {
      ...fieldsRef.current,
      host: "",
      port: "",
      extraHosts: [],
      database: "",
      username: "",
      password: "",
      paramsText: "",
    };
    setHost("");
    setPort("");
    setExtraHosts([]);
    setDatabase("");
    setUsername("");
    setPassword("");
    setParamsText("");
    setParsedResult(null);
    setFixedResult(null);
    setInputError(undefined);
    setIsLoading(false);
  }, []);

  const scheduleFromRaw = useCallback(
    (nextRaw: string, delayMs = 80) => {
      cancelPending();
      lastEditSourceRef.current = "raw";
      fieldsRef.current.rawInput = nextRaw;
      const trimmed = nextRaw.trim();
      if (!trimmed) {
        clearAllFields();
        return;
      }

      const myReqId = reqIdRef.current;
      const exec = async () => {
        const controller = new AbortController();
        abortRef.current = controller;
        setIsLoading(true);
        try {
          const [parsed, fixed] = await Promise.all([
            evalOdt<ConnStrResult>(
              { tool: "connstr", action: "parse", input: nextRaw },
              controller.signal,
            ),
            evalOdt<ConnStrResult>(
              { tool: "connstr", action: "fix", input: nextRaw },
              controller.signal,
            ),
          ]);
          if (reqIdRef.current !== myReqId) return;
          setInstallError(null);

          if (!fixed.ok) {
            setParsedResult(null);
            setFixedResult(null);
            setInputError(
              fixed.error ||
                "Not a recognized database connection string (expected postgres://, mongodb://, redis://, mysql://, sqlserver://, libpq, or ADO.NET).",
            );
            return;
          }

          setInputError(undefined);
          setParsedResult(parsed);
          setFixedResult(fixed);

          const fixedHosts = fixed.hosts ?? [];
          const firstHost = fixedHosts[0];
          const restHosts = fixedHosts.slice(1);
          const nextScheme =
            fixed.scheme || fallbackSchemeForDialect(fixed.dialect);
          const nextHost = firstHost?.host ?? "";
          const nextPort =
            nextScheme === "mongodb+srv" ? "" : (firstHost?.port ?? "");
          const nextDb = fixed.database ?? "";
          const nextUser = fixed.username ?? "";
          const nextPw = fixed.password ?? "";
          const nextParams = formatParamsText(
            fixed.params ?? [],
            nextScheme === "adonet",
          );

          fieldsRef.current = {
            ...fieldsRef.current,
            scheme: nextScheme,
            host: nextHost,
            port: nextPort,
            extraHosts: restHosts,
            database: nextDb,
            username: nextUser,
            password: nextPw,
            paramsText: nextParams,
          };
          setScheme(nextScheme);
          setHost(nextHost);
          setPort(nextPort);
          setExtraHosts(restHosts);
          setDatabase(nextDb);
          setUsername(nextUser);
          setPassword(nextPw);
          setParamsText(nextParams);
        } catch (e) {
          if (isAbortErr(e) || reqIdRef.current !== myReqId) return;
          if (e instanceof OdtNotFoundError) {
            setInstallError(e.message);
          } else {
            setInputError(e instanceof Error ? e.message : String(e));
          }
          setParsedResult(null);
          setFixedResult(null);
        } finally {
          if (reqIdRef.current === myReqId) {
            setIsLoading(false);
          }
        }
      };

      if (delayMs === 0) {
        void exec();
      } else {
        timerRef.current = setTimeout(() => void exec(), delayMs);
      }
    },
    [cancelPending, clearAllFields],
  );

  const scheduleFromFields = useCallback(
    (next: Omit<FieldsSnapshot, "rawInput">, delayMs = 80) => {
      cancelPending();
      lastEditSourceRef.current = "fields";
      const rawEdition = buildRawStringFromFields(next);
      fieldsRef.current = { ...next, rawInput: rawEdition };
      setRawInput(rawEdition);

      if (!rawEdition) {
        setParsedResult(null);
        setFixedResult(null);
        setInputError(undefined);
        setIsLoading(false);
        return;
      }

      const myReqId = reqIdRef.current;
      const isAdo = next.scheme === "adonet";
      const parsedParams = parseParamsText(next.paramsText, isAdo);
      const hostsPayload: HostPort[] = [
        ...(next.host.trim() || next.port.trim()
          ? [
              {
                host: next.host.trim(),
                port: next.scheme === "mongodb+srv" ? "" : next.port.trim(),
              },
            ]
          : []),
        ...next.extraHosts.filter((eh) => eh.host.trim() || eh.port.trim()),
      ];

      const exec = async () => {
        const controller = new AbortController();
        abortRef.current = controller;
        setIsLoading(true);
        try {
          const built = await evalOdt<ConnStrResult>(
            {
              tool: "connstr",
              action: "build",
              scheme: next.scheme,
              username: next.username,
              password: next.password,
              hosts: hostsPayload,
              database: next.database.trim(),
              params: parsedParams,
            },
            controller.signal,
          );
          if (reqIdRef.current !== myReqId) return;
          setInstallError(null);

          if (!built.ok) {
            setParsedResult(null);
            setFixedResult(null);
            setInputError(
              built.error || "Could not build connection string from fields.",
            );
            return;
          }

          // Run fix on the canonical built string so auto-fix rules (sslmode, Encrypt, Redis default) stay consistent
          const fixed = built.outputs?.uri
            ? await evalOdt<ConnStrResult>(
                { tool: "connstr", action: "fix", input: built.outputs.uri },
                controller.signal,
              )
            : built;
          if (reqIdRef.current !== myReqId) return;

          setInputError(undefined);
          setParsedResult(built);
          setFixedResult(fixed.ok ? fixed : built);
        } catch (e) {
          if (isAbortErr(e) || reqIdRef.current !== myReqId) return;
          if (e instanceof OdtNotFoundError) {
            setInstallError(e.message);
          } else {
            setInputError(e instanceof Error ? e.message : String(e));
          }
          setParsedResult(null);
          setFixedResult(null);
        } finally {
          if (reqIdRef.current === myReqId) {
            setIsLoading(false);
          }
        }
      };

      if (delayMs === 0) {
        void exec();
      } else {
        timerRef.current = setTimeout(() => void exec(), delayMs);
      }
    },
    [cancelPending],
  );

  const updateField = <
    K extends
      | "scheme"
      | "host"
      | "port"
      | "database"
      | "username"
      | "password"
      | "paramsText",
  >(
    key: K,
    value: string,
  ) => {
    const cur = fieldsRef.current;
    if (cur[key] === value) return;

    const next: Omit<FieldsSnapshot, "rawInput"> = {
      scheme: cur.scheme,
      host: cur.host,
      port: cur.port,
      extraHosts: cur.extraHosts,
      database: cur.database,
      username: cur.username,
      password: cur.password,
      paramsText: cur.paramsText,
      [key]: value,
    };

    if (key === "scheme") {
      const prevScheme = cur.scheme;
      const nextScheme = value;
      // Clear or adapt default port when switching protocols
      if (nextScheme === "mongodb+srv") {
        next.port = "";
        setPort("");
      } else if (cur.port && cur.port === DEFAULT_PORT[prevScheme]) {
        const mappedPort = DEFAULT_PORT[nextScheme] ?? "";
        next.port = mappedPort;
        setPort(mappedPort);
      }
      // Convert params delimiter (& <-> ;) when crossing URI <-> ADO.NET
      const wasAdo = prevScheme === "adonet";
      const isAdo = nextScheme === "adonet";
      if (wasAdo !== isAdo && cur.paramsText.trim()) {
        const converted = formatParamsText(
          parseParamsText(cur.paramsText, wasAdo),
          isAdo,
        );
        next.paramsText = converted;
        setParamsText(converted);
      }
      setScheme(nextScheme);
    } else if (key === "host") setHost(value);
    else if (key === "port") setPort(value);
    else if (key === "database") setDatabase(value);
    else if (key === "username") setUsername(value);
    else if (key === "password") setPassword(value);
    else if (key === "paramsText") setParamsText(value);

    scheduleFromFields(next, 80);
  };

  const handleClear = () => {
    cancelPending();
    fieldsRef.current.rawInput = "";
    setRawInput("");
    clearAllFields();
  };

  const handlePasteClipboard = async () => {
    const clip = (await Clipboard.readText()) ?? "";
    if (!clip.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Clipboard is empty",
      });
      return;
    }
    const singleLine = clip.replace(/[\r\n]+$/, "");
    setRawInput(singleLine);
    scheduleFromRaw(singleLine, 0);
  };

  const handleRetry = () => {
    setInstallError(null);
    if (lastEditSourceRef.current === "fields") {
      const { rawInput: _ignored, ...rest } = fieldsRef.current;
      void _ignored;
      scheduleFromFields(rest, 0);
    } else if (fieldsRef.current.rawInput.trim()) {
      scheduleFromRaw(fieldsRef.current.rawInput, 0);
    }
  };

  const handleOpenInNativeApp = async () => {
    if (rawInput.trim()) {
      await Clipboard.copy(rawInput, { concealed: true });
      await openAppTool("connstr", true);
    } else {
      await openAppTool("connstr", false);
    }
  };

  if (installError) {
    return (
      <OdtInstallErrorDetail
        title="Fix Connection String"
        error={installError}
        onRetry={handleRetry}
      />
    );
  }

  const protocolOptions = BASE_PROTOCOL_OPTIONS.some((o) => o.value === scheme)
    ? BASE_PROTOCOL_OPTIONS
    : [...BASE_PROTOCOL_OPTIONS, { value: scheme, title: `${scheme}://` }];

  const outputs = fixedResult?.outputs;
  const redactedOutputs = fixedResult?.outputs_redacted;
  const availableFormats: Array<{ value: ExportFormat; title: string }> = [
    { value: "uri", title: "Fixed URI (Encoded · Concealed Copy)" },
    { value: "redacted", title: "Redacted URI (Safe to Share)" },
    { value: "env", title: ".env Entry" },
    { value: "cli", title: "CLI Command (psql / mongosh / redis-cli)" },
    ...(outputs?.prisma
      ? [{ value: "prisma" as const, title: "Prisma Datasource" }]
      : []),
    ...(outputs?.jdbc ? [{ value: "jdbc" as const, title: "JDBC URL" }] : []),
    ...(outputs?.sqlalchemy
      ? [{ value: "sqlalchemy" as const, title: "SQLAlchemy URL" }]
      : []),
    ...(outputs?.libpq
      ? [{ value: "libpq" as const, title: "libpq Key-Value" }]
      : []),
    ...(outputs?.json ? [{ value: "json" as const, title: "JSON" }] : []),
  ];

  const effectiveFormat: ExportFormat = availableFormats.some(
    (f) => f.value === exportFormat,
  )
    ? exportFormat
    : "uri";
  const selectedOutput = getOutputByFormat(outputs, effectiveFormat);
  const hasPassword = Boolean(fixedResult?.password || password);
  const showRedactedPreview = maskPassword || effectiveFormat === "redacted";
  const selectedPreview = showRedactedPreview
    ? effectiveFormat === "redacted"
      ? (outputs?.redacted ??
        (hasPassword
          ? "[Redacted preview unavailable. Press ⌘⇧M to reveal or Copy (Concealed).]"
          : selectedOutput))
      : getOutputByFormat(redactedOutputs, effectiveFormat) ||
        (outputs?.redacted ?? "") ||
        (hasPassword
          ? "[Redacted preview unavailable. Press ⌘⇧M to reveal or Copy (Concealed).]"
          : selectedOutput)
    : selectedOutput;

  const remainingDiags = fixedResult?.diagnostics ?? [];
  const remainingCodes = new Set(
    remainingDiags.map((d) => `${d.code}:${d.msg}`),
  );
  const autoFixedCount = (parsedResult?.diagnostics ?? []).filter(
    (d) => !remainingCodes.has(`${d.code}:${d.msg}`),
  ).length;
  const hasInput = Boolean(rawInput.trim());

  const statusText = isLoading
    ? "Evaluating connection string…"
    : inputError
      ? inputError
      : !fixedResult
        ? "Paste a connection string above or fill in the fields below."
        : remainingDiags.length > 0
          ? `${remainingDiags.length} issue(s): ${remainingDiags.map((d) => d.msg).join(" · ")}`
          : autoFixedCount > 0
            ? `Auto-fixed ${autoFixedCount} issue${autoFixedCount === 1 ? "" : "s"} · ${(fixedResult.dialect ?? "DB").toUpperCase()}${extraHosts.length > 0 ? ` (${extraHosts.length + 1} hosts)` : ""}`
            : `Valid ${(fixedResult.dialect ?? "DB").toUpperCase()} connection string${extraHosts.length > 0 ? ` (${extraHosts.length + 1} hosts)` : ""}`;

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {selectedOutput ? (
            <ActionPanel.Section title="Copy & Inspect">
              <Action.CopyToClipboard
                title={
                  effectiveFormat === "redacted"
                    ? "Copy Redacted URI"
                    : "Copy Encoded Output (Concealed)"
                }
                icon={Icon.Clipboard}
                content={selectedOutput}
                concealed={effectiveFormat !== "redacted"}
              />
              {rawInput ? (
                <Action.CopyToClipboard
                  title="Copy Raw Input (Concealed)"
                  icon={Icon.Text}
                  content={rawInput}
                  concealed
                />
              ) : null}
              {fixedResult ? (
                <Action.Push
                  title="Inspect Full Breakdown"
                  icon={Icon.Eye}
                  shortcut={{ modifiers: ["cmd"], key: "i" }}
                  target={
                    <ConnStrBreakdownDetail
                      parsed={parsedResult}
                      fixed={fixedResult}
                      rawInput={rawInput}
                      selectedFormat={effectiveFormat}
                    />
                  }
                />
              ) : null}
              {outputs?.redacted && effectiveFormat !== "redacted" ? (
                <Action.CopyToClipboard
                  title="Copy Redacted URI"
                  icon={Icon.EyeDisabled}
                  content={outputs.redacted}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
              ) : null}
            </ActionPanel.Section>
          ) : hasInput ? (
            <ActionPanel.Section title="Retry">
              <Action
                title="Re-Evaluate Input"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={handleRetry}
              />
            </ActionPanel.Section>
          ) : null}
          <ActionPanel.Section title="Input & Privacy">
            <Action
              title="Paste from Clipboard"
              icon={Icon.Clipboard}
              shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
              onAction={() => void handlePasteClipboard()}
            />
            <Action
              title={
                maskPassword
                  ? "Show Password & Encoded Output"
                  : "Mask Password & Redact Output"
              }
              icon={maskPassword ? Icon.Eye : Icon.EyeDisabled}
              shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
              onAction={() => setMaskPassword((v) => !v)}
            />
            <Action
              title="Clear All Fields"
              icon={Icon.Trash}
              shortcut={Keyboard.Shortcut.Common.RemoveAll}
              onAction={handleClear}
            />
            <Action
              title={
                hasInput
                  ? "Open in Open Dev Tools (with Input)"
                  : "Open in Open Dev Tools"
              }
              icon={Icon.AppWindow}
              shortcut={Keyboard.Shortcut.Common.Open}
              onAction={() => void handleOpenInNativeApp()}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    >
      <Form.TextField
        id="rawInput"
        title="Connection String (Raw)"
        placeholder="postgres://user:p@ss#99@db.internal:5432/app"
        value={rawInput}
        error={inputError}
        onChange={(v) => {
          if (v === fieldsRef.current.rawInput) return;
          setRawInput(v);
          scheduleFromRaw(v, 80);
        }}
        autoFocus
      />

      <Form.Description title="Status" text={statusText} />
      {selectedPreview ? (
        <Form.Description
          title={showRedactedPreview ? "Output (Redacted)" : "Output (Encoded)"}
          text={selectedPreview}
        />
      ) : null}

      <Form.Dropdown
        id="exportFormat"
        title="Output Format"
        value={effectiveFormat}
        onChange={(v) => setExportFormat(v as ExportFormat)}
      >
        {availableFormats.map((f) => (
          <Form.Dropdown.Item key={f.value} value={f.value} title={f.title} />
        ))}
      </Form.Dropdown>

      <Form.Separator />

      <Form.Dropdown
        id="scheme"
        title="Protocol"
        value={scheme}
        onChange={(v) => updateField("scheme", v)}
      >
        {protocolOptions.map((opt) => (
          <Form.Dropdown.Item
            key={opt.value}
            value={opt.value}
            title={opt.title}
          />
        ))}
      </Form.Dropdown>

      <Form.TextField
        id="host"
        title="Host"
        placeholder="db.internal"
        value={host}
        onChange={(v) => updateField("host", v)}
      />
      {scheme !== "mongodb+srv" ? (
        <Form.TextField
          id="port"
          title="Port"
          placeholder={DEFAULT_PORT[scheme] || "port"}
          value={port}
          onChange={(v) => updateField("port", v)}
        />
      ) : null}
      <Form.TextField
        id="database"
        title="Database"
        placeholder="app_db"
        value={database}
        onChange={(v) => updateField("database", v)}
      />
      <Form.TextField
        id="username"
        title="Username"
        placeholder="app_user"
        value={username}
        onChange={(v) => updateField("username", v)}
      />
      {maskPassword ? (
        <Form.PasswordField
          id="passwordMasked"
          title="Password"
          placeholder="Raw password (kept raw above, encoded in output)"
          value={password}
          onChange={(v) => updateField("password", v)}
        />
      ) : (
        <Form.TextField
          id="passwordPlain"
          title="Password"
          placeholder="Raw password (kept raw above, encoded in output)"
          value={password}
          onChange={(v) => updateField("password", v)}
        />
      )}
      <Form.TextField
        id="paramsText"
        title="Parameters"
        placeholder={
          scheme === "adonet"
            ? "Encrypt=True;TrustServerCertificate=False"
            : "sslmode=require&connect_timeout=10"
        }
        value={paramsText}
        onChange={(v) => updateField("paramsText", v)}
      />
    </Form>
  );
}
