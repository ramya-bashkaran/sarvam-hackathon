"use client";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { ChatPoll } from "@/lib/types";
import styles from "./ChatRoom.module.css";

interface Props {
  channelId: string;
  canCreate: boolean;
}

/** The latest polls in a chat, and a form to start one. */
export function ChatPolls({ channelId, canCreate }: Props) {
  const [polls, setPolls] = useState<ChatPoll[]>([]);
  const [making, setMaking] = useState(false);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await createClient().rpc("channel_polls", { p_channel_id: channelId });
    setPolls((data ?? []) as ChatPoll[]);
  }, [channelId]);

  useEffect(() => {
    let active = true;
    createClient()
      .rpc("channel_polls", { p_channel_id: channelId })
      .then(({ data }) => {
        if (active) setPolls((data ?? []) as ChatPoll[]);
      });
    return () => {
      active = false;
    };
  }, [channelId]);

  const vote = async (pollId: string, optionId: string) => {
    const { error: failed } = await createClient().rpc("vote_poll", { p_poll_id: pollId, p_option_id: optionId });
    if (failed) setError("Your vote could not be saved.");
    else load();
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const filled = options.map((o) => o.trim()).filter(Boolean);
    const { error: failed } = await createClient().rpc("create_poll", { p_channel_id: channelId, p_post_id: null, p_question: question, p_options: filled });
    if (failed) {
      setError("The poll could not be made. It needs a question and at least two options.");
      return;
    }
    setError(null);
    setMaking(false);
    setQuestion("");
    setOptions(["", ""]);
    load();
  };

  if (polls.length === 0 && !canCreate) return null;

  return (
    <section className={styles.polls} aria-label="Polls">
      {polls.map((poll) => (
        <div key={poll.id} className={styles.poll}>
          <h4>{poll.question}</h4>
          {poll.options.map((o) => (
            <button key={o.id} type="button" className={`${styles.pollOption} ${poll.myVote === o.id ? styles.chosen : ""}`} aria-pressed={poll.myVote === o.id} onClick={() => vote(poll.id, o.id)}>
              <span>{o.text}</span>
              <span className="muted small">{o.votes}</span>
            </button>
          ))}
          <small className="muted">{poll.totalVotes} {poll.totalVotes === 1 ? "vote" : "votes"}</small>
        </div>
      ))}

      {error && <p role="alert" className="small">{error}</p>}

      {canCreate &&
        (making ? (
          <form className={styles.pollForm} onSubmit={create}>
            <input type="text" value={question} maxLength={300} placeholder="Ask a question" aria-label="Poll question" onChange={(e) => setQuestion(e.target.value)} />
            {options.map((o, i) => (
              <input key={i} type="text" value={o} maxLength={100} placeholder={`Option ${i + 1}`} aria-label={`Option ${i + 1}`} onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))} />
            ))}
            <div className={styles.editRow}>
              {options.length < 6 && (
                <button type="button" className="link small" onClick={() => setOptions([...options, ""])}>Add option</button>
              )}
              <button type="submit" className="button" disabled={!question.trim() || options.filter((o) => o.trim()).length < 2}>Start poll</button>
              <button type="button" className="link small" onClick={() => setMaking(false)}>Cancel</button>
            </div>
          </form>
        ) : (
          <button type="button" className="button quiet" onClick={() => setMaking(true)}>New poll</button>
        ))}
    </section>
  );
}
