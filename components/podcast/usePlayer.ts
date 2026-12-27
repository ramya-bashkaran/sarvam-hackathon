"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/** A moment of silence. Phones only let sound start from a tap, so this plays while the first turn loads. */
const SILENCE = "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==";

export type PlayerState = "idle" | "loading" | "playing" | "paused" | "done";

/** Plays an episode turn by turn. It loads only the next turn ahead, so parts nobody hears are never voiced. */
export function usePlayer(podcastId: string, count: number) {
  const [state, setState] = useState<PlayerState>("idle");
  const [turn, setTurn] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [problem, setProblem] = useState("");
  const audio = useRef<HTMLAudioElement | null>(null);
  const loaded = useRef(new Map<string, Promise<string>>());
  /** Goes up with every change of turn, so a slow one can't start late. */
  const request = useRef(0);

  const load = useCallback((n: number): Promise<string> => {
    const key = `${podcastId}/${n}`;
    const before = loaded.current.get(key);
    if (before) return before;
    const next = fetch(`/api/podcast/${key}`).then(async (response) => {
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.message ?? "This part couldn't be played. Try again.");
      return URL.createObjectURL(await response.blob());
    });
    loaded.current.set(key, next);
    // A failed turn can be tried again.
    next.catch(() => loaded.current.delete(key));
    return next;
  }, [podcastId]);

  const play = useCallback(async (n: number) => {
    const mine = ++request.current;
    const player = (audio.current ??= new Audio());
    player.pause();
    setTurn(n);
    setProblem("");
    setState("loading");
    if (!player.src) {
      player.src = SILENCE;
      player.play().catch(() => {});
    }
    try {
      // Someone skipping ahead passes over turns quickly. Wait a moment, so only the one they stop at is voiced.
      if (n > 0 && !loaded.current.has(`${podcastId}/${n}`)) await new Promise((done) => setTimeout(done, 400));
      if (mine !== request.current) return;
      const url = await load(n);
      if (mine !== request.current) return;
      player.src = url;
      player.dataset.turn = String(n);
      player.playbackRate = Number(player.dataset.speed ?? 1);
      await player.play();
      if (mine !== request.current) return;
      setState("playing");
      if (n + 1 < count) void load(n + 1).catch(() => {});
    } catch (error) {
      if (mine !== request.current) return;
      setState("paused");
      setProblem(error instanceof DOMException ? "Tap Play to carry on." : error instanceof TypeError ? "We couldn't load the sound. Check your connection and try again." : (error as Error).message);
    }
  }, [podcastId, count, load]);

  useEffect(() => {
    const player = (audio.current ??= new Audio());
    const onEnd = () => {
      if (player.src === SILENCE) return;
      if (turn + 1 < count) void play(turn + 1);
      else setState("done");
    };
    player.addEventListener("ended", onEnd);
    return () => player.removeEventListener("ended", onEnd);
  }, [turn, count, play]);

  useEffect(() => {
    const urls = loaded.current;
    const latest = request;
    return () => {
      latest.current++;
      audio.current?.pause();
      urls.forEach((url) => void url.then(URL.revokeObjectURL, () => {}));
      urls.clear();
    };
  }, []);

  function pause() {
    request.current++;
    audio.current?.pause();
    setState("paused");
  }

  function resume() {
    const player = audio.current;
    // Carries on from the same word, unless this turn never started.
    if (state === "paused" && !problem && player && player.dataset.turn === String(turn) && player.currentTime > 0 && !player.ended) {
      setState("playing");
      player.play().catch(() => setState("paused"));
      if (turn + 1 < count) void load(turn + 1).catch(() => {});
    } else {
      void play(state === "done" ? 0 : turn);
    }
  }

  function changeSpeed(next: number) {
    setSpeed(next);
    const player = (audio.current ??= new Audio());
    player.dataset.speed = String(next);
    player.playbackRate = next;
  }

  return { state, turn, speed, problem, play, pause, resume, changeSpeed };
}
