import "server-only";
import { BeeProblem, checkReading, prepareChat } from "@/lib/bee/prepare";
import { beeRequest, MAX_QUESTION, usedSources } from "@/lib/bee/types";
import { must } from "@/lib/must";
import { chatStream, sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { transcribe } from "@/lib/sarvam/listen";
import { speak, VOICES } from "@/lib/sarvam/speech";
import { createAdminClient } from "@/lib/supabase/admin";
import { MAX_NOTE_SECONDS, oggSeconds } from "./audio";
import { bookListText, cutForWhatsApp, parseCommand, plainAnswer, reply, replyLanguage, switchedText, type ReplyLanguage } from "./messages";
import { downloadMedia, MediaError, sendWhatsApp } from "./twilio";

export interface Incoming {
  /** Twilio's id for the message. */
  sid: string;
  /** The sender, as "+919800000001". */
  phone: string;
  body: string;
  /** A voice note the reader sent. Pictures and other files never get here. */
  media?: { url: string; type: string };
}

type Admin = ReturnType<typeof createAdminClient>;
type Send = (text: string, mediaUrl?: string) => Promise<unknown>;

interface Entry {
  bookId: string;
  title: string;
  furthest: number;
  openedAt: string | null;
}

const LISTED = 20;
/** Text to speech takes this many characters at a time. */
const MAX_SPOKEN = 2500;
/** How long Twilio has to fetch a voice reply. */
const VOICE_LINK_SECONDS = 600;

/** The reader's own library, in a steady order so a number reply means the same book as the list did. */
async function libraryOf(admin: Admin, readerId: string): Promise<Entry[]> {
  const rows = (must(
    await admin.from("library_entries").select("book_id, furthest_chapter, last_opened_at, books(title)")
      .eq("user_id", readerId).order("added_at", { ascending: false }).order("book_id").limit(100),
  ) ?? []) as unknown as { book_id: string; furthest_chapter: number; last_opened_at: string | null; books: { title: string } | null }[];
  return rows.flatMap((r) => (r.books ? [{ bookId: r.book_id, title: r.books.title, furthest: r.furthest_chapter, openedAt: r.last_opened_at }] : []));
}

/** The book the reader chose, or else the one they opened most recently. */
function currentBook(entries: Entry[], chosen: string | null): Entry {
  const picked = entries.find((e) => e.bookId === chosen);
  if (picked) return picked;
  return entries.reduce((best, e) => ((e.openedAt ?? "") > (best.openedAt ?? "") ? e : best), entries[0]);
}

async function profileOf(admin: Admin, readerId: string): Promise<{ level: "beginner" | "experienced"; language: ReplyLanguage }> {
  const row = must(await admin.from("profiles").select("level, language").eq("id", readerId).maybeSingle()) as { level: string; language: string } | null;
  return { level: row?.level === "experienced" ? "experienced" : "beginner", language: row?.language === "ta" ? "ta" : "en" };
}

/** Reads one WhatsApp message from a reader and sends back the reply. Never throws. */
export async function handleMessage(message: Incoming): Promise<void> {
  // The language of the reply. It changes once we know more, such as what a voice note said.
  const state = { language: replyLanguage(message.body) };
  const send: Send = (text, mediaUrl) => sendWhatsApp(message.phone, text, mediaUrl);
  try {
    const admin = createAdminClient();
    // Twilio may send a message twice. Only the first is answered.
    if (!must(await admin.rpc("whatsapp_first_time", { sid: message.sid }))) return;
    await respond(admin, message, state, send);
  } catch (error) {
    console.error("A WhatsApp message failed", error instanceof Error ? error.message : "unknown error");
    const text = error instanceof BeeProblem ? error.message : reply("failed", state.language);
    await send(text).catch((again) => console.error("The WhatsApp apology failed", again instanceof Error ? again.message : "unknown error"));
  }
}

async function respond(admin: Admin, message: Incoming, state: { language: ReplyLanguage }, send: Send): Promise<void> {
  const command = parseCommand(message.body);

  if (command.kind === "link") {
    const result = must(await admin.rpc("redeem_whatsapp_code", { code: command.code, phone_number: message.phone }));
    await send(reply(result === "ok" ? "linked" : result === "taken" ? "numberTaken" : "linkFailed", state.language));
    return;
  }

  const link = must(await admin.from("whatsapp_links").select("user_id, book_id").eq("phone", message.phone).maybeSingle()) as { user_id: string; book_id: string | null } | null;
  if (!link) {
    await send(reply("notLinked", state.language));
    return;
  }
  const readerId = link.user_id;
  if (!message.media && command.kind === "question" && !command.text) return;

  const entries = await libraryOf(admin, readerId);
  if (!entries.length) {
    await send(reply("noBooks", state.language));
    return;
  }
  const book = currentBook(entries, link.book_id);

  if (message.media) {
    const profile = await profileOf(admin, readerId);
    state.language = profile.language;
    const heard = await listen(admin, readerId, message.media, profile.language, send);
    if (heard === null) return;
    state.language = replyLanguage(heard);
    await ask(admin, readerId, book, heard, state.language, send, message.sid, true);
    return;
  }

  const { language } = state;
  if (command.kind === "books" || (command.kind === "pick" && !entries[command.number - 1])) {
    const listed = entries.slice(0, LISTED);
    const list = bookListText(listed.map((e) => e.title), listed.indexOf(book), language);
    await send(command.kind === "pick" ? `${reply("noSuchBook", language)}\n\n${list}` : list);
    return;
  }
  if (command.kind === "pick") {
    const chosen = entries[command.number - 1];
    const { error } = await admin.from("whatsapp_links").update({ book_id: chosen.bookId }).eq("user_id", readerId);
    if (error) throw new Error(error.message);
    await send(switchedText(chosen.title, language));
    return;
  }
  if (command.kind === "question") await ask(admin, readerId, book, command.text, language, send, message.sid, false);
}

/** Turns a voice note into text, in the language on the reader's profile. Answers null after telling the reader why it can't. */
async function listen(admin: Admin, readerId: string, media: { url: string; type: string }, spoken: ReplyLanguage, send: Send): Promise<string | null> {
  let note;
  try {
    note = await downloadMedia(media.url);
  } catch (error) {
    if (!(error instanceof MediaError && error.reason === "too_large")) throw error;
    await send(reply("voiceTooLong", spoken));
    return null;
  }
  const seconds = oggSeconds(note.bytes);
  if (seconds !== null && seconds > MAX_NOTE_SECONDS) {
    await send(reply("voiceTooLong", spoken));
    return null;
  }
  if (!sarvamIsReady()) throw new SarvamError("setup");
  if (!must(await admin.rpc("whatsapp_speech_allowance", { reader: readerId }))) {
    await send(reply("limitReached", spoken));
    return null;
  }
  const text = await transcribe(new Blob([note.bytes], { type: note.type || media.type }), spoken);
  if (!text) {
    await send(reply("nothingHeard", spoken));
    return null;
  }
  return text;
}

/** Answers a question from the book and chapter the reader has reached, the same way the app does. */
async function ask(admin: Admin, readerId: string, book: Entry, question: string, language: ReplyLanguage, send: Send, sid: string, voice: boolean): Promise<void> {
  const request = beeRequest.parse({ bookId: book.bookId, chapter: book.furthest, paragraph: 0, action: "ask", question: question.slice(0, MAX_QUESTION), language, wholeBook: false });
  if (!sarvamIsReady()) throw new SarvamError("setup");

  const profile = await profileOf(admin, readerId);
  const reading = await checkReading(admin, readerId, request);
  const prepared = await prepareChat(admin, readerId, request, reading, profile.level);
  if (!must(await admin.rpc("whatsapp_chat_allowance", { reader: readerId }))) {
    await send(reply("limitReached", language));
    return;
  }

  let answer = "";
  for await (const piece of chatStream(prepared.chat)) answer += piece;
  answer = answer.trim().slice(0, 12_000);
  if (!answer) throw new SarvamError("invalid");

  const row = { user_id: readerId, book_id: book.bookId, chapter_position: book.furthest, action: "ask", quote: "" };
  const { error } = await admin.from("bee_messages").insert([
    { ...row, role: "reader", content: request.question, sources: [] },
    { ...row, role: "bee", content: answer, sources: usedSources(answer, prepared.sources) },
  ]);
  if (error) console.error("Could not save BookieBee's WhatsApp answer", error.message);

  const text = plainAnswer(answer, prepared.sources, language);
  await send(text, voice ? await voiceReply(admin, readerId, sid, text, language) : undefined);
}

/** A link to the answer read aloud, or undefined when it can't be made. The text reply goes out either way. */
async function voiceReply(admin: Admin, readerId: string, sid: string, text: string, language: ReplyLanguage): Promise<string | undefined> {
  try {
    if (!must(await admin.rpc("whatsapp_voice_allowance", { reader: readerId }))) return undefined;
    const audio = await speak(cutForWhatsApp(text, MAX_SPOKEN), language, VOICES[language].bee);
    const files = admin.storage.from("whatsapp-voice");
    // Only the newest reply is kept for each reader. Older ones go before the new one is saved.
    const older = (must(await files.list(readerId)) ?? []) as { name: string }[];
    if (older.length) must(await files.remove(older.map(({ name }) => `${readerId}/${name}`)));
    const path = `${readerId}/${sid}.mp3`;
    const saved = await files.upload(path, audio, { contentType: "audio/mpeg", upsert: true });
    if (saved.error) throw new Error(saved.error.message);
    const signed = await files.createSignedUrl(path, VOICE_LINK_SECONDS);
    if (signed.error) throw new Error(signed.error.message);
    return signed.data.signedUrl;
  } catch (error) {
    console.error("The WhatsApp voice reply failed", error instanceof Error ? error.message : "unknown error");
    return undefined;
  }
}
