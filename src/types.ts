/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface User {
  id: string; // Socket ID or session ID
  name: string;
  isHost: boolean;
  isTyping?: boolean;
  joinedAt: number;
}

export interface Track {
  id: string; // Unique queue item ID
  youtubeId: string; // YouTube 11-char ID
  title: string;
  duration: number; // in seconds
  thumbnailUrl: string;
  url: string;
  addedBy: string; // Username
}

export interface PlaybackState {
  playing: boolean;
  currentTime: number; // current time in seconds
  lastUpdated: number; // server timestamp when status changed
  duration: number;
}

export interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  type: 'user' | 'system';
  timestamp: number;
}

export interface Room {
  id: string; // 6-digit room code
  name: string;
  hostId: string;
  users: User[];
  queue: Track[];
  currentTrack: Track | null;
  playback: PlaybackState;
  chat: ChatMessage[];
  isLocked?: boolean;
}

export interface RoomStateUpdate {
  room: Room;
  action?: string;
  message?: string;
}
