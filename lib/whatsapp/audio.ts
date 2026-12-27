/** The longest voice note Sarvam's speech to text takes. */
export const MAX_NOTE_SECONDS = 30;

/**
 * How long an Ogg Opus recording is, which is what WhatsApp voice notes are. The last page says how many
 * 48,000ths of a second came before its end. Null for any other kind of file.
 */
export function oggSeconds(bytes: Uint8Array): number | null {
  const isPage = (at: number) => bytes[at] === 0x4f && bytes[at + 1] === 0x67 && bytes[at + 2] === 0x67 && bytes[at + 3] === 0x53;
  if (bytes.length < 27 || !isPage(0)) return null;
  for (let at = bytes.length - 27; at > 0; at--) {
    if (!isPage(at)) continue;
    const granule = Number(new DataView(bytes.buffer, bytes.byteOffset + at + 6, 8).getBigUint64(0, true));
    return granule < 48000 * 3600 ? granule / 48000 : null;
  }
  return null;
}
