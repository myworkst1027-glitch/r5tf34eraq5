/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from 'express';
import { createServer } from 'http';
import { Server, Socket } from 'socket.io';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { Room, User, Track, ChatMessage } from './src/types.js';
import { initFirebase, dbSaveRoom, dbGetRoom, dbDeleteRoom, dbGetAllRooms, dbSaveHistory, dbGetHistory, isFirebaseEnabled } from './src/db/firebase-service.js';

const getDirname = () => {
  if (typeof __dirname !== 'undefined') {
    return __dirname;
  }
  const metaUrl = (import.meta as any).url;
  return path.dirname(fileURLToPath(metaUrl));
};
const currentDirname = getDirname();

const app = express();
const httpServer = createServer(app);

// Allowed frontend origin(s) for CORS. Set FRONTEND_URL (comma-separated for
// multiple) to your Netlify domain in production, e.g.
// FRONTEND_URL=https://lizon-audio-room.netlify.app
// If unset, all origins are allowed (fine for public rooms with no cookies/auth).
const allowedOrigins = process.env.FRONTEND_URL
  ? process.env.FRONTEND_URL.split(',').map((o) => o.trim())
  : '*';

// Configure Socket.IO with CORS support for client connections
const io = new Server(httpServer, {
  cors: {
    origin: allowedOrigins,
    methods: ['GET', 'POST'],
  }
});

const PORT = Number(process.env.PORT) || 3000;

// In-memory room storage. 
// Fully persistent for the duration of the server's lifecycle, matching dev constraints.
const rooms: Map<string, Room> = new Map();

function saveRoomState(roomId: string, room: Room) {
  dbSaveRoom(roomId, room).catch(err => {
    console.error('Error saving room state to Firebase:', err);
  });
}

// Generate a unique 6-digit numeric room code
function generateRoomCode(): string {
  let code = '';
  do {
    code = Math.floor(100000 + Math.random() * 900000).toString();
  } while (rooms.has(code));
  return code;
}

// Regex to extract YouTube Video ID robustly
function extractYoutubeId(url: string): string | null {
  const trimmed = url.trim();
  // If it is already a plain 11-character YouTube ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }
  // Standard, Embed, Shorts, Music, mobile share links
  const regExp = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/;
  const match = trimmed.match(regExp);
  return match ? match[1] : null;
}

// Fetch metadata from YouTube oEmbed (Free, no API key required)
async function fetchYoutubeMetadata(youtubeId: string): Promise<{ title: string; thumbnailUrl: string }> {
  try {
    const response = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${youtubeId}&format=json`);
    if (response.ok) {
      const data = await response.json();
      return {
        title: data.title || 'Unknown Track',
        thumbnailUrl: `https://img.youtube.com/vi/${youtubeId}/mqdefault.jpg`,
      };
    }
  } catch (error) {
    console.error('Error fetching YouTube oEmbed:', error);
  }
  // Fallback if metadata fetch fails
  return {
    title: 'YouTube Audio Track',
    thumbnailUrl: `https://img.youtube.com/vi/${youtubeId}/mqdefault.jpg`,
  };
}

// REST API Middleware & Routes
app.use(express.json());

// Enable CORS for REST routes
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (allowedOrigins === '*') {
    res.header('Access-Control-Allow-Origin', '*');
  } else if (origin && allowedOrigins.includes(origin)) {
    res.header('Access-Control-Allow-Origin', origin);
    res.header('Vary', 'Origin');
  }
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

// GET /api/firebase-config - Dynamic public firebase configuration
app.get('/api/firebase-config', (req, res) => {
  res.json({
    apiKey: process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY || '',
    authDomain: process.env.FIREBASE_AUTH_DOMAIN || process.env.VITE_FIREBASE_AUTH_DOMAIN || '',
    databaseURL: process.env.FIREBASE_DATABASE_URL || process.env.VITE_FIREBASE_DATABASE_URL || '',
    projectId: process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '',
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || process.env.VITE_FIREBASE_STORAGE_BUCKET || '',
    messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || process.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
    appId: process.env.FIREBASE_APP_ID || process.env.VITE_FIREBASE_APP_ID || '',
    enabled: isFirebaseEnabled(),
  });
});

// GET /api/history - Retrieve permanent music history from database
app.get('/api/history', async (req, res) => {
  try {
    const history = await dbGetHistory();
    res.json(history);
  } catch (err) {
    console.error('Error in GET /api/history:', err);
    res.status(500).json({ error: 'Failed to retrieve history.' });
  }
});

// GET /api/rooms - Get public statistics (count of active rooms and listeners)
app.get('/api/stats', (req, res) => {
  let totalListeners = 0;
  rooms.forEach(room => {
    totalListeners += room.users.length;
  });
  res.json({
    activeRooms: rooms.size,
    totalListeners,
  });
});

// GET /api/rooms/:id/validate - Fast validation of a room code
app.get('/api/rooms/:id/validate', (req, res) => {
  const { id } = req.params;
  const room = rooms.get(id);
  if (!room) {
    res.status(404).json({ valid: false, message: 'Room not found.' });
    return;
  }
  if (room.isLocked) {
    res.status(403).json({ valid: false, message: 'This room is private and locked.' });
    return;
  }
  res.json({ valid: true, name: room.name });
});

// GET /api/youtube-info - Helper endpoint for clients to get YouTube titles safely
app.get('/api/youtube-info', async (req, res) => {
  const { url } = req.query;
  if (!url || typeof url !== 'string') {
    res.status(400).json({ error: 'Missing URL parameter' });
    return;
  }

  const youtubeId = extractYoutubeId(url);
  if (!youtubeId) {
    res.status(400).json({ error: 'Invalid YouTube URL' });
    return;
  }

  const metadata = await fetchYoutubeMetadata(youtubeId);
  res.json({ youtubeId, ...metadata });
});

// Socket.IO Communication Handler
io.on('connection', (socket: Socket) => {
  let currentRoomId: string | null = null;
  let currentUser: User | null = null;

  console.log(`Socket connected: ${socket.id}`);

  // 1. Create a room
  socket.on('create_room', async ({ roomName, username, initialTrackUrl }: { roomName: string; username: string; initialTrackUrl?: string }) => {
    try {
      const roomId = generateRoomCode();
      const host: User = {
        id: socket.id,
        name: username || 'Anonymous Host',
        isHost: true,
        joinedAt: Date.now(),
      };

      const newRoom: Room = {
        id: roomId,
        name: roomName || `Room ${roomId}`,
        hostId: socket.id,
        users: [host],
        queue: [],
        currentTrack: null,
        playback: {
          playing: false,
          currentTime: 0,
          lastUpdated: Date.now(),
          duration: 0,
        },
        chat: [
          {
            id: `sys-${Date.now()}`,
            sender: 'System',
            text: `Welcome to ${roomName || `Room ${roomId}`}! Created by ${host.name}.`,
            type: 'system',
            timestamp: Date.now(),
          }
        ],
        isLocked: false,
      };

      if (initialTrackUrl) {
        const youtubeId = extractYoutubeId(initialTrackUrl);
        if (youtubeId) {
          const metadata = await fetchYoutubeMetadata(youtubeId);
          const newTrack: Track = {
            id: `track-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            youtubeId,
            title: metadata.title,
            duration: 0,
            thumbnailUrl: metadata.thumbnailUrl,
            url: initialTrackUrl,
            addedBy: username || 'Anonymous Host',
          };
          newRoom.currentTrack = newTrack;
          newRoom.playback = {
            playing: true,
            currentTime: 0,
            lastUpdated: Date.now(),
            duration: 0,
          };
          dbSaveHistory(newTrack, username || 'Anonymous Host').catch(console.error);
        }
      }

      rooms.set(roomId, newRoom);
      currentRoomId = roomId;
      currentUser = host;

      socket.join(roomId);
      socket.emit('room_created', { roomId, room: newRoom });
      saveRoomState(roomId, newRoom);
      
      // Update global listener stats to everyone
      broadcastGlobalStats();
    } catch (err) {
      console.error('Error creating room:', err);
      socket.emit('error', { message: 'Failed to create room.' });
    }
  });

  // 2. Join a room
  socket.on('join_room', ({ roomId, username }: { roomId: string; username: string }) => {
    try {
      const room = rooms.get(roomId);
      if (!room) {
        socket.emit('error', { message: 'Room not found.' });
        return;
      }

      if (room.isLocked) {
        socket.emit('error', { message: 'Room is locked.' });
        return;
      }

      const participant: User = {
        id: socket.id,
        name: username || `Guest-${Math.floor(1000 + Math.random() * 9000)}`,
        isHost: false,
        joinedAt: Date.now(),
      };

      room.users.push(participant);
      currentRoomId = roomId;
      currentUser = participant;

      // Add system message
      const systemMsg: ChatMessage = {
        id: `sys-${Date.now()}`,
        sender: 'System',
        text: `${participant.name} joined the audio room.`,
        type: 'system',
        timestamp: Date.now(),
      };
      room.chat.push(systemMsg);

      socket.join(roomId);
      
      // Send the current room state back to the newly joined client
      socket.emit('room_joined', { room });

      // Notify other room members
      socket.to(roomId).emit('user_joined', { 
        user: participant,
        message: `${participant.name} joined.`,
        roomState: room
      });

      saveRoomState(roomId, room);
      broadcastGlobalStats();
    } catch (err) {
      console.error('Error joining room:', err);
      socket.emit('error', { message: 'Failed to join room.' });
    }
  });

  // 3. Playback Synchronization Actions (Host only)
  socket.on('playback_control', (data: { playing: boolean; currentTime: number; duration?: number }) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;

    // Strict validation: Only room host can issue playback controls
    if (room.hostId !== socket.id) {
      socket.emit('error', { message: 'Only the host can control playback.' });
      return;
    }

    room.playback.playing = data.playing;
    room.playback.currentTime = data.currentTime;
    room.playback.lastUpdated = Date.now();
    if (typeof data.duration === 'number') {
      room.playback.duration = data.duration;
    }

    // Broadcast updated playback status to everyone else in the room
    socket.to(currentRoomId).emit('playback_updated', {
      playback: room.playback,
      senderId: socket.id
    });

    // Post a temporary system status message if desired
    const actionStr = data.playing ? 'resumed' : 'paused';
    const sysMsg: ChatMessage = {
      id: `sys-${Date.now()}`,
      sender: 'System',
      text: `Host ${actionStr} playback at ${formatTime(data.currentTime)}.`,
      type: 'system',
      timestamp: Date.now(),
    };
    room.chat.push(sysMsg);
    io.to(currentRoomId).emit('chat_message', sysMsg);
    saveRoomState(currentRoomId, room);
  });

  // 4. Regular Sync Tick (Host emits this every few seconds to keep clocks in sync)
  socket.on('playback_tick', (data: { currentTime: number; playing: boolean }) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || room.hostId !== socket.id) return;

    room.playback.currentTime = data.currentTime;
    room.playback.playing = data.playing;
    room.playback.lastUpdated = Date.now();

    socket.to(currentRoomId).emit('sync_tick', {
      currentTime: data.currentTime,
      playing: data.playing,
      lastUpdated: room.playback.lastUpdated
    });
  });

  // 5. Client requests full state sync (useful on reconnect or player ready)
  socket.on('request_sync', () => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;
    socket.emit('sync_state', { room });
  });

  // 6. Track duration becomes known (Host updates the empty metadata)
  socket.on('update_track_duration', ({ trackId, duration }: { trackId: string; duration: number }) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;

    if (room.currentTrack && room.currentTrack.id === trackId) {
      room.currentTrack.duration = duration;
      room.playback.duration = duration;
    }
    
    // Also update in queue if present
    const trackInQueue = room.queue.find(t => t.id === trackId);
    if (trackInQueue) {
      trackInQueue.duration = duration;
    }

    io.to(currentRoomId).emit('room_state_updated', { room });
    saveRoomState(currentRoomId, room);
  });

  // 7. Add Track to Queue
  socket.on('add_track', async ({ url }: { url: string }) => {
    if (!currentRoomId || !currentUser) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;

    const youtubeId = extractYoutubeId(url);
    if (!youtubeId) {
      socket.emit('error', { message: 'Invalid YouTube URL' });
      return;
    }

    const metadata = await fetchYoutubeMetadata(youtubeId);
    const newTrack: Track = {
      id: `track-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      youtubeId,
      title: metadata.title,
      duration: 0, // initially 0, will be updated by host player once loaded
      thumbnailUrl: metadata.thumbnailUrl,
      url,
      addedBy: currentUser.name,
    };

    if (!room.currentTrack) {
      // If nothing is playing, play immediately
      room.currentTrack = newTrack;
      room.playback = {
        playing: true,
        currentTime: 0,
        lastUpdated: Date.now(),
        duration: 0,
      };

      const sysMsg: ChatMessage = {
        id: `sys-${Date.now()}`,
        sender: 'System',
        text: `Now playing: ${newTrack.title} (Added by ${currentUser.name})`,
        type: 'system',
        timestamp: Date.now(),
      };
      room.chat.push(sysMsg);
      io.to(currentRoomId).emit('chat_message', sysMsg);
    } else {
      // Otherwise, queue it up
      room.queue.push(newTrack);
      const sysMsg: ChatMessage = {
        id: `sys-${Date.now()}`,
        sender: 'System',
        text: `Added to queue: ${newTrack.title} (Added by ${currentUser.name})`,
        type: 'system',
        timestamp: Date.now(),
      };
      room.chat.push(sysMsg);
      io.to(currentRoomId).emit('chat_message', sysMsg);
    }

    dbSaveHistory(newTrack, currentUser.name).catch(console.error);
    io.to(currentRoomId).emit('room_state_updated', { room });
    saveRoomState(currentRoomId, room);
  });

  // 8. Skip Track (Host or Vote skip - currently host authorized)
  socket.on('skip_track', () => {
    if (!currentRoomId || !currentUser) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;

    // Validation: Only room host can skip
    if (room.hostId !== socket.id) {
      socket.emit('error', { message: 'Only the host can skip tracks.' });
      return;
    }

    const skippedTrack = room.currentTrack;
    if (room.queue.length > 0) {
      const nextTrack = room.queue.shift()!;
      room.currentTrack = nextTrack;
      room.playback = {
        playing: true,
        currentTime: 0,
        lastUpdated: Date.now(),
        duration: nextTrack.duration || 0,
      };

      const sysMsg: ChatMessage = {
        id: `sys-${Date.now()}`,
        sender: 'System',
        text: `Skipped! Now playing: ${nextTrack.title}`,
        type: 'system',
        timestamp: Date.now(),
      };
      room.chat.push(sysMsg);
      io.to(currentRoomId).emit('chat_message', sysMsg);
      dbSaveHistory(nextTrack, nextTrack.addedBy).catch(console.error);
    } else {
      room.currentTrack = null;
      room.playback = {
        playing: false,
        currentTime: 0,
        lastUpdated: Date.now(),
        duration: 0,
      };

      const sysMsg: ChatMessage = {
        id: `sys-${Date.now()}`,
        sender: 'System',
        text: `Skipped! The playlist is now empty.`,
        type: 'system',
        timestamp: Date.now(),
      };
      room.chat.push(sysMsg);
      io.to(currentRoomId).emit('chat_message', sysMsg);
    }

    io.to(currentRoomId).emit('room_state_updated', { room });
    saveRoomState(currentRoomId, room);
  });

  // 9. Remove Track from Queue
  socket.on('remove_queue_track', ({ trackId }: { trackId: string }) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;

    const trackIndex = room.queue.findIndex(t => t.id === trackId);
    if (trackIndex !== -1) {
      const track = room.queue[trackIndex];
      room.queue.splice(trackIndex, 1);

      const sysMsg: ChatMessage = {
        id: `sys-${Date.now()}`,
        sender: 'System',
        text: `Removed from queue: ${track.title}`,
        type: 'system',
        timestamp: Date.now(),
      };
      room.chat.push(sysMsg);
      io.to(currentRoomId).emit('chat_message', sysMsg);
      io.to(currentRoomId).emit('room_state_updated', { room });
      saveRoomState(currentRoomId, room);
    }
  });

  // 10. Clear the entire queue (Host only)
  socket.on('clear_queue', () => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || room.hostId !== socket.id) return;

    room.queue = [];
    const sysMsg: ChatMessage = {
      id: `sys-${Date.now()}`,
      sender: 'System',
      text: `Queue cleared by host.`,
      type: 'system',
      timestamp: Date.now(),
    };
    room.chat.push(sysMsg);
    io.to(currentRoomId).emit('chat_message', sysMsg);
    io.to(currentRoomId).emit('room_state_updated', { room });
    saveRoomState(currentRoomId, room);
  });

  // 11. Reorder queue (Host only)
  socket.on('reorder_queue', ({ newQueue }: { newQueue: Track[] }) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || room.hostId !== socket.id) return;

    room.queue = newQueue;
    io.to(currentRoomId).emit('room_state_updated', { room });
    saveRoomState(currentRoomId, room);
  });

  // 12. Room Custom Settings (Host only - e.g. toggle Room lock)
  socket.on('update_room_settings', ({ isLocked }: { isLocked: boolean }) => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room || room.hostId !== socket.id) return;

    room.isLocked = isLocked;
    const sysMsg: ChatMessage = {
      id: `sys-${Date.now()}`,
      sender: 'System',
      text: `Room settings updated: Room is now ${isLocked ? 'LOCKED/PRIVATE' : 'OPEN/PUBLIC'}.`,
      type: 'system',
      timestamp: Date.now(),
    };
    room.chat.push(sysMsg);
    io.to(currentRoomId).emit('chat_message', sysMsg);
    io.to(currentRoomId).emit('room_state_updated', { room });
    saveRoomState(currentRoomId, room);
  });

  // 13. Chat Messages
  socket.on('send_chat_message', ({ text }: { text: string }) => {
    if (!currentRoomId || !currentUser) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;

    // Sanitize message content slightly to prevent simple span attacks
    const sanitizedText = text.trim().substring(0, 500);
    if (!sanitizedText) return;

    const chatMsg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      sender: currentUser.name,
      text: sanitizedText,
      type: 'user',
      timestamp: Date.now(),
    };

    room.chat.push(chatMsg);
    // Limit chat log to last 150 messages in memory to save storage
    if (room.chat.length > 150) {
      room.chat = room.chat.slice(-150);
    }

    io.to(currentRoomId).emit('chat_message', chatMsg);
    saveRoomState(currentRoomId, room);
  });

  // 14. Typing Status Indicators
  socket.on('typing_status', ({ isTyping }: { isTyping: boolean }) => {
    if (!currentRoomId || !currentUser) return;
    socket.to(currentRoomId).emit('user_typing', {
      userId: socket.id,
      name: currentUser.name,
      isTyping,
    });
  });

  // 15. Leave Room
  socket.on('leave_room', () => {
    handleUserDisconnect();
  });

  // 16. Socket disconnect
  socket.on('disconnect', () => {
    console.log(`Socket disconnected: ${socket.id}`);
    handleUserDisconnect();
  });

  // Common cleanup logic when user leaves or socket disconnects
  function handleUserDisconnect() {
    if (!currentRoomId || !currentUser) return;

    const room = rooms.get(currentRoomId);
    if (room) {
      // Remove user from the list
      room.users = room.users.filter(u => u.id !== socket.id);

      const sysMsg: ChatMessage = {
        id: `sys-${Date.now()}`,
        sender: 'System',
        text: `${currentUser.name} left the room.`,
        type: 'system',
        timestamp: Date.now(),
      };
      room.chat.push(sysMsg);

      if (room.users.length === 0) {
        // If room is empty, delete it after a small buffer to handle brief reconnects
        setTimeout(() => {
          const freshRoom = rooms.get(currentRoomId!);
          if (freshRoom && freshRoom.users.length === 0) {
            rooms.delete(currentRoomId!);
            dbDeleteRoom(currentRoomId!).catch(console.error);
            console.log(`Room ${currentRoomId} deleted due to inactivity.`);
            broadcastGlobalStats();
          }
        }, 15000); // 15 seconds grace period
      } else {
        // If the disconnected user was the host, assign a new host!
        if (room.hostId === socket.id) {
          const oldestMember = room.users[0]; // first user in the array is now the oldest
          oldestMember.isHost = true;
          room.hostId = oldestMember.id;

          const hostMsg: ChatMessage = {
            id: `sys-host-${Date.now()}`,
            sender: 'System',
            text: `${oldestMember.name} has been promoted to Host.`,
            type: 'system',
            timestamp: Date.now(),
          };
          room.chat.push(hostMsg);
          io.to(currentRoomId).emit('chat_message', hostMsg);
        }

        // Notify remaining members
        io.to(currentRoomId).emit('user_left', {
          userId: socket.id,
          name: currentUser.name,
          message: `${currentUser.name} left.`,
          roomState: room
        });
        saveRoomState(currentRoomId, room);
      }
    }

    socket.leave(currentRoomId);
    currentRoomId = null;
    currentUser = null;

    broadcastGlobalStats();
  }
});

// Helper to update the global user count stats on all landing pages
function broadcastGlobalStats() {
  let totalListeners = 0;
  rooms.forEach(room => {
    totalListeners += room.users.length;
  });
  io.emit('global_stats', {
    activeRooms: rooms.size,
    totalListeners,
  });
}

// Format duration helper (sec -> m:ss)
function formatTime(seconds: number): string {
  if (isNaN(seconds)) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

// Server serving Frontend bundles:
async function startServer() {
  initFirebase();
  try {
    const savedRooms = await dbGetAllRooms();
    savedRooms.forEach(r => {
      rooms.set(r.id, r);
    });
    console.log(`📦 Loaded ${savedRooms.length} active rooms from Firebase database.`);
  } catch (err) {
    console.error('Failed to pre-load rooms from Firebase:', err);
  }

  if (process.env.NODE_ENV !== 'production') {
    // Dynamically imported so 'vite' (a devDependency) never has to be
    // present in a production install, e.g. a lean backend-only deploy to Fly.io.
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    // In a split deployment (frontend on Netlify, backend on Fly.io) the
    // backend container never runs `vite build`, so dist/ won't exist here.
    // Skip static file serving gracefully instead of crashing.
    if (fs.existsSync(path.join(distPath, 'index.html'))) {
      app.use(express.static(distPath));
      // Serve Single Page App index.html on all wildcards
      app.get('*', (req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    } else {
      console.log('ℹ️  No frontend build found next to the server — running as an API/Socket.IO-only backend.');
      app.get('/', (req, res) => {
        res.json({ status: 'ok', service: 'Lizon Audio Room backend', message: 'Socket.IO + REST API is running.' });
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Lizon Audio Room Server is running at http://localhost:${PORT}`);
  });
}

startServer();
