"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { roomMessage } from "@/lib/community/rooms";
import { createClient } from "@/lib/supabase/client";
import styles from "./JoinRoomByCode.module.css";

export function JoinRoomByCode() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toLowerCase();
    if (!cleanCode) return;

    setJoining(true);
    setError(null);

    const { data, error } = await createClient().rpc("join_room_by_code", { p_code: cleanCode });
    if (error) {
      setError(roomMessage(error));
      return setJoining(false);
    }
    router.push(`/community/rooms/${data}`);
  };

  return (
    <form onSubmit={handleJoin} className={styles.bar}>
      <input
        type="text"
        className={styles.input}
        placeholder="Room code"
        aria-label="Room code"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        maxLength={32}
      />
      <button type="submit" className="button quiet" disabled={joining || !code.trim()}>
        {joining ? "Finding…" : "Join"} <span aria-hidden="true">→</span>
      </button>
      {error && <span className={styles.error} role="alert">{error}</span>}
    </form>
  );
}
