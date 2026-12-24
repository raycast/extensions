import { parseEndpoint, parseVariables, selectOperation, type OperationRequest } from "./operation";
import { maskUnquotedPlaceholders, validateVariantHeaders } from "./placeholders";

function quote(text: string) {
  return "'" + text.replaceAll("'", "'\\''") + "'";
}

export function curlTemplate(request: OperationRequest) {
  const url = parseEndpoint(request.endpoint);
  if (!url) throw new Error("Enter an HTTP or HTTPS endpoint without embedded credentials.");
  url.search = "";
  url.hash = "";

  const { query, operationName, headers } = request;
  const variables = request.variables.trim() || "{}";
  const selected = selectOperation(maskUnquotedPlaceholders(query), operationName);
  parseVariables(maskUnquotedPlaceholders(variables));
  const body = `{"query":${JSON.stringify(query)},"operationName":${JSON.stringify(selected.name?.value ?? null)},"variables":${variables}}`;
  const args = ["curl --disable --globoff --max-time 30", "--header 'Content-Type: application/json'"];
  for (const { name, value } of validateVariantHeaders(headers)) {
    if (name.toLowerCase() === "content-type") continue;
    const safe = /^(?:(?:Bearer|Basic) )?\{\{\s*[\w.-]+\s*\}\}$/i.test(value) ? value : "<redacted>";
    args.push(`--header ${quote(`${name}: ${safe}`)}`);
  }
  args.push(`--data-raw ${quote(body)}`, `--url ${quote(url.href)}`);
  return args.join(" \\\n  ");
}
