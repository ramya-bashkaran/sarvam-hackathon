"use client";
import { useEffect, useState, useRef, useCallback } from "react";
import { Bee } from "@/components/bee/Bee";
import { Glyph } from "@/components/Glyph";
import { createClient } from "@/lib/supabase/client";
import { channelForChat, broadcastTyping, trackPresence, type TypingPayload } from "@/lib/community/realtime";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { ChatMessage as ChatMessageType } from "@/lib/types";
import { ChatPolls } from "./ChatPolls";
import styles from "./ChatRoom.module.css";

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
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessageType | null>(null);
  const [spoilerChapter, setSpoilerChapter] = useState<number | null>(null);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Set<number>>(new Set());
  const [onlineCount, setOnlineCount] = useState(1);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSummary, setAiSummary] = useState<{ summary: string; keyTakeaways: string[] } | null>(null);
  const [starterQuestions, setStarterQuestions] = useState<string[]>([]);
  const [translations, setTranslations] = useState<Record<number, string>>({});
  const [myId, setMyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null);
  const [typing, setTyping] = useState<Record<string, { name: string; at: number }>>({});
  const chanRef = useRef<RealtimeChannel | null>(null);
  const meRef = useRef({ id: "", name: "Reader" });
  const lastTypingSent = useRef(0);

  const listEndRef = useRef<HTMLDivElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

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
    } catch (err) {
      console.error("Failed to load messages:", err);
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
            const { data: profile } = await supabase.from("profiles").select("display_name").eq("id", uid).maybeSingle();
            meRef.current = { id: uid, name: profile?.display_name ?? "Reader" };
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
        p_spoiler_chapter: spoilerChapter,
      });
      if (error) throw error;
      setText("");
      setReplyTo(null);
      setSpoilerChapter(null);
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

  const handleStartRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      alert("Microphone recording is not supported in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };

      recorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        stream.getTracks().forEach((track) => track.stop());

        const formData = new FormData();
        formData.set("audio", audioBlob);
        formData.set("language", "en");

        try {
          const res = await fetch("/api/community/chat/speak", { method: "POST", body: formData });
          const data = await res.json();
          if (data.text) {
            setText((prev) => (prev ? `${prev} ${data.text}` : data.text));
          }
        } catch (err) {
          console.error("Speech transcription failed:", err);
        }
      };

      recorder.start();
      setRecording(true);
    } catch {
      alert("Microphone permission was denied.");
    }
  };

  const handleStopRecording = () => {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
    }
  };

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

  const handleTranslate = async (messageId: number, body: string, targetLang = "ta") => {
    try {
      const res = await fetch("/api/community/chat/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "translate", text: body, targetLang }),
      });
      const data = await res.json();
      if (data.translated) {
        setTranslations((prev) => ({ ...prev, [messageId]: data.translated }));
      }
    } catch (err) {
      console.error("Translate error:", err);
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
    } finally {
      setAiLoading(false);
    }
  };

  const handleSummarizeThread = async () => {
    setAiLoading(true);
    try {
      const msgs = messages.filter((m) => !m.deletedAt).map((m) => `${m.name}: ${m.body}`).join("\n");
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
            <p>No messages yet. Be the first to start the conversation!</p>
          </div>
        ) : (
          messages.map((m) => {
            const covered = m.isSpoiler && !revealedSpoilers.has(m.id);
            const quoted = m.replyTo ? messages.find((x) => x.id === m.replyTo) : undefined;

            return (
              <article key={m.id} className={`${styles.message} ${m.isMine ? styles.isMine : ""}`}>
                <div className={styles.messageHead}>
                  <div className={styles.avatarWrap}>
                    <Bee costume={m.costume} size={28} animated={false} />
                    <strong>{m.name}</strong>
                    {m.spoilerChapter !== null && <span className={styles.tag}>Chapter {m.spoilerChapter + 1}</span>}
                  </div>
                  <time className="muted small">
                    {new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    {m.editedAt && " · edited"}
                  </time>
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
                    <small className="muted">Tamil Translation:</small>
                    <p>{translations[m.id]}</p>
                  </div>
                )}

                {!m.deletedAt && (
                  <footer className={styles.messageFoot}>
                    <div className={styles.reactions}>
                      {EMOJIS.map((emoji) => {
                        const count = m.reactions.filter((r) => r.emoji === emoji).length;
                        const mine = m.reactions.some((r) => r.emoji === emoji && r.userId === myId);
                        return (
                          <button key={emoji} type="button" className={`${styles.reactBtn} ${mine ? styles.active : ""}`} aria-pressed={mine} onClick={() => handleReact(m, emoji)}>
                            {emoji}{count > 0 && ` ${count}`}
                          </button>
                        );
                      })}
                    </div>

                    <div className={styles.actionsRow}>
                      <button type="button" className="link small" onClick={() => setReplyTo(m)}>Reply</button>
                      <button type="button" className="link small" onClick={() => handleTranslate(m.id, m.body, "ta")} title="Translate to Tamil">
                        தமிழ்
                      </button>
                      {m.isMine && <button type="button" className="link small" onClick={() => setEditing({ id: m.id, text: m.body })}>Edit</button>}
                      {(m.isMine || canModerate) && <button type="button" className="link small" onClick={() => handleDelete(m.id)}>Delete</button>}
                      {!m.isMine && <button type="button" className="link small" onClick={() => handleReport(m.id)}>Report</button>}
                      {!m.isMine && <button type="button" className="link small" onClick={() => handleBlock(m)}>Block</button>}
                    </div>
                  </footer>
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

      <form onSubmit={handleSend} className={styles.composer}>
        <div className={styles.inputRow}>
          <input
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
          <input
            type="number"
            min={1}
            max={999}
            className={styles.chapterInput}
            placeholder="Ch."
            aria-label="Chapter this is about, if it gives away the story"
            title="Chapter this is about. Readers who have not reached it will not see it."
            value={spoilerChapter === null ? "" : spoilerChapter + 1}
            onChange={(e) => setSpoilerChapter(e.target.value ? Math.max(0, Number(e.target.value) - 1) : null)}
          />
          <button
            type="button"
            className={`button quiet ${recording ? styles.recording : ""}`}
            onClick={recording ? handleStopRecording : handleStartRecording}
            title={recording ? "Stop recording" : "Speak your message"}
          >
            <Glyph name="orb" size={18} />
          </button>
          <button type="submit" className="button" disabled={sending || !text.trim()}>
            Send
          </button>
        </div>
      </form>
    </div>
  );
}
