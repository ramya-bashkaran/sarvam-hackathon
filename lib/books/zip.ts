import JSZip from "jszip";
import { BookError } from "./types";

const MAX_UNPACKED = 300_000_000;

/** Opens an EPUB or DOCX, refusing files that unpack to an unreasonable size. */
export async function openZip(bytes: Uint8Array): Promise<JSZip> {
  // Password-protected Office files are not zips. They start with this signature.
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) throw new BookError("locked");
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch (error) {
    throw new BookError(/encrypted/i.test(String(error)) ? "locked" : "unreadable");
  }
  let unpacked = 0;
  zip.forEach((_, file) => {
    unpacked += (file as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
  });
  if (unpacked > MAX_UNPACKED) throw new BookError("too_big");
  return zip;
}
