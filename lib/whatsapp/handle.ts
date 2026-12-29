import "server-only";
import { BeeProblem, checkReading, prepareChat } from "@/lib/bee/prepare";
import { beeRequest, MAX_QUESTION, usedSources } from "@/lib/bee/types";
import { namesFor } from "@/lib/listening";
import { must } from "@/lib/must";
import { chatStream, sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { transcribe } from "@/lib/sarvam/listen";
import { speak, VOICES } from "@/lib/sarvam/speech";
import { createAdminClient } from "@/lib/supabase/admin";
import { MAX_NOTE_SECONDS, oggSeconds } from "./audio";
import { bookListText, cutForWhatsApp, helpText, parseCommand, plainAnswer, reply, replyLanguage, switchedText, type ReplyLanguage } from "./messages";
import { downloadMedia, MediaError, sendWhatsApp, why } from "./twilio";
import { asLanguage } from "@/lib/languages";

export interface Incoming {
  /** Twilio's id for the message. */
  sid: string;
  /** The sender, as "+919800000001". */
  phone: string;
  body: string;
  /** A voice note the reader sent. */
  media?: { url: string; type: string };
  /** True when a picture or another file came along. We can't open those. */
  otherFile?: boolean;
}

type Admin = ReturnType<typeof createAdminClient>;
type Send = (text: string) => Promise<unknown>;

/** What we know so far about one message. */
interface State {
  /** The language of the reply. It changes once we know more, such as what a voice note said. */
  language: ReplyLanguage;
  readerId?: string;
}

/** How replies travel. Without a way to play audio, a voice note gets only the text. */
interface Way {
  say: Send;
  play?: (audioUrl: string) => Promise<unknown>;
}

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
  return { level: row?.level === "experienced" ? "experienced" : "beginner", language: asLanguage(row?.language) };
}

/** Reads one WhatsApp message from a reader and sends the reply as its own message. Never throws. */
export async function handleMessage(message: Incoming): Promise<void> {
  await answer(message, { language: replyLanguage(message.body) }, {
    say: (text) => sendWhatsApp(message.phone, { text }),
    play: (audio) => sendWhatsApp(message.phone, { audio }),
  });
}

/**
 * Reads one message and gives the reply back, for Twilio accounts that may only answer inside Twilio's own request.
 * Twilio waits 15 seconds. When BookieBee needs longer, the reader is told to send "answer", and `rest` finishes the work.
 */
export async function replyWithin(message: Incoming, milliseconds: number): Promise<{ texts: string[]; rest: Promise<void> }> {
  const state: State = { language: replyLanguage(message.body) };
  const texts: string[] = [];
  const work = answer(message, state, { say: async (text) => void texts.push(text) });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const inTime = await Promise.race([
    work.then(() => true),
    new Promise<false>((resolve) => { timer = setTimeout(() => resolve(false), milliseconds); }),
  ]);
  clearTimeout(timer);
  const { readerId, language } = state;
  if (inTime || texts.length) return { texts: texts.splice(0), rest: work };
  // The database itself is slow, so there is nowhere to keep the answer either.
  if (!readerId) return { texts: [reply("failed", language)], rest: work };

  const keep = async (text: string | null) => {
    const { error } = await createAdminClient().rpc("keep_whatsapp_reply", { reader: readerId, answer: text });
    if (error) console.error("Could not keep a late WhatsApp answer", error.message);
  };
  await keep(null);
  return { texts: [reply("thinking", language)], rest: work.then(() => keep(texts.join("\n\n") || reply("failed", state.language))) };
}

async function answer(message: Incoming, state: State, way: Way): Promise<void> {
  try {
    const admin = createAdminClient();
    // Twilio may send a message twice. Only the first is answered.
    if (!must(await admin.rpc("whatsapp_first_time", { sid: message.sid }))) return;
    await respond(admin, message, state, way);
  } catch (error) {
    console.error("A WhatsApp message failed", why(error));
    const text = error instanceof BeeProblem ? error.message : reply("failed", state.language);
    await way.say(text).catch((again) => console.error("The WhatsApp apology failed", why(again)));
  }
}

async function respond(admin: Admin, message: Incoming, state: State, way: Way): Promise<void> {
  const send = way.say;
  const command = parseCommand(message.body);

  if (command.kind === "link") {
    const result = must(await admin.rpc("redeem_whatsapp_code", { code: command.code, phone_number: message.phone }));
    await send(reply(result === "ok" ? "linked" : "linkFailed", state.language));
    return;
  }

  const link = must(await admin.from("whatsapp_links").select("user_id, book_id").eq("phone", message.phone).maybeSingle()) as { user_id: string; book_id: string | null } | null;
  if (!link) {
    await send(reply("notLinked", state.language));
    return;
  }
  const readerId = link.user_id;
  state.readerId = readerId;
  const nothingSaid = !message.media && command.kind === "question" && !command.text;
  if (nothingSaid && !message.otherFile) return;
  const profile = await profileOf(admin, readerId);
  // A question shows its own language. "book" or a picture doesn't, so the profile decides.
  if ((command.kind !== "question" || !command.text) && state.language === "en") state.language = profile.language;
  if (nothingSaid) {
    await send(reply("cantOpen", state.language));
    return;
  }
  if (command.kind === "answer") {
    const [late] = must(await admin.rpc("take_whatsapp_reply", { reader: readerId })) as { state: string; answer: string | null }[];
    await send(late?.answer ?? reply(late?.state === "waiting" ? "thinking" : "nothingWaiting", state.language));
    return;
  }

  const entries = await libraryOf(admin, readerId);
  if (!entries.length) {
    await send(reply("noBooks", state.language));
    return;
  }
  const book = currentBook(entries, link.book_id);

  if (message.media) {
    const heard = await listen(admin, readerId, book, message.media, profile.language, send);
    if (heard === null) return;
    state.language = replyLanguage(heard);
    const spoken = await ask(admin, readerId, book, heard, state.language, profile.level, send);
    // The text has already arrived, so a problem with the recording costs the reader nothing.
    if (spoken && way.play) await playReply(admin, readerId, message.sid, spoken, state.language, way.play);
    return;
  }

  const { language } = state;
  if (command.kind === "help") {
    await send(helpText(book.title, language));
    return;
  }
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
  if (command.kind === "question") await ask(admin, readerId, book, command.text, language, profile.level, send);
}

/** Turns a voice note into text, in the language on the reader's profile. Answers null after telling the reader why it can't. */
async function listen(admin: Admin, readerId: string, book: Entry, media: { url: string; type: string }, spoken: ReplyLanguage, send: Send): Promise<string | null> {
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
  const text = await transcribe(new Blob([note.bytes], { type: note.type || media.type }), spoken, await namesFor(admin, readerId, book.bookId, book.furthest));
  if (!text) {
    await send(reply("nothingHeard", spoken));
    return null;
  }
  return text;
}

/** Answers a question from the book and chapter the reader has reached, the same way the app does. Gives back the text it sent. */
async function ask(admin: Admin, readerId: string, book: Entry, question: string, language: ReplyLanguage, level: "beginner" | "experienced", send: Send): Promise<string | null> {
  const request = beeRequest.parse({ bookId: book.bookId, chapter: book.furthest, paragraph: 0, action: "ask", question: question.slice(0, MAX_QUESTION), language, wholeBook: false });
  if (!sarvamIsReady()) throw new SarvamError("setup");

  // This client passes every privacy rule, so checkReading must come first: it looks only in this reader's own library.
  const reading = await checkReading(admin, readerId, request);
  const prepared = await prepareChat(admin, readerId, request, reading, level, true);
  if (!must(await admin.rpc("whatsapp_chat_allowance", { reader: readerId }))) {
    await send(reply("limitReached", language));
    return null;
  }

  let said = "";
  for await (const piece of chatStream(prepared.chat)) said += piece;
  said = said.trim().slice(0, 12_000);
  if (!said) throw new SarvamError("invalid");

  const row = { user_id: readerId, book_id: book.bookId, chapter_position: book.furthest, action: "ask", quote: "" };
  const { error } = await admin.from("bee_messages").insert([
    { ...row, role: "reader", content: request.question, sources: [] },
    { ...row, role: "bee", content: said, sources: usedSources(said, prepared.sources) },
  ]);
  if (error) console.error("Could not save BookieBee's WhatsApp answer", error.message);

  const text = plainAnswer(said, prepared.sources, language);
  await send(text);
  return text;
}

/** Sends the answer read aloud. Never throws, because the text has already gone out. */
async function playReply(admin: Admin, readerId: string, sid: string, text: string, language: ReplyLanguage, play: NonNullable<Way["play"]>): Promise<void> {
  try {
    if (!must(await admin.rpc("whatsapp_voice_allowance", { reader: readerId }))) return;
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
    await play(signed.data.signedUrl);
  } catch (error) {
    console.error("The WhatsApp voice reply failed", why(error));
  }
}
