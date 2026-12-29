"use client";
import type { RealtimeChannel } from "@supabase/supabase-js";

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
