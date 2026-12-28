"use client";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

export function channelForChat(channelId: string) {
  return `community:chat:${channelId}`;
}

export function channelForRoom(roomId: string) {
  return `community:room:${roomId}`;
}

export function channelForCompetition(competitionId: string) {
  return `community:compete:${competitionId}`;
}

export interface TypingPayload {
  userId: string;
  displayName: string;
  isTyping: boolean;
}

export function broadcastTyping(channel: RealtimeChannel, payload: TypingPayload) {
  return channel.send({
    type: "broadcast",
    event: "typing",
    payload,
  });
}

export interface PresenceUser {
  userId: string;
  displayName: string;
  costume?: string | null;
  onlineAt: string;
}

export async function trackPresence(channel: RealtimeChannel, user: PresenceUser) {
  return channel.track(user);
}

export function subscribeToMessages(
  supabase: SupabaseClient,
  channelId: string,
  onMessage: (message: Record<string, unknown>) => void
) {
  return supabase
    .channel(channelForChat(channelId))
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "chat_messages",
        filter: `channel_id=eq.${channelId}`,
      },
      (payload) => {
        if (payload.new) {
          onMessage(payload.new as Record<string, unknown>);
        }
      }
    )
    .subscribe();
}
