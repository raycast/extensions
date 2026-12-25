import { createHash, randomUUID } from "node:crypto";

export type Keys = { appKey: string; appSecret: string };
type ResponseBody = {
  errorCode: string | number;
  translation?: string[];
  web?: { key: string; value: string[] }[];
  basic?: { phonetic?: string; "uk-phonetic"?: string; "us-phonetic"?: string; explains?: string[] };
};

export function requestBody(q: string, keys: Keys) {
  const salt = randomUUID();
  const curtime = String(Math.floor(Date.now() / 1000));
  const appKey = keys.appKey.trim();
  const input = q.length <= 20 ? q : q.slice(0, 10) + q.length + q.slice(-10);
  const sign = createHash("sha256")
    .update(appKey + input + salt + curtime + keys.appSecret.trim())
    .digest("hex");
  return new URLSearchParams({
    q,
    from: "auto",
    to: /\p{Script=Han}/u.test(q) ? "en" : "zh-CHS",
    appKey,
    salt,
    curtime,
    sign,
    signType: "v3",
  });
}

const errors: Record<string, string> = {
  103: "Try a shorter text",
  108: "Check your AppKey",
  110: "Enable Text Translation for this application",
  202: "Check that AppKey and AppSecret match",
  206: "Check the system clock",
  401: "Check your Youdao balance",
  411: "Rate limited. Try again later",
};

export function parseResult(data: ResponseBody) {
  const code = String(data.errorCode);
  if (code !== "0")
    throw new Error(`Youdao ${code} · ${errors[code] ?? "Check the application settings or try again later"}`);
  const text = data.translation?.join("\n").trim();
  if (!text) throw new Error("No translation returned. Try different text.");
  const b = data.basic;
  const phonetic =
    [b?.["uk-phonetic"] && `UK [${b["uk-phonetic"]}]`, b?.["us-phonetic"] && `US [${b["us-phonetic"]}]`]
      .filter(Boolean)
      .join("   ") || b?.phonetic;
  const web = (data.web ?? []).flatMap(({ key, value }) => {
    const meaning = value?.filter(Boolean).join("；");
    return key && meaning ? [{ key, meaning }] : [];
  });
  return { text, phonetic, explains: b?.explains?.filter(Boolean) ?? [], web };
}

export function spokenWord(query: string, translation: string) {
  const word = /\p{Script=Han}/u.test(query) ? translation : query;
  return /^[a-z]+(?:['’-][a-z]+)*$/i.test(word) ? word : undefined;
}

export async function translate(q: string, keys: Keys, signal: AbortSignal) {
  const response = await fetch("https://openapi.youdao.com/api", {
    method: "POST",
    body: requestBody(q, keys),
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  }).catch(() => {
    signal.throwIfAborted();
    throw new Error("Could not connect to Youdao. Check your network.");
  });
  if (!response.ok) throw new Error(`Youdao error · HTTP ${response.status}`);
  return parseResult((await response.json()) as ResponseBody);
}
