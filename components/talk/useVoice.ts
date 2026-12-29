"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ConversationAgent as Agent } from "@sarvam/voice-agents-sdk/browser";
import { CALL_SECONDS, type TalkStart } from "@/lib/talk/types";
import { ABOUT } from "@/lib/languages";

export type VoiceState = "off" | "connecting" | "listening" | "speaking" | "ending";
/** Why a call ended: the reader or BookieBee finished it, time ran out, or the connection dropped. */
export type VoiceEnd = "reader" | "bee" | "time" | "dropped";

const MIC_PROBLEMS: Record<string, string> = {
  NotAllowedError: "Readora can't use your microphone. Allow it in your browser's settings, or talk by typing.",
  NotFoundError: "We couldn't find a microphone. You can talk by typing.",
  NotReadableError: "Another app is using your microphone. Close it and try again, or talk by typing.",
};

/** Asks for the microphone before a call starts, so a blocked microphone never costs anything. */
export async function checkMicrophone(): Promise<string | null> {
  if (!navigator.mediaDevices?.getUserMedia) return "This browser can't use a microphone here. You can talk by typing.";
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    return null;
  } catch (error) {
    return MIC_PROBLEMS[(error as Error).name] ?? "We couldn't use your microphone. You can talk by typing.";
  }
}

/** `onLevel` hears how loud the one talking is, from 0 to 1. That is BookieBee, or the reader while BookieBee listens. */
export function useVoice(onHeard: (role: "reader" | "bee", text: string) => void, onEnd: (why: VoiceEnd) => void, onLevel: (level: number) => void) {
  const [state, setState] = useState<VoiceState>("off");
  const [muted, setMuted] = useState(false);
  const [left, setLeft] = useState(CALL_SECONDS);
  const call = useRef<{ agent: Agent; over: boolean; timer?: ReturnType<typeof setInterval> } | null>(null);
  /** Goes up whenever a call is stopped, so a call that is still starting knows to give up. */
  const stops = useRef(0);
  const callbacks = useRef({ onHeard, onEnd, onLevel });
  useEffect(() => {
    callbacks.current = { onHeard, onEnd, onLevel };
  });

  /** The package leaves the microphone on when a call drops or BookieBee hangs up, so every ending comes through here. */
  const end = useCallback(async (why: VoiceEnd | null) => {
    if (!why || why === "reader") stops.current++;
    const current = call.current;
    if (!current || current.over) return;
    current.over = true;
    clearInterval(current.timer);
    if (why === "bee") {
      // Let the goodbye finish playing.
      setState("ending");
      current.agent.mute();
      await new Promise((resolve) => setTimeout(resolve, 3500));
    }
    await current.agent.stop().catch(() => {});
    if (call.current !== current) return; // Another call has started since.
    call.current = null;
    if (!why) return;
    setState("off");
    callbacks.current.onEnd(why);
  }, []);

  useEffect(() => () => void end(null), [end]);

  /** Returns a message when the call can't start. */
  const start = useCallback(async (talk: TalkStart): Promise<string | null> => {
    setState("connecting");
    setMuted(false);
    setLeft(CALL_SECONDS);
    const stopsBefore = stops.current;
    const stopped = () => stops.current !== stopsBefore;
    try {
      const { ConversationAgent, BrowserAudioInterface, InteractionType } = await import("@sarvam/voice-agents-sdk/browser");
      if (stopped()) {
        setState("off");
        return null;
      }
      type Language = NonNullable<ConstructorParameters<typeof ConversationAgent>[0]["config"]["initial_language_name"]>;
      const agent = new ConversationAgent({
        // Our server adds the real key and agent. These stay empty on purpose.
        apiKey: "",
        baseUrl: `/api/talk/${talk.talkId}/connect/`,
        config: {
          org_id: "readora", workspace_id: "readora", app_id: "readora",
          user_identifier: talk.talkId, user_identifier_type: "custom",
          interaction_type: InteractionType.CALL, input_sample_rate: 16000, output_sample_rate: 16000,
          agent_variables: talk.variables ?? {},
          initial_language_name: ABOUT[talk.language].name as Language,
          initial_bot_message: talk.lines[0].content,
        },
        // Phones play this quietly, and Sarvam suggests a boost there.
        audioInterface: new BrowserAudioInterface(16000, { outputGain: matchMedia("(pointer: coarse)").matches ? 1.5 : 1 }),
        audioLevelCallback: ({ rms, direction }) => {
          if (call.current?.agent === agent) callbacks.current.onLevel(direction === "input" && agent.isMuted() ? 0 : Math.min(1, rms * 4));
        },
        transcriptCallback: async (heard) => {
          if (call.current?.agent === agent) callbacks.current.onHeard(String(heard.role) === "user" ? "reader" : "bee", heard.content);
        },
        stateCallback: (next) => {
          if (call.current?.agent !== agent || call.current.over) return;
          if (next === "speaking" || next === "listening") setState(next);
        },
        endCallback: async () => void end("bee"),
        telemetryCallback: (event) => {
          if (event.name === "ws_disconnected") void end("dropped");
        },
      });
      const current = { agent, over: false, timer: undefined as ReturnType<typeof setInterval> | undefined };
      call.current = current;
      await agent.start();
      if (!(await agent.waitForConnect(15))) throw new Error("Not connected");
      if (current.over) return null;
      const started = Date.now();
      current.timer = setInterval(() => {
        const remaining = Math.max(0, CALL_SECONDS - Math.floor((Date.now() - started) / 1000));
        setLeft(remaining);
        if (!remaining) void end("time");
      }, 500);
      return null;
    } catch (error) {
      const failed = call.current;
      if (stopped()) return null;
      if (failed) {
        failed.over = true;
        await failed.agent.stop().catch(() => {});
      }
      call.current = null;
      setState("off");
      return reason(error);
    }
  }, [end]);

  const toggleMute = useCallback(() => {
    const agent = call.current?.agent;
    if (!agent) return;
    if (agent.isMuted()) agent.unmute();
    else agent.mute();
    setMuted(agent.isMuted());
  }, []);

  return { state, muted, left, start, stop: () => end("reader"), toggleMute };
}

/** Our server's message arrives inside the package's own error text. */
function reason(error: unknown): string {
  const json = /\{.*\}/s.exec((error as Error)?.message ?? "")?.[0];
  try {
    const { message } = JSON.parse(json ?? "");
    if (typeof message === "string") return message;
  } catch {
    // Not one of ours.
  }
  return "Voice couldn't connect. You can talk by typing.";
}
