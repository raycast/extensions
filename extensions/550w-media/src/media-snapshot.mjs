// Timestamp changes can be caused by tags or permissions. Only on that slow
// path, compare the original open file with the buffered bytes in bounded chunks.
export async function matchesSnapshot(handle, before, bytes) {
  const after = await handle.stat();
  if (before.size !== bytes.length || after.size !== bytes.length) return false;
  if (before.mtimeMs === after.mtimeMs && before.ctimeMs === after.ctimeMs)
    return true;
  const chunk = Buffer.allocUnsafe(Math.min(bytes.length, 256 * 1024));
  for (let pos = 0; pos < bytes.length;) {
    const { bytesRead } = await handle.read(
      chunk,
      0,
      Math.min(chunk.length, bytes.length - pos),
      pos,
    );
    if (
      !bytesRead ||
      !chunk.subarray(0, bytesRead).equals(bytes.subarray(pos, pos + bytesRead))
    )
      return false;
    pos += bytesRead;
  }
  const end = await handle.stat();
  return end.size === after.size && end.mtimeMs === after.mtimeMs;
}
