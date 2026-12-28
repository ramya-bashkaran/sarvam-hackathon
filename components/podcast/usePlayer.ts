"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/** A moment of silence. Phones only let sound start from a tap, so this plays while the first turn loads. */
const SILENCE = "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==";

export type PlayerState = "idle" | "loading" | "playing" | "paused" | "done";

/**
 * Plays an episode or a chapter part by part, from `${base}/0` on. It loads `ahead` parts early, and no more, so parts nobody hears are never voiced.
 * `query` is added to each address. `onTime` hears how much of a part has played, from 0 to 1, and how many seconds that is. `onLoad` hears each part's answer from the server.
 */
export function usePlayer(base: string, count: number, onTime?: (turn: number, played: number, seconds: number) => void, ahead = 1, query = "", onLoad?: (turn: number, response: Response) => void) {
  const [state, setState] = useState<PlayerState>("idle");
  const [turn, setTurn] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [problem, setProblem] = useState("");
  const audio = useRef<HTMLAudioElement | null>(null);
  const loaded = useRef(new Map<string, Promise<string>>());
  /** Parts that failed to load early. The server allows three tries at a part, so the other two are kept for when it is needed. */
  const failedEarly = useRef(new Set<string>());
  /** Goes up with every change of turn, so a slow one can't start late. */
  const request = useRef(0);

  const load = useCallback((n: number): Promise<string> => {
    const key = `${base}/${n}${query}`;
    const before = loaded.current.get(key);
    if (before) return before;
    const next = fetch(key).then(async (response) => {
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.message ?? "This part couldn't be played. Try again.");
      onLoad?.(n, response);
      return URL.createObjectURL(await response.blob());
    });
    loaded.current.set(key, next);
    // A failed turn can be tried again.
    next.catch(() => loaded.current.delete(key));
    return next;
  }, [base, query, onLoad]);

  /** One after the other, so the next part is never held up by the one after it. */
  const loadAhead = useCallback(async (n: number) => {
    const mine = request.current;
    for (let next = n + 1; next <= n + ahead && next < count && mine === request.current; next++) {
      const key = `${base}/${next}${query}`;
      if (failedEarly.current.has(key)) return;
      await load(next).catch((error) => {
        failedEarly.current.add(key);
        throw error;
      });
    }
  }, [ahead, base, count, load, query]);

  const play = useCallback(async (n: number, from = 0) => {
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
      if (n > 0 && !loaded.current.has(`${base}/${n}${query}`)) await new Promise((done) => setTimeout(done, 400));
      if (mine !== request.current) return;
      const url = await load(n);
      if (mine !== request.current) return;
      player.src = url;
      player.dataset.turn = String(n);
      if (from > 0) {
        await new Promise((ready) => {
          player.onloadedmetadata = ready;
          player.onerror = ready;
        });
        if (mine !== request.current) return;
        if (Number.isFinite(player.duration)) player.currentTime = from * player.duration;
      }
      player.playbackRate = Number(player.dataset.speed ?? 1);
      await player.play();
      if (mine !== request.current) return;
      setState("playing");
      void loadAhead(n).catch(() => {});
    } catch (error) {
      if (mine !== request.current) return;
      setState("paused");
      setProblem(error instanceof DOMException ? "Tap Play to carry on." : error instanceof TypeError ? "We couldn't load the sound. Check your connection and try again." : (error as Error).message);
    }
  }, [base, query, load, loadAhead]);

  useEffect(() => {
    if (!onTime) return;
    const player = (audio.current ??= new Audio());
    const tell = () => {
      if (!player.paused && player.src !== SILENCE && Number.isFinite(player.duration)) onTime(Number(player.dataset.turn), player.currentTime / player.duration, player.currentTime);
    };
    // The browser's own "timeupdate" comes about four times a second, which is too slow to follow words.
    const clock = setInterval(tell, 90);
    return () => clearInterval(clock);
  }, [onTime]);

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
      void loadAhead(turn).catch(() => {});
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
