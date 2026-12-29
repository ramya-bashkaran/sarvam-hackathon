import "server-only";
import { z } from "zod";
import { around, faultIn, finished, numbersAsText, readJson, salvage, withNumbers, type Shape } from "./json";

/** The only place that talks to Sarvam. Documentation: https://docs.sarvam.ai */

export type ChatModel = "sarvam-105b" | "sarvam-105b-conversations";
export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}
/** Something the model may ask us to do. */
export interface Tool {
  name: string;
  description: string;
  /** The shape of what it sends, as JSON Schema. */
  parameters: Record<string, unknown>;
}
export interface ToolCall {
  id: string;
  name: string;
  /** JSON the model wrote, so check it before use. */
  arguments: string;
}
/** What the model asked for, and our answer to it. */
export interface ToolTurn {
  call: ToolCall;
  answer: string;
}
export interface ChatRequest {
  model: ChatModel;
  messages: ChatMessage[];
  maxTokens: number;
  temperature?: number;
  signal?: AbortSignal;
  /** Thinks before it answers. Slower, and the thinking uses up maxTokens too. Only sarvam-105b can. */
  think?: boolean;
  /** The answer is a list where fewer items will do. If it runs out of room, the finished ones are kept. */
  fewerWillDo?: boolean;
  /** Tools the model may ask for while it streams. `onCall` hears what it asked for. */
  tools?: Tool[];
  /** False when the model must answer now, with what its tools have given it. */
  mayCall?: boolean;
  onCall?: (call: ToolCall) => void;
  /** What was asked for earlier in this answer, after `messages`. */
  turns?: ToolTurn[];
}

export type SarvamErrorCode = "setup" | "credits" | "busy" | "timeout" | "failed" | "invalid";

const MESSAGES: Record<SarvamErrorCode, string> = {
  setup: "BookieBee isn't connected yet. The team needs to add the Sarvam key.",
  credits: "BookieBee has run out of Sarvam credits. The team needs to top them up.",
  busy: "BookieBee is helping a lot of readers right now. Try again in a minute.",
  timeout: "BookieBee took too long to answer. Try again.",
  failed: "BookieBee couldn't answer that. Try again.",
  invalid: "BookieBee's answer didn't make sense. Try again.",
};

/** A problem that is safe to show to readers. Details go to the server log only. */
export class SarvamError extends Error {
  constructor(readonly code: SarvamErrorCode, message = MESSAGES[code]) {
    super(message);
    this.name = "SarvamError";
  }
}

export function sarvamIsReady() {
  return Boolean(process.env.SARVAM_API_KEY);
}

export function errorFor(status: number): SarvamErrorCode {
  if (status === 401 || status === 403) return "setup";
  if (status === 402) return "credits";
  if (status === 429 || status === 503) return "busy";
  return "failed";
}

export interface Call {
  /** Sent as JSON. Leave out for a GET request. */
  json?: unknown;
  /** Sent as a form with files. */
  form?: FormData;
  headers?: Record<string, string>;
  method?: "DELETE";
  /** Answers with these statuses come back to the caller, who knows what they mean. */
  accept?: number[];
  /** How often to try. Use 1 when a second try could do something twice. */
  tries?: number;
  timeoutMs: number;
  signal?: AbortSignal;
}

/** One call to Sarvam. Busy moments and dropped connections get a second try. */
export async function call(path: string, { json, form, headers, method, accept, tries = 2, timeoutMs, signal }: Call): Promise<Response> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new SarvamError("setup");
  const base = process.env.SARVAM_API_URL || "https://api.sarvam.ai";

  for (let attempt = 1; ; attempt++) {
    const deadline = AbortSignal.timeout(timeoutMs);
    let code: SarvamErrorCode;
    try {
      const response = await fetch(base + path, {
        method: method ?? (json || form ? "POST" : "GET"),
        headers: { ...(json ? { "Content-Type": "application/json" } : {}), "api-subscription-key": key, ...headers },
        body: json ? JSON.stringify(json) : form,
        signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
        cache: "no-store",
      });
      if (response.ok || accept?.includes(response.status)) return response;
      code = errorFor(response.status);
      console.error(`Sarvam ${path} answered ${response.status}`, (await response.text().catch(() => "")).slice(0, 300));
      if (response.status < 500 && response.status !== 429) throw new SarvamError(code);
    } catch (error) {
      if (error instanceof SarvamError || signal?.aborted) throw error;
      if (deadline.aborted) throw new SarvamError("timeout");
      console.error(`Could not reach Sarvam ${path}`, (error as Error).message);
      code = "failed";
    }
    if (attempt >= tries) throw new SarvamError(code);
    await new Promise((resolve) => setTimeout(resolve, 800));
  }
}

const post = (path: string, json: unknown, timeoutMs: number, signal?: AbortSignal) => call(path, { json, timeoutMs, signal });

function chatBody({ model, messages, maxTokens, temperature = 0.4, think = false, tools = [], mayCall = true, turns = [] }: ChatRequest) {
  return {
    model, temperature, max_tokens: maxTokens,
    messages: [
      ...messages,
      ...turns.flatMap(({ call: { id, name, arguments: args }, answer }) => [
        { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: args } }] },
        { role: "tool", tool_call_id: id, content: answer },
      ]),
    ],
    // sarvam-105b thinks by default, which is slower and uses up max_tokens.
    ...(model === "sarvam-105b" && { reasoning_effort: think ? "medium" : "none" }),
    ...(tools.length > 0 && { tools: tools.map((tool) => ({ type: "function", function: tool })), tool_choice: mayCall ? "auto" : "none", parallel_tool_calls: false }),
  };
}

/** The most Sarvam writes in one answer on the starter plan. */
export const MOST_TOKENS = 4096;

/** Now and then Sarvam stops in the middle of a sentence and writes empty lines until it runs out of room. */
const isStuck = (written: string) => /\s{200}$/.test(written);

/** Asks for JSON in a fixed shape and checks it. Tries twice, then gives up. An answer that got stuck comes back fast, so it gets a third try. */
export async function chatJson<T extends z.ZodType>(request: ChatRequest, name: string, schema: T, timeoutMs = 25_000): Promise<z.infer<T>> {
  const shape = z.toJSONSchema(schema) as Shape;
  const body = {
    ...chatBody(request),
    response_format: { type: "json_schema", json_schema: { name, strict: true, schema: numbersAsText(shape) } },
  };
  const started = Date.now();
  let room = request.maxTokens;
  let tries = 2;
  let stuck = false;
  for (let attempt = 1; attempt <= tries; attempt++) {
    // A calmer second try follows the shape more closely. After getting stuck, it would only get stuck at the same place.
    const again = { ...body, ...(!stuck && { temperature: 0.1 }), max_tokens: room };
    const response = await post("/v2/chat/completions", attempt === 1 ? body : again, timeoutMs, request.signal);
    let written = "";
    let cut = false;
    stuck = false;
    try {
      const data = await response.json();
      // An answer that ran out of room is never whole. The same limit would only cut it again.
      cut = data.choices[0].finish_reason === "length";
      written = data.choices[0].message.content;
      stuck = cut && isStuck(written);
      if (stuck && Date.now() - started < timeoutMs / 2) tries = 3;
      else if (cut) room = Math.max(room, Math.min(MOST_TOKENS, room * 2));
      return schema.parse(withNumbers(readJson(written), shape));
    } catch (error) {
      // Only broken JSON is worth saving. Good JSON with a wrong answer in it is asked for again.
      const fault = written && !cut ? faultIn(written) : null;
      if (written && cut) {
        const kept = request.fewerWillDo ? finished(written).flatMap((text) => {
          try {
            const read = schema.safeParse(withNumbers(JSON.parse(text), shape));
            return read.success ? [read.data] : [];
          } catch {
            return [];
          }
        })[0] : undefined;
        console.warn(`Sarvam's JSON for ${name} ran out of room, and ${kept ? "its finished part was kept" : "was lost"}. It ended with`, around(written, `position ${written.length}`));
        if (kept) return kept;
      }
      if (fault) {
        const saved = schema.safeParse(attemptToSave(written, shape));
        console.warn(`Sarvam's JSON for ${name} was broken, and ${saved.success ? "saved" : "lost"}.`, fault);
        if (saved.success) return saved.data;
      }
      console.error(`Sarvam gave unusable JSON for ${name}`, fault ?? (error as Error).message.slice(0, 300));
    }
  }
  throw new SarvamError("invalid");
}

function attemptToSave(text: string, shape: Shape): unknown {
  try {
    return salvage(text, shape);
  } catch {
    return null;
  }
}

/** Streams an answer piece by piece. Returns true when the answer was cut short by its length limit. */
export async function* chatStream(request: ChatRequest, timeoutMs = 50_000): AsyncGenerator<string, boolean> {
  const response = await post("/v2/chat/completions", { ...chatBody(request), stream: true }, timeoutMs, request.signal);
  if (!response.body) throw new SarvamError("failed");
  const decoder = new TextDecoder();
  let buffer = "";
  let cut = false;
  // A call arrives in pieces: its name first, then what it sends.
  let asked: ToolCall | null = null;
  const end = () => {
    if (asked?.name) request.onCall?.(asked);
    return cut;
  };
  try {
    for await (const bytes of response.body as unknown as AsyncIterable<Uint8Array>) {
      buffer += decoder.decode(bytes, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") return end();
        const event = JSON.parse(data);
        if (event.error) throw new SarvamError("failed");
        // The last event reports token use and has no choices.
        const choice = event.choices?.[0];
        if (choice?.finish_reason === "length") cut = true;
        if (choice?.delta?.content) yield choice.delta.content;
        const piece = choice?.delta?.tool_calls?.[0];
        if (piece && (piece.index ?? 0) === 0) {
          asked ??= { id: "", name: "", arguments: "" };
          asked.id ||= piece.id ?? "";
          asked.name ||= piece.function?.name ?? "";
          asked.arguments += piece.function?.arguments ?? "";
        }
      }
    }
  } catch (error) {
    if (error instanceof SarvamError || request.signal?.aborted) throw error;
    console.error("Sarvam stream stopped", (error as Error).message);
    throw new SarvamError((error as Error).name === "TimeoutError" ? "timeout" : "failed");
  }
  return end();
}
