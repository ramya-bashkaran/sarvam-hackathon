/** A tiny stand-in for an Ogg Opus voice note: a first page, then a last page that says how long the note is. */
export function oggNote(seconds: number): Uint8Array {
  const bytes = new Uint8Array(100);
  const page = (at: number, granule: bigint) => {
    bytes.set([0x4f, 0x67, 0x67, 0x53], at);
    new DataView(bytes.buffer).setBigUint64(at + 6, granule, true);
  };
  page(0, 0n);
  page(60, BigInt(Math.round(seconds * 48000)));
  return bytes;
}
