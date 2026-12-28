"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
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

    try {
      const supabase = createClient();
      // Look up room with this invite code
      const { data, error: fetchError } = await supabase
        .from("reading_rooms")
        .select("id")
        .eq("invite_code", cleanCode)
        .is("closed_at", null)
        .maybeSingle();

      if (fetchError || !data) {
        throw new Error("Invalid or expired invite code.");
      }

      router.push(`/community/rooms/${data.id}?code=${encodeURIComponent(cleanCode)}`);
    } catch (err) {
      setError((err as { message?: string })?.message || "Could not find room.");
      setJoining(false);
    }
  };

  return (
    <form onSubmit={handleJoin} className={styles.bar}>
      <input
        type="text"
        className={styles.input}
        placeholder="Enter 12-char invite code"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        maxLength={32}
      />
      <button type="submit" className="button quiet" disabled={joining || !code.trim()}>
        {joining ? "Finding..." : "Join"} <span aria-hidden="true">→</span>
      </button>
      {error && <span className={styles.error} role="alert">{error}</span>}
    </form>
  );
}
