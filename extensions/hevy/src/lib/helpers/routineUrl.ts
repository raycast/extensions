// The UUID page can render “Routine not found” even when its canonical share link works.
export async function getRoutineUrl(id: string): Promise<string> {
  const response = await fetch(`https://hevy.com/routine/${encodeURIComponent(id)}`, {
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Hevy returned HTTP ${response.status}`);

  const html = await response.text();
  const canonical = html.match(/<link\b(?=[^>]*\brel=["']canonical["'])[^>]*\bhref=["']([^"']+)["']/i)?.[1];
  if (!canonical || !/^https:\/\/hevy\.com\/routine\/[a-zA-Z0-9_-]{11}$/.test(canonical)) {
    throw new Error("Hevy did not provide a share link for this routine.");
  }
  return canonical;
}
