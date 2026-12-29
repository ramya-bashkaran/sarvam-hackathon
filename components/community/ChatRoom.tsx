"use client";
import { useEffect, useState, useRef, useCallback } from "react";
import { Avatar } from "@/components/avatar/Avatar";
import { Bee } from "@/components/bee/Bee";
import { Glyph } from "@/components/Glyph";
import { useRecorder } from "@/components/voice/useRecorder";
import { toTraits } from "@/lib/avatar/traits";
import { createClient } from "@/lib/supabase/client";
import { channelForChat, broadcastTyping, trackPresence, type TypingPayload } from "@/lib/community/realtime";
import { textToSummarise } from "@/lib/community/summary";
import { MAX_SECONDS } from "@/lib/voice";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { ChatMessage as ChatMessageType } from "@/lib/types";
import { ChatPolls } from "./ChatPolls";
import styles from "./ChatRoom.module.css";
import { isIndian } from "@/lib/languages";

const COMPOSER_EMOJIS = ["😊", "😂", "❤️", "👍", "👏", "🎉", "💡", "✨", "📚", "🙏"];
const TYPING_SHOWN_MS = 4000;
const TYPING_SENT_MS = 2000;
const EMOJIS = ["❤️", "✨", "💡", "👏"];

const NOTICES: Record<string, string> = {
  rate_limit_exceeded: "You are sending messages too fast. Wait a moment.",
  not_there_yet: "You can only tag chapters you have reached.",
  edit_window_expired: "Messages can be edited for 15 minutes.",
  not_allowed: "You can't do that here.",
};

function noticeFor(err: unknown) {
  const message = (err as { message?: string })?.message ?? "";
  return NOTICES[message] ?? "Something went wrong. Try again.";
}

interface Props {
  channelId: string;
  title: string;
  subtitle?: string;
  bookTitle?: string;
  chapterTitle?: string;
  /** A club admin can delete anyone's message and make polls. */
  canModerate?: boolean;
  /** Whether this reader can start polls here. */
  canPoll?: boolean;
}

export function ChatRoom({ channelId, title, subtitle, bookTitle, chapterTitle, canModerate = false, canPoll = false }: Props) {
  const [messages, setMessages] = useState<ChatMessageType[]>([]);
  const [loading, setLoading] = useState(true);
  /** The messages couldn't be fetched, so an empty chat may not be empty. */
  const [missed, setMissed] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessageType | null>(null);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Set<number>>(new Set());
  const [onlineCount, setOnlineCount] = useState(1);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSummary, setAiSummary] = useState<{ summary: string; keyTakeaways: string[] } | null>(null);
  const [starterQuestions, setStarterQuestions] = useState<string[]>([]);
  const [translations, setTranslations] = useState<Record<number, string>>({});
  const [myId, setMyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null);
  const [pop, setPop] = useState<{ id: number; kind: "menu" | "react" } | null>(null);
  const [typing, setTyping] = useState<Record<string, { name: string; at: number }>>({});
  const chanRef = useRef<RealtimeChannel | null>(null);
  const meRef = useRef({ id: "", name: "Reader", language: "en" });
  const lastTypingSent = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const listEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const loadMessages = useCallback(async () => {
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("chat_messages_page", {
        p_channel_id: channelId,
        p_limit: 50,
      });
      if (error) throw error;
      setMessages((data ?? []) as ChatMessageType[]);
      setMissed(false);
    } catch (err) {
      console.error("Failed to load messages:", err);
      setMissed(true);
    } finally {
      setLoading(false);
    }
  }, [channelId]);

  useEffect(() => {
    let active = true;
    const fetchMsgs = async () => {
      try {
        const supabase = createClient();
        const { data, error } = await supabase.rpc("chat_messages_page", {
          p_channel_id: channelId,
          p_limit: 50,
        });
        if (error) throw error;
        const session = await supabase.auth.getSession();
        if (active) {
          setMessages((data ?? []) as ChatMessageType[]);
          setMyId(session.data.session?.user.id ?? null);
        }
      } catch (err) {
        console.error("Failed to load messages:", err);
        if (active) setMissed(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchMsgs();
    return () => { active = false; };
  }, [channelId]);

  useEffect(() => {
    if (!loading) scrollToBottom();
  }, [loading, messages.length]);

  // The message menu and the reaction picker close when you tap elsewhere or press Escape.
  useEffect(() => {
    if (!pop) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as Element).closest("[data-pop]")) setPop(null);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPop(null);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [pop]);

  // Someone who stops typing without sending disappears after a few seconds.
  useEffect(() => {
    if (Object.keys(typing).length === 0) return;
    const timer = setInterval(() => {
      const t = Date.now();
      setTyping((prev) => {
        const next = Object.fromEntries(Object.entries(prev).filter(([, v]) => t - v.at < TYPING_SHOWN_MS));
        return Object.keys(next).length === Object.keys(prev).length ? prev : next;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [typing]);

  // Whatever is on screen counts as read.
  const newestFromOthers = messages.reduce((id, m) => (m.isMine ? id : Math.max(id, m.id)), 0);
  useEffect(() => {
    if (newestFromOthers > 0) void createClient().rpc("mark_chat_read", { p_channel_id: channelId, p_message_id: newestFromOthers });
  }, [channelId, newestFromOthers]);

  // Realtime subscription & presence
  useEffect(() => {
    const supabase = createClient();
    // Private: only people who can open this chat may join it. See private.can_use_chat_topic.
    const chan = supabase.channel(channelForChat(channelId), { config: { private: true } });
    chanRef.current = chan;

    chan
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "chat_messages",
          filter: `channel_id=eq.${channelId}`,
        },
        () => {
          loadMessages();
        }
      )
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        const who = payload as TypingPayload;
        if (who.userId === meRef.current.id) return;
        setTyping((prev) => {
          const next = { ...prev };
          if (who.isTyping) next[who.userId] = { name: who.displayName, at: Date.now() };
          else delete next[who.userId];
          return next;
        });
      })
      .on("presence", { event: "sync" }, () => {
        const state = chan.presenceState();
        const count = Object.keys(state).length;
        setOnlineCount(Math.max(1, count));
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          const { data } = await supabase.auth.getSession();
          const uid = data.session?.user.id;
          if (uid) {
            const { data: profile } = await supabase.from("profiles").select("display_name, language").eq("id", uid).maybeSingle();
            meRef.current = { id: uid, name: profile?.display_name ?? "Reader", language: profile?.language ?? "en" };
            trackPresence(chan, {
              userId: uid,
              displayName: meRef.current.name,
              onlineAt: new Date().toISOString(),
            });
          }
        }
      });

    return () => {
      chanRef.current = null;
      supabase.removeChannel(chan);
    };
  }, [channelId, loadMessages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setSending(true);
    try {
      const supabase = createClient();
      const { data: sent, error } = await supabase.rpc("send_chat_message", {
        p_channel_id: channelId,
        p_body: trimmed,
        p_reply_to: replyTo?.id ?? null,
        p_spoiler_chapter: null,
      });
      if (error) throw error;
      setText("");
      setReplyTo(null);
      setNotice(null);
      lastTypingSent.current = 0;
      if (chanRef.current) void broadcastTyping(chanRef.current, { userId: meRef.current.id, displayName: meRef.current.name, isTyping: false });
      loadMessages();
      // BookieBee looks at it after it is sent, so nobody waits for it.
      fetch("/api/community/chat/moderate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId: sent }),
      }).then(loadMessages, () => undefined);
    } catch (err) {
      setNotice(noticeFor(err));
    } finally {
      setSending(false);
    }
  };

  const recorder = useRecorder({
    seconds: MAX_SECONDS,
    otherwise: ", or type instead",
    onRecorded: async (audio, signal) => {
      const form = new FormData();
      form.set("audio", audio, "recording");
      form.set("language", meRef.current.language);
      const response = await fetch("/api/community/chat/speak", { method: "POST", body: form, signal });
      const data = await response.json().catch(() => null);
      if (data?.error === "limit") throw new Error("BookieBee has helped enough for today. Type your message instead.");
      if (!response.ok || !data?.text) throw new Error("We didn't catch that. Try again, or type instead.");
      setText((prev) => (prev ? `${prev} ${data.text}` : data.text));
    },
  });
  const recording = recorder.state === "recording";

  const handleReact = async (m: ChatMessageType, emoji: string) => {
    const mine = m.reactions.some((r) => r.emoji === emoji && r.userId === myId);
    const supabase = createClient();
    const { error } = await supabase.rpc(mine ? "unreact_chat_message" : "react_chat_message", { p_message_id: m.id, p_emoji: emoji });
    if (error) setNotice(noticeFor(error));
    else loadMessages();
  };

  const handleSaveEdit = async () => {
    if (!editing) return;
    const { error } = await createClient().rpc("edit_chat_message", { p_message_id: editing.id, p_body: editing.text });
    if (error) {
      setNotice(noticeFor(error));
      return;
    }
    setEditing(null);
    loadMessages();
  };

  const handleDelete = async (messageId: number) => {
    if (!confirm("Delete this message?")) return;
    const { error } = await createClient().rpc("delete_chat_message", { p_message_id: messageId });
    if (error) setNotice(noticeFor(error));
    else loadMessages();
  };

  const handleBlock = async (m: ChatMessageType) => {
    if (!confirm(`Block ${m.name}? You will no longer see each other's messages.`)) return;
    const { error } = await createClient().rpc("block_user", { p_blocked_id: m.userId });
    if (error) setNotice(noticeFor(error));
    else loadMessages();
  };

  /** Indian languages become English, anything else becomes Tamil. The result stays on this screen, so only you see it. */
  const handleTranslate = async (messageId: number, body: string) => {
    setPop(null);
    const targetLang = isIndian(body) ? "en" : "ta";
    try {
      const res = await fetch("/api/community/chat/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "translate", text: body, targetLang }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.translated) setTranslations((prev) => ({ ...prev, [messageId]: data.translated }));
      else setNotice(data.error === "limit" ? "BookieBee has helped enough for today. Try again tomorrow." : "We couldn't translate that just now. Try again in a moment.");
    } catch {
      setNotice("We couldn't translate that just now. Try again in a moment.");
    }
  };

  const handleGetStarterQuestions = async () => {
    setAiLoading(true);
    try {
      const res = await fetch("/api/community/chat/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "suggest_questions",
          bookTitle,
          chapterTitle,
          context: title,
        }),
      });
      const data = await res.json();
      if (data.questions) setStarterQuestions(data.questions);
      else setNotice(data.error === "limit" ? "BookieBee has helped enough for today. Try again tomorrow." : "BookieBee could not help just now.");
    } catch (err) {
      console.error("Starter questions error:", err);
      setNotice("BookieBee could not help just now. Check your connection and try again.");
    } finally {
      setAiLoading(false);
    }
  };

  const handleSummarizeThread = async () => {
    setAiLoading(true);
    try {
      const msgs = textToSummarise(messages);
      if (!msgs) return setNotice("There is nothing to sum up yet.");
      const res = await fetch("/api/community/chat/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "summarize", messagesText: msgs, topic: title }),
      });
      const data = await res.json();
      if (data.summary) setAiSummary(data);
      else setNotice(data.error === "limit" ? "BookieBee has helped enough for today. Try again tomorrow." : "BookieBee could not help just now.");
    } catch (err) {
      console.error("Summarize error:", err);
      setNotice("BookieBee could not help just now. Check your connection and try again.");
    } finally {
      setAiLoading(false);
    }
  };

  const handleReport = async (messageId: number) => {
    const reason = prompt("Why are you reporting this message? (e.g. spoilers, spam, harassment)");
    if (!reason) return;
    const { error } = await createClient().rpc("report_content", {
      p_target_type: "message",
      p_target_id: String(messageId),
      p_reason: reason.slice(0, 500),
    });
    setNotice(error ? noticeFor(error) : "Thank you. Your report was sent.");
  };

  return (
    <div className={styles.room}>
      <header className={styles.roomHeader}>
        <div>
          <h2>{title}</h2>
          {subtitle && <p className="muted small">{subtitle}</p>}
        </div>
        <div className={styles.headerActions}>
          <span className={styles.onlineBadge}>
            <span className={styles.greenDot} /> {onlineCount} online
          </span>
          <button
            type="button"
            className="button quiet"
            onClick={handleGetStarterQuestions}
            disabled={aiLoading}
            title="Ask BookieBee for discussion questions"
          >
            <Glyph name="sparkle" size={16} /> Starters
          </button>
          <button
            type="button"
            className="button quiet"
            onClick={handleSummarizeThread}
            disabled={aiLoading || messages.length === 0}
            title="Summarize discussion"
          >
            <Glyph name="cards" size={16} /> Summary
          </button>
        </div>
      </header>

      {aiSummary && (
        <div className={styles.summaryCard}>
          <div className={styles.summaryHead}>
            <h4>
              <Glyph name="sparkle" size={16} /> BookieBee Discussion Summary
            </h4>
            <button type="button" className="link" onClick={() => setAiSummary(null)}>
              Dismiss
            </button>
          </div>
          <p>{aiSummary.summary}</p>
          <ul>
            {aiSummary.keyTakeaways.map((k, i) => (
              <li key={i}>• {k}</li>
            ))}
          </ul>
        </div>
      )}

      {starterQuestions.length > 0 && (
        <div className={styles.startersCard}>
          <div className={styles.summaryHead}>
            <h4>
              <Glyph name="chat" size={16} /> Discussion Starters
            </h4>
            <button type="button" className="link" onClick={() => setStarterQuestions([])}>
              Dismiss
            </button>
          </div>
          <ul>
            {starterQuestions.map((q, i) => (
              <li key={i}>
                <button
                  type="button"
                  className={styles.starterButton}
                  onClick={() => setText(q)}
                >
                  &ldquo;{q}&rdquo;
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {notice && (
        <p className={styles.notice} role="alert">
          {notice} <button type="button" className="link small" onClick={() => setNotice(null)}>Dismiss</button>
        </p>
      )}

      <ChatPolls channelId={channelId} canCreate={canPoll} />

      <div className={styles.messageList}>
        {messages.length === 0 ? (
          <div className={styles.emptyMessages}>
            <Bee outfit="general" size={80} action="dance" />
            {loading ? <p role="status">Opening the chat…</p> : missed ? (
              <p role="alert">We couldn&apos;t load the messages. <button type="button" className="link" onClick={() => void loadMessages()}>Try again</button></p>
            ) : <p>No messages yet. Be the first to start the conversation!</p>}
          </div>
        ) : (
          messages.map((m) => {
            const covered = m.isSpoiler && !revealedSpoilers.has(m.id);
            const quoted = m.replyTo ? messages.find((x) => x.id === m.replyTo) : undefined;

            const mine = (emoji: string) => m.reactions.some((r) => r.emoji === emoji && r.userId === myId);
            const used = EMOJIS.filter((emoji) => m.reactions.some((r) => r.emoji === emoji));
            const open = pop?.id === m.id ? pop.kind : null;

            return (
              <article key={m.id} className={`${styles.message} ${m.isMine ? styles.isMine : ""}`}>
                <span className={styles.avatar}>
                  <Avatar traits={toTraits(m.avatar)} size={36} />
                </span>
                <div className={`${styles.bubbleWrap} ${used.length ? styles.withReactions : ""}`}>
                <div className={styles.bubble}>
                  <div className={styles.messageHead}>
                    <div className={styles.avatarWrap}>
                      <strong>{m.name}</strong>
                      {m.spoilerChapter !== null && <span className={styles.tag}>Chapter {m.spoilerChapter + 1}</span>}
                    </div>
                    {!m.deletedAt && (
                      <span className={styles.popWrap} data-pop>
                        <button
                          type="button"
                          className={styles.iconButton}
                          aria-label={`Options for ${m.name}'s message`}
                          aria-haspopup="menu"
                          aria-expanded={open === "menu"}
                          onClick={() => setPop(open === "menu" ? null : { id: m.id, kind: "menu" })}
                        >
                          ▾
                        </button>
                        {open === "menu" && (
                          <div className={styles.menu} role="menu">
                            <button type="button" role="menuitem" onClick={() => { setReplyTo(m); setPop(null); }}>Reply</button>
                            <button type="button" role="menuitem" onClick={() => handleTranslate(m.id, m.body)}>Translate</button>
                            {m.isMine && <button type="button" role="menuitem" onClick={() => { setEditing({ id: m.id, text: m.body }); setPop(null); }}>Edit</button>}
                            {(m.isMine || canModerate) && <button type="button" role="menuitem" onClick={() => { setPop(null); void handleDelete(m.id); }}>Delete</button>}
                            {!m.isMine && <button type="button" role="menuitem" onClick={() => { setPop(null); void handleReport(m.id); }}>Report</button>}
                            {!m.isMine && <button type="button" role="menuitem" onClick={() => { setPop(null); void handleBlock(m); }}>Block</button>}
                          </div>
                        )}
                      </span>
                    )}
                  </div>

                  {quoted && <blockquote className={styles.quote}>{quoted.name}: {quoted.deletedAt ? "Message deleted" : quoted.body.slice(0, 80)}</blockquote>}

                  {m.isToxic && <p className={styles.hidden}>BookieBee hid this message from the club. Only its writer and club admins can see it.</p>}

                  {editing?.id === m.id ? (
                    <div className={styles.editRow}>
                      <input type="text" value={editing.text} maxLength={2000} onChange={(e) => setEditing({ id: m.id, text: e.target.value })} aria-label="Edit message" />
                      <button type="button" className="button" onClick={handleSaveEdit} disabled={!editing.text.trim()}>Save</button>
                      <button type="button" className="link small" onClick={() => setEditing(null)}>Cancel</button>
                    </div>
                  ) : covered ? (
                    <div className={styles.spoilerCover}>
                      <span>⚠️ Possible spoiler</span>
                      <button type="button" className="button quiet" onClick={() => setRevealedSpoilers((prev) => new Set([...prev, m.id]))}>
                        Reveal
                      </button>
                    </div>
                  ) : (
                    <p className={`${styles.messageBody} ${m.deletedAt ? styles.deleted : ""}`}>{m.body}</p>
                  )}

                  {translations[m.id] && (
                    <div className={styles.translationBox}>
                      <small className="muted">Translation · only you can see this</small>
                      <p>{translations[m.id]}</p>
                      <button
                        type="button"
                        className="link small"
                        onClick={() => setTranslations((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => Number(id) !== m.id)))}
                      >
                        Hide
                      </button>
                    </div>
                  )}

                  <footer className={styles.messageFoot}>
                    <time className="muted small">
                      {new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      {m.editedAt && " · edited"}
                    </time>
                  </footer>
                </div>
                {used.length > 0 && (
                  <div className={styles.reactions}>
                    {used.map((emoji) => {
                      const count = m.reactions.filter((r) => r.emoji === emoji).length;
                      return (
                        <button key={emoji} type="button" className={`${styles.reactBtn} ${mine(emoji) ? styles.active : ""}`} aria-pressed={mine(emoji)} aria-label={`${emoji} ${count}`} onClick={() => handleReact(m, emoji)}>
                          {emoji}{count > 1 && ` ${count}`}
                        </button>
                      );
                    })}
                  </div>
                )}
                </div>
                {!m.deletedAt && (
                  <span className={styles.popWrap} data-pop>
                    <button
                      type="button"
                      className={styles.iconButton}
                      aria-label="React to this message"
                      aria-haspopup="true"
                      aria-expanded={open === "react"}
                      onClick={() => setPop(open === "react" ? null : { id: m.id, kind: "react" })}
                    >
                      <Glyph name="smile" size={20} />
                    </button>
                    {open === "react" && (
                      <div className={styles.picker} role="group" aria-label="Pick a reaction">
                        {EMOJIS.map((emoji) => (
                          <button key={emoji} type="button" className={styles.reactBtn} aria-pressed={mine(emoji)} aria-label={`React ${emoji}`} onClick={() => { setPop(null); void handleReact(m, emoji); }}>
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}
                  </span>
                )}
              </article>
            );
          })
        )}
        <div ref={listEndRef} />
      </div>

      {Object.keys(typing).length > 0 && (
        <p className={styles.typing} role="status" aria-live="polite">
          {Object.values(typing).map((v) => v.name).slice(0, 2).join(" and ")} {Object.keys(typing).length === 1 ? "is" : "are"} typing…
        </p>
      )}

      {replyTo && (
        <div className={styles.replyBanner}>
          <span>
            Replying to <strong>{replyTo.name}</strong>: {replyTo.body.slice(0, 50)}
          </span>
          <button type="button" className="link" onClick={() => setReplyTo(null)}>
            Cancel
          </button>
        </div>
      )}

      {recorder.problem && <p className={styles.notice} role="alert">{recorder.problem}</p>}
      {(recording || recorder.state === "working") && (
        <p className={styles.typing} role="status">{recording ? `Listening. ${recorder.left} seconds left.` : "Writing down what you said…"}</p>
      )}

      <form onSubmit={handleSend} className={styles.composer}>
        <div className={styles.inputRow}>
          <span className={styles.popWrap} data-pop>
            <button
              type="button"
              className={styles.composeButton}
              aria-label="Add an emoji"
              aria-haspopup="true"
              aria-expanded={pop?.id === 0}
              onClick={() => setPop(pop?.id === 0 ? null : { id: 0, kind: "react" })}
            >
              <Glyph name="smile" size={22} />
            </button>
            {pop?.id === 0 && (
              <div className={styles.picker} role="group" aria-label="Pick a reaction">
                {COMPOSER_EMOJIS.map((emoji) => (
                  <button key={emoji} type="button" className={styles.reactBtn} aria-label={`Add ${emoji}`} onClick={() => { setText((prev) => prev + emoji); setPop(null); inputRef.current?.focus(); }}>
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </span>
          <input
            ref={inputRef}
            type="text"
            placeholder="Type your message..."
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              const t = Date.now();
              if (chanRef.current && t - lastTypingSent.current > TYPING_SENT_MS) {
                lastTypingSent.current = t;
                void broadcastTyping(chanRef.current, { userId: meRef.current.id, displayName: meRef.current.name, isTyping: true });
              }
            }}
            disabled={sending}
          />
          <button
            type="button"
            className={`button quiet ${recording ? styles.recording : ""}`}
            onClick={recording ? recorder.stop : () => void recorder.start()}
            disabled={recorder.state === "asking" || recorder.state === "working"}
            title={recording ? "Stop recording" : "Speak your message"}
            aria-label={recording ? "Stop recording" : "Speak your message"}
            aria-pressed={recording}
          >
            <Glyph name="mic" size={18} />
          </button>
          <button type="submit" className="button" disabled={sending || !text.trim()} aria-label="Send message" title="Send">
            <Glyph name="send" size={18} />
          </button>
        </div>
      </form>
    </div>
  );
}
