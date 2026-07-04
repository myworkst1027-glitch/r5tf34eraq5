/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Play, Pause, SkipForward, Volume2, Users, ListMusic, Copy, Check, LogOut, 
  Settings, Lock, Unlock, Link, Video, VideoOff, Plus, Trash2, Radio, Sparkles,
  Search, X, Clock, Music, RefreshCw, ChevronRight
} from 'lucide-react';
import { Socket } from 'socket.io-client';
import { Room, User, Track, ChatMessage } from '../types.js';
import ChatSection from './ChatSection.js';
import { apiUrl } from '../config.js';

interface AudioRoomProps {
  room: Room;
  socket: Socket;
  currentUser: User;
  onLeaveRoom: () => void;
}

// Global declaration for YouTube Player API
declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: (() => void) | undefined;
  }
}

// Helper to extract YouTube ID robustly on client
function extractYoutubeId(url: string): string | null {
  const trimmed = url.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }
  const regExp = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/;
  const match = trimmed.match(regExp);
  return match ? match[1] : null;
}

export default function AudioRoom({ room: initialRoom, socket, currentUser, onLeaveRoom }: AudioRoomProps) {
  const [room, setRoom] = useState<Room>(initialRoom);
  const [activeTab, setActiveTab] = useState<'queue' | 'members'>('queue');
  const [copiedId, setCopiedId] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [ytUrl, setYtUrl] = useState('');
  const [localVolume, setLocalVolume] = useState(70);
  const [showVideoMonitor, setShowVideoMonitor] = useState(true);
  const [inputError, setInputError] = useState<string | null>(null);
  const [playerError, setPlayerError] = useState<string | null>(null);

  // Chat and presence states
  const [chat, setChat] = useState<ChatMessage[]>(initialRoom.chat);
  const [typingUsers, setTypingUsers] = useState<{ [key: string]: string }>({});

  // History modal states inside active room
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [historyItems, setHistoryItems] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  const fetchHistory = async () => {
    setIsLoadingHistory(true);
    try {
      const res = await fetch(apiUrl('/api/history'));
      if (res.ok) {
        const data = await res.json();
        setHistoryItems(data);
      }
    } catch (err) {
      console.error('Failed to fetch history:', err);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  const handleOpenHistory = () => {
    setShowHistoryModal(true);
    fetchHistory();
  };

  const handleSelectHistoryTrack = (track: any) => {
    socket.emit('add_track', { url: `https://www.youtube.com/watch?v=${track.youtubeId}` });
    setShowHistoryModal(false);
  };

  const filteredHistory = historyItems.filter(item => 
    item.title?.toLowerCase().includes(searchQuery.toLowerCase()) || 
    item.addedBy?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // YouTube player references
  const playerRef = useRef<any>(null);
  const playerContainerId = 'yt-player-iframe';
  const progressIntervalRef = useRef<NodeJS.Timeout | null>(null);
  
  // Real-time synchronization flags
  const isApplyingRemoteChange = useRef(false);
  const [playbackTime, setPlaybackTime] = useState(0);
  const [playbackDuration, setPlaybackDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // Sync anchor: the last known authoritative (currentTime, playing) pair,
  // paired with THIS DEVICE's own clock reading at the moment it was received.
  // Elapsed time is always computed using this device's own Date.now() against
  // itself — never against a timestamp from another machine. This avoids drift
  // caused by two phones having slightly different system clocks.
  const syncAnchorRef = useRef<{ time: number; playing: boolean; receivedAt: number }>({
    time: 0,
    playing: false,
    receivedAt: Date.now(),
  });
  const previousTrackIdRef = useRef<string | null>(initialRoom.currentTrack?.id ?? null);

  const getExpectedTime = () => {
    const { time, playing, receivedAt } = syncAnchorRef.current;
    const elapsed = playing ? (Date.now() - receivedAt) / 1000 : 0;
    return time + elapsed;
  };

  // Apply an authoritative playback state to the local YouTube player.
  // `forceSeek`: always correct position (used for discrete actions like
  // play/pause/skip). Otherwise only correct if drift exceeds `threshold`
  // seconds (used for the frequent background sync ticks).
  const applyPlaybackState = (currentTime: number, playing: boolean, opts?: { forceSeek?: boolean; threshold?: number }) => {
    const threshold = opts?.threshold ?? 1.0;
    syncAnchorRef.current = { time: currentTime, playing, receivedAt: Date.now() };
    setIsPlaying(playing);
    setPlaybackTime(currentTime);

    if (!playerRef.current || typeof playerRef.current.getPlayerState !== 'function') return;
    const playerState = playerRef.current.getPlayerState();

    // Don't fight the player while it's buffering (state 3) — seeking mid-buffer
    // tends to trigger another buffer and makes drift worse, not better.
    if (playerState === 3 && !opts?.forceSeek) return;

    if (playing && playerState !== 1) {
      isApplyingRemoteChange.current = true;
      playerRef.current.playVideo();
    } else if (!playing && playerState === 1) {
      isApplyingRemoteChange.current = true;
      playerRef.current.pauseVideo();
    }

    const localTime = playerRef.current.getCurrentTime();
    if (opts?.forceSeek || Math.abs(localTime - currentTime) > threshold) {
      isApplyingRemoteChange.current = true;
      playerRef.current.seekTo(currentTime, true);
    }
  };

  // 1. Sync React room state with incoming socket updates
  useEffect(() => {
    setRoom(initialRoom);
    setChat(initialRoom.chat);
    setIsPlaying(initialRoom.playback.playing);
    setPlaybackDuration(initialRoom.playback.duration || 0);
    // Seed the client-anchored sync state (see syncAnchorRef above) so the
    // very first player load has an accurate starting position.
    syncAnchorRef.current = {
      time: initialRoom.playback.currentTime,
      playing: initialRoom.playback.playing,
      receivedAt: Date.now(),
    };
    previousTrackIdRef.current = initialRoom.currentTrack?.id ?? null;
  }, [initialRoom]);

  useEffect(() => {
    // A: Room updated event
    socket.on('room_state_updated', ({ room: updatedRoom }: { room: Room }) => {
      setRoom(updatedRoom);

      // Update local state metrics
      if (updatedRoom.currentTrack) {
        setPlaybackDuration(updatedRoom.playback.duration || 0);
      } else {
        setPlaybackTime(0);
        setPlaybackDuration(0);
      }

      // Apply track synchronization safely.
      // Force a seek only when the track actually changed (skip/new track);
      // for other room updates (queue edits, settings, etc.) just gently
      // correct drift so listeners don't hear an audible jump every time.
      const trackChanged = (updatedRoom.currentTrack?.id ?? null) !== previousTrackIdRef.current;
      previousTrackIdRef.current = updatedRoom.currentTrack?.id ?? null;

      if (!currentUser.isHost) {
        applyPlaybackState(updatedRoom.playback.currentTime, updatedRoom.playback.playing, {
          forceSeek: trackChanged,
          threshold: trackChanged ? 0 : 1.0,
        });
      } else {
        setIsPlaying(updatedRoom.playback.playing);
      }
    });

    // B: Incoming chat messages
    socket.on('chat_message', (msg: ChatMessage) => {
      setChat((prev) => [...prev, msg].slice(-150));
    });

    // C: Typing indicator broadcasts
    socket.on('user_typing', ({ userId, name, isTyping }: { userId: string; name: string; isTyping: boolean }) => {
      setTypingUsers((prev) => {
        const next = { ...prev };
        if (isTyping) {
          next[userId] = name;
        } else {
          delete next[userId];
        }
        return next;
      });
    });

    // D: Sync tick (frequent clock adjust emitted by host)
    socket.on('sync_tick', (data: { currentTime: number; playing: boolean; lastUpdated: number }) => {
      if (currentUser.isHost) return; // Host ignores own sync ticks
      // Tighter correction: 0.4s tolerance instead of 1s, now that ticks
      // arrive twice as often — keeps devices closer together without
      // constantly re-seeking on tiny jitter.
      applyPlaybackState(data.currentTime, data.playing, { threshold: 0.4 });
    });

    // E: Playback update (sudden actions like pause/resume/seek)
    socket.on('playback_updated', ({ playback }: { playback: Room['playback'] }) => {
      if (currentUser.isHost) return;
      // Discrete host action (play/pause/seek) → always snap to it exactly.
      applyPlaybackState(playback.currentTime, playback.playing, { forceSeek: true });
    });

    return () => {
      socket.off('room_state_updated');
      socket.off('chat_message');
      socket.off('user_typing');
      socket.off('sync_tick');
      socket.off('playback_updated');
    };
  }, [socket, currentUser.isHost]);

  // 2. Load YouTube API and construct the Player
  useEffect(() => {
    // Reset player error when a new track starts
    setPlayerError(null);

    // Inject YouTube API Script
    if (!window.YT) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      const firstScriptTag = document.getElementsByTagName('script')[0];
      if (firstScriptTag && firstScriptTag.parentNode) {
        firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
      }
    }

    // Set callback or initialize if already loaded
    if (window.YT && window.YT.Player) {
      initYoutubePlayer();
    } else {
      window.onYouTubeIframeAPIReady = () => {
        initYoutubePlayer();
      };
    }

    // Periodic local playhead timer tick (for the UI seekbar)
    progressIntervalRef.current = setInterval(() => {
      if (playerRef.current && typeof playerRef.current.getCurrentTime === 'function') {
        const currTime = playerRef.current.getCurrentTime();
        setPlaybackTime(currTime);

        // Host handles updating the official duration once it loads
        if (currentUser.isHost && playerRef.current.getDuration) {
          const dur = playerRef.current.getDuration();
          if (dur > 0 && dur !== playbackDuration) {
            setPlaybackDuration(dur);
            socket.emit('update_track_duration', { trackId: room.currentTrack?.id, duration: dur });
          }
        }

        // Host continuously reports playhead position to synchronize other listeners
        if (currentUser.isHost && isPlaying) {
          socket.emit('playback_tick', {
            currentTime: currTime,
            playing: isPlaying,
          });
        }
      }
    }, 500);

    return () => {
      if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch (e) {
          console.error(e);
        }
      }
    };
  }, [room.currentTrack?.id, currentUser.isHost, isPlaying]);

  // Initialize player instance
  const initYoutubePlayer = () => {
    const videoId = room.currentTrack?.youtubeId || '';
    
    // Cleanup if player exists
    if (playerRef.current) {
      try {
        playerRef.current.destroy();
      } catch (err) {
        console.error(err);
      }
    }

    playerRef.current = new window.YT.Player(playerContainerId, {
      height: '100%',
      width: '100%',
      videoId: videoId,
      playerVars: {
        autoplay: room.playback.playing ? 1 : 0,
        controls: currentUser.isHost ? 1 : 0, // only host has native iframe controls
        disablekb: 1,
        fs: 0,
        modestbranding: 1,
        rel: 0,
        origin: window.location.origin,
      },
      events: {
        onReady: onPlayerReady,
        onStateChange: onPlayerStateChange,
        onError: onPlayerError,
      },
    });
  };

  const onPlayerError = (event: any) => {
    const errorCode = event.data;
    console.error('YouTube Player Error Code:', errorCode);
    
    let errorMsg = 'An error occurred while loading this video.';
    if (errorCode === 2) {
      errorMsg = 'Invalid YouTube video ID or link.';
    } else if (errorCode === 5) {
      errorMsg = 'The requested content cannot be played in an HTML5 player.';
    } else if (errorCode === 100) {
      errorMsg = 'This YouTube video was not found (it might be private, deleted, or incorrect).';
    } else if (errorCode === 101 || errorCode === 150) {
      errorMsg = 'Playback on other websites has been disabled by the video owner.';
    }
    
    setPlayerError(errorMsg);
  };

  const onPlayerReady = (event: any) => {
    event.target.setVolume(localVolume);

    // Sync newly loaded track position using our own clock-anchored estimate
    // (never a raw diff against another machine's timestamp).
    if (room.currentTrack) {
      const expectedTime = getExpectedTime();

      isApplyingRemoteChange.current = true;
      event.target.seekTo(expectedTime, true);

      if (syncAnchorRef.current.playing) {
        event.target.playVideo();
      } else {
        event.target.pauseVideo();
      }
    }
  };

  const onPlayerStateChange = (event: any) => {
    // State codes: -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
    const playerState = event.data;

    // A: Prevent recursive command feedback loops
    if (isApplyingRemoteChange.current) {
      isApplyingRemoteChange.current = false;
      return;
    }

    // B: Auto play next song when current finishes (Authoritative for Host)
    if (playerState === 0 && currentUser.isHost) {
      socket.emit('skip_track');
      return;
    }

    // C: Sync play/pause actions (Only Host can control room state)
    if (currentUser.isHost) {
      const currTime = playerRef.current.getCurrentTime();
      if (playerState === 1 && !isPlaying) {
        setIsPlaying(true);
        socket.emit('playback_control', { playing: true, currentTime: currTime });
      } else if (playerState === 2 && isPlaying) {
        setIsPlaying(false);
        socket.emit('playback_control', { playing: false, currentTime: currTime });
      }
    } else {
      // Listeners are locked to Host State. Revert unauthorized actions immediately!
      if (playerState === 1 && !room.playback.playing) {
        isApplyingRemoteChange.current = true;
        playerRef.current.pauseVideo();
      } else if (playerState === 2 && room.playback.playing) {
        isApplyingRemoteChange.current = true;
        playerRef.current.playVideo();
      }
    }
  };

  // 3. User Commands (Controls)
  const togglePlayPause = () => {
    if (!currentUser.isHost || !playerRef.current) return;

    const currTime = playerRef.current.getCurrentTime();
    const targetPlaying = !isPlaying;
    setIsPlaying(targetPlaying);

    isApplyingRemoteChange.current = true;
    if (targetPlaying) {
      playerRef.current.playVideo();
    } else {
      playerRef.current.pauseVideo();
    }

    socket.emit('playback_control', { playing: targetPlaying, currentTime: currTime });
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!currentUser.isHost || !playerRef.current) return;

    const targetTime = parseFloat(e.target.value);
    setPlaybackTime(targetTime);
    
    isApplyingRemoteChange.current = true;
    playerRef.current.seekTo(targetTime, true);
    
    socket.emit('playback_control', { 
      playing: isPlaying, 
      currentTime: targetTime 
    });
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const vol = parseInt(e.target.value);
    setLocalVolume(vol);
    if (playerRef.current && typeof playerRef.current.setVolume === 'function') {
      playerRef.current.setVolume(vol);
    }
  };

  const handleAddTrack = (e: React.FormEvent) => {
    e.preventDefault();
    setInputError(null);

    const input = ytUrl.trim();
    if (!input) return;

    const youtubeId = extractYoutubeId(input);
    if (!youtubeId) {
      setInputError('Lizon Lounge supports standard YouTube video links, shorts, or 11-character video IDs.');
      return;
    }

    // Emit standardized URL so that server-side extracts it correctly
    const standardizedUrl = `https://www.youtube.com/watch?v=${youtubeId}`;
    socket.emit('add_track', { url: standardizedUrl });
    setYtUrl('');
  };

  const handleSkipTrack = () => {
    if (!currentUser.isHost) return;
    socket.emit('skip_track');
  };

  const handleRemoveTrack = (trackId: string) => {
    socket.emit('remove_queue_track', { trackId });
  };

  const toggleRoomLock = () => {
    if (!currentUser.isHost) return;
    socket.emit('update_room_settings', { isLocked: !room.isLocked });
  };

  // 4. Utility / Copy Share Links
  const copyRoomId = () => {
    navigator.clipboard.writeText(room.id);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const copyInviteLink = () => {
    const inviteUrl = `${window.location.origin}/?room=${room.id}`;
    navigator.clipboard.writeText(inviteUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  // Format seconds to m:ss
  const formatTime = (seconds: number) => {
    if (isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  return (
    <div className="relative min-h-screen bg-[#050508] font-sans text-slate-200 p-4 lg:p-6 overflow-x-hidden">
      {/* Atmospheric Background Glows */}
      <div className="absolute top-[-10%] left-[-10%] w-[500px] h-[500px] bg-purple-900/20 rounded-full blur-[120px] pointer-events-none"></div>
      <div className="absolute bottom-[-10%] right-[-10%] w-[500px] h-[500px] bg-blue-900/20 rounded-full blur-[120px] pointer-events-none"></div>

      {/* Dynamic Ambient Cover Art Glow */}
      <AnimatePresence mode="wait">
        {room.currentTrack && (
          <motion.div
            key={room.currentTrack.id}
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.15 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.5 }}
            className="absolute inset-0 pointer-events-none z-0 bg-cover bg-center blur-[120px]"
            style={{ backgroundImage: `url(${room.currentTrack.thumbnailUrl})` }}
          />
        )}
      </AnimatePresence>

      <div className="relative max-w-7xl mx-auto flex flex-col gap-6 z-10 h-full">
        
        {/* ROOM HEADER PANEL */}
        <header className="flex flex-col md:flex-row justify-between items-center bg-black/20 border border-white/5 rounded-2xl p-4 backdrop-blur-md gap-4 shadow-lg">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-gradient-to-tr from-purple-600 to-blue-500 rounded-lg flex items-center justify-center shadow-lg shadow-purple-500/20">
              <span className="font-bold text-white text-xs">LZ</span>
            </div>
            <div>
              <h2 className="text-lg font-bold tracking-tight text-white flex items-center gap-2 uppercase">
                {room.name}
              </h2>
              <div className="flex items-center gap-2 text-xs font-mono text-slate-400 mt-0.5">
                <span>Room Code: <strong className="text-purple-400 tracking-wider font-bold">{room.id}</strong></span>
                <button 
                  onClick={copyRoomId} 
                  className="hover:text-white transition-colors p-1 bg-white/5 hover:bg-white/10 rounded cursor-pointer"
                  title="Copy Code"
                >
                  {copiedId ? <Check className="w-3 h-3 text-green-400" /> : <Copy className="w-3 h-3" />}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Status pill */}
            <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-medium ${
              currentUser.isHost 
                ? 'bg-purple-400/10 text-purple-400 border border-purple-400/20' 
                : 'bg-green-400/10 text-green-400 border border-green-400/20'
            }`}>
              <div className={`w-1.5 h-1.5 rounded-full ${currentUser.isHost ? 'bg-purple-400' : 'bg-green-400 animate-pulse'}`} />
              {currentUser.isHost ? 'ROOM HOST' : 'SYNCED PARTICIPANT'}
            </span>

            {/* Invite Button */}
            <button
              onClick={copyInviteLink}
              className="flex items-center gap-1.5 bg-white/5 border border-white/10 hover:bg-white/10 px-3.5 py-1.5 rounded-xl text-xs font-mono transition-all cursor-pointer active:scale-95"
            >
              <Link className="w-3.5 h-3.5" />
              <span>{copiedLink ? 'Copied Link!' : 'Invite Friends'}</span>
            </button>

            {/* Leave button */}
            <button
              onClick={onLeaveRoom}
              className="flex items-center gap-1.5 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 hover:border-red-500/40 text-red-400 px-3.5 py-1.5 rounded-xl text-xs font-mono transition-all cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Leave Room</span>
            </button>
          </div>
        </header>

        {/* MAIN BODY - GRID LAYOUT */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          
          {/* COLUMN 1: PLAYBACK ROOM & COVER (LEFT, 8 COLS) */}
          <main className="lg:col-span-8 flex flex-col gap-6">
            
            {/* CENTRAL THEATER CONTROL STAGE */}
            <div className="relative bg-white/5 border border-white/10 rounded-3xl p-6 backdrop-blur-xl flex flex-col items-center justify-center overflow-hidden shadow-2xl flex-1 min-h-[350px]">
              
              {/* YouTube Native Video Frame Holder (Tos required visible element) */}
              <div 
                className={`transition-all duration-500 overflow-hidden rounded-2xl border border-white/10 bg-black ${
                  showVideoMonitor && room.currentTrack
                    ? 'w-full max-w-sm aspect-video mb-6 opacity-100' 
                    : 'w-0 h-0 opacity-0 mb-0'
                }`}
              >
                <div id={playerContainerId} className="w-full h-full" />
              </div>

              {/* Error warning notification */}
              {playerError && (
                <motion.div 
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="w-full max-w-sm mb-6 p-4 rounded-2xl bg-purple-500/10 border border-purple-500/20 text-center flex flex-col items-center gap-3 z-20 backdrop-blur-md"
                >
                  <div className="flex items-center gap-2 text-purple-400 font-medium text-xs font-mono uppercase tracking-widest">
                    <span className="text-sm">⚠️</span> Playback Notice
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed font-sans">{playerError}</p>
                  {room.currentTrack && (
                    <div className="flex items-center gap-2.5">
                      <a 
                        href={`https://www.youtube.com/watch?v=${room.currentTrack.youtubeId}`} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="text-[11px] font-mono uppercase tracking-wider bg-purple-600 hover:bg-purple-500 text-white font-bold px-3.5 py-2 rounded-xl transition-all shadow-[0_4px_12px_rgba(168,85,247,0.3)] hover:scale-105 active:scale-95"
                      >
                        Watch on YouTube ↗
                      </a>
                      {currentUser.isHost && (
                        <button 
                          onClick={handleSkipTrack}
                          className="text-[11px] font-mono uppercase tracking-wider bg-white/5 border border-white/10 hover:bg-white/10 text-white font-bold px-3.5 py-2 rounded-xl transition-all hover:scale-105 active:scale-95"
                        >
                          Skip Track
                        </button>
                      )}
                    </div>
                  )}
                </motion.div>
              )}

              {/* Cover Art Visual Disk (Shows if video monitor collapsed) */}
              {(!showVideoMonitor || !room.currentTrack) && (
                <div className="relative w-48 h-48 rounded-full mb-6 flex items-center justify-center">
                  <div className="absolute inset-0 bg-gradient-to-tr from-purple-500 to-blue-500 rounded-full animate-spin [animation-duration:15s] opacity-20 pointer-events-none" />
                  
                  {/* Outer Vinyl grooves */}
                  <div className="absolute inset-2 rounded-full border border-white/10 bg-slate-950 flex items-center justify-center shadow-inner">
                    {room.currentTrack ? (
                      <motion.div 
                        animate={isPlaying ? { rotate: 360 } : {}}
                        transition={{ repeat: Infinity, duration: 8, ease: "linear" }}
                        className="w-32 h-32 rounded-full bg-cover bg-center overflow-hidden border border-white/20 shadow-md"
                        style={{ backgroundImage: `url(${room.currentTrack.thumbnailUrl})` }}
                      />
                    ) : (
                      <div className="w-32 h-32 rounded-full bg-slate-900/80 flex items-center justify-center text-slate-500 border border-white/5">
                        <Radio className="w-8 h-8 animate-pulse text-purple-500/50" />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TRACK INFO */}
              <div className="text-center w-full max-w-lg mb-6">
                <h3 className="text-lg sm:text-xl font-semibold tracking-tight text-white mb-1.5 truncate">
                  {room.currentTrack ? room.currentTrack.title : 'No Track Currently Playing'}
                </h3>
                <p className="text-xs font-mono text-slate-400">
                  {room.currentTrack ? (
                    <span className="inline-flex items-center gap-1">
                      Added by <strong className="text-purple-400">{room.currentTrack.addedBy}</strong>
                    </span>
                  ) : (
                    'Paste a YouTube URL in the queue tab to start listening!'
                  )}
                </p>
              </div>

              {/* SEEK AND PROGRESS BAR */}
              <div className="w-full max-w-xl space-y-2 mb-6">
                <div className="flex justify-between items-center text-xs font-mono text-slate-400 px-1">
                  <span>{formatTime(playbackTime)}</span>
                  <span>{formatTime(playbackDuration)}</span>
                </div>
                
                {/* Seekbar range input */}
                <input
                  type="range"
                  min={0}
                  max={playbackDuration || 100}
                  value={playbackTime}
                  disabled={!currentUser.isHost || !room.currentTrack}
                  onChange={handleSeek}
                  className="w-full h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer focus:outline-none accent-purple-500 disabled:opacity-50"
                />
              </div>

              {/* CORE INTERACTIVE CONTROLS */}
              <div className="flex flex-wrap items-center justify-between w-full max-w-xl gap-4 border-t border-white/5 pt-6 bg-black/20 px-4 rounded-2xl">
                
                {/* Left controls: Video Monitor trigger */}
                <button
                  onClick={() => setShowVideoMonitor(!showVideoMonitor)}
                  className={`p-2 rounded-xl border border-white/10 transition-all cursor-pointer ${
                    showVideoMonitor ? 'bg-purple-500/10 text-purple-400 border-purple-500/30' : 'bg-white/5 text-slate-400 hover:text-white'
                  }`}
                  title="Toggle Video Monitor"
                >
                  {showVideoMonitor ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                </button>

                {/* Center controls: Play / Pause / Skip */}
                <div className="flex items-center gap-4">
                  <button
                    onClick={togglePlayPause}
                    disabled={!currentUser.isHost || !room.currentTrack}
                    className="w-12 h-12 rounded-full bg-gradient-to-r from-purple-600 to-blue-500 hover:from-purple-500 hover:to-blue-400 text-white flex items-center justify-center shadow-[0_4px_15px_rgba(168,85,247,0.3)] transition-all cursor-pointer active:scale-90 disabled:opacity-50"
                  >
                    {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
                  </button>

                  {currentUser.isHost && (
                    <button
                      onClick={handleSkipTrack}
                      disabled={room.queue.length === 0}
                      className="p-3 rounded-full bg-white/5 border border-white/10 hover:bg-white/10 text-slate-200 transition-all cursor-pointer active:scale-90 disabled:opacity-30"
                      title="Skip Track"
                    >
                      <SkipForward className="w-4 h-4 fill-current" />
                    </button>
                  )}
                </div>

                {/* Static Waveform Decoration */}
                <div className="hidden sm:flex items-center gap-1 h-8 opacity-40">
                  <div className="w-1 h-3 bg-purple-400 rounded-full"></div>
                  <div className="w-1 h-6 bg-purple-400 rounded-full"></div>
                  <div className="w-1 h-8 bg-purple-400 rounded-full"></div>
                  <div className="w-1 h-4 bg-purple-400 rounded-full"></div>
                  <div className="w-1 h-6 bg-purple-400 rounded-full"></div>
                  <div className="w-1 h-2 bg-purple-400 rounded-full"></div>
                  <div className="w-1 h-5 bg-purple-400 rounded-full"></div>
                  <div className="w-1 h-7 bg-purple-400 rounded-full"></div>
                </div>

                {/* Right controls: Local Volume Slider */}
                <div className="flex items-center gap-2">
                  <Volume2 className="w-4 h-4 text-purple-400" />
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={localVolume}
                    onChange={handleVolumeChange}
                    className="w-20 sm:w-28 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer focus:outline-none accent-purple-400"
                  />
                  <span className="text-[10px] font-mono text-slate-400 w-6 text-right">
                    {localVolume}%
                  </span>
                </div>

              </div>

            </div>

          </main>

          {/* COLUMN 2: TABBED QUEUE/MEMBERS & CHAT (RIGHT, 4 COLS) */}
          <aside className="lg:col-span-4 flex flex-col gap-6 h-[600px] lg:h-auto">
            
            {/* PANEL: QUEUE / MEMBERS TABS */}
            <div className="flex flex-col bg-white/5 border border-white/10 rounded-2xl overflow-hidden backdrop-blur-xl h-2/3 max-h-[350px]">
              
              {/* Tab Header */}
              <div className="grid grid-cols-2 bg-black/30 border-b border-white/10 p-1">
                <button
                  onClick={() => setActiveTab('queue')}
                  className={`py-2 text-xs font-mono uppercase tracking-wider rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                    activeTab === 'queue' ? 'bg-white/5 text-purple-400 border border-white/10' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <ListMusic className="w-3.5 h-3.5" />
                  <span>Queue ({room.queue.length})</span>
                </button>
                <button
                  onClick={() => setActiveTab('members')}
                  className={`py-2 text-xs font-mono uppercase tracking-wider rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                    activeTab === 'members' ? 'bg-white/5 text-blue-400 border border-white/10' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Members ({room.users.length})</span>
                </button>
              </div>

              {/* Tab Content */}
              <div className="flex-1 overflow-y-auto p-3.5">
                
                {activeTab === 'queue' && (
                  <div className="space-y-4">
                    {/* Add to Queue form */}
                    <form onSubmit={handleAddTrack} className="space-y-2">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Paste YouTube Link..."
                          value={ytUrl}
                          onChange={(e) => setYtUrl(e.target.value)}
                          className="flex-1 bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500/50 transition-all"
                        />
                        <button
                          type="button"
                          onClick={handleOpenHistory}
                          className="bg-purple-500/10 border border-purple-500/20 hover:bg-purple-500/20 text-purple-400 rounded-xl px-2.5 flex items-center justify-center transition-all cursor-pointer active:scale-95 animate-pulse"
                          title="Load from History"
                        >
                          <Sparkles className="w-4 h-4" />
                        </button>
                        <button
                          type="submit"
                          className="bg-white/5 border border-white/10 hover:bg-white/10 text-purple-400 rounded-xl px-3.5 flex items-center justify-center transition-all cursor-pointer active:scale-95"
                          title="Add song"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                      {inputError && (
                        <p className="text-[10px] text-red-400 font-mono pl-1">{inputError}</p>
                      )}
                    </form>

                    {/* Queued Songs list */}
                    <div className="space-y-2 max-h-[160px] overflow-y-auto scrollbar-thin">
                      {room.queue.length === 0 ? (
                        <div className="text-center py-6 text-slate-500 text-xs font-mono">
                          Playlist empty. Add some beats!
                        </div>
                      ) : (
                        room.queue.map((track, idx) => (
                          <div 
                            key={track.id} 
                            className="flex items-center gap-2.5 p-2 bg-white/5 border border-white/5 rounded-xl text-left hover:border-white/10 transition-all group"
                          >
                            <img 
                              src={track.thumbnailUrl} 
                              alt="thumbnail" 
                              className="w-12 h-9 rounded-md object-cover border border-white/5 shrink-0" 
                              referrerPolicy="no-referrer"
                            />
                            <div className="flex-1 min-w-0">
                              <h4 className="text-xs font-semibold truncate text-slate-200">
                                {track.title}
                              </h4>
                              <p className="text-[9px] font-mono text-slate-400 mt-0.5 truncate">
                                Added by {track.addedBy}
                              </p>
                            </div>
                            
                            {/* Delete track action (Host, or creator of that entry) */}
                            {(currentUser.isHost || track.addedBy === currentUser.name) && (
                              <button
                                onClick={() => handleRemoveTrack(track.id)}
                                className="opacity-0 group-hover:opacity-100 p-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-lg transition-all shrink-0 cursor-pointer"
                                title="Remove song"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {activeTab === 'members' && (
                  <div className="space-y-4">
                    {/* Settings header (host only) */}
                    {currentUser.isHost && (
                      <div className="flex items-center justify-between p-2 bg-black/40 border border-white/5 rounded-xl">
                        <span className="text-[10px] font-mono text-slate-400 flex items-center gap-1">
                          <Settings className="w-3.5 h-3.5" /> Lock Lounge:
                        </span>
                        <button
                          onClick={toggleRoomLock}
                          className={`px-3 py-1 rounded-lg text-[10px] font-mono transition-all flex items-center gap-1 cursor-pointer ${
                            room.isLocked 
                              ? 'bg-red-500/10 text-red-400 border border-red-500/20' 
                              : 'bg-green-500/10 text-green-400 border border-green-500/20'
                          }`}
                        >
                          {room.isLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                          <span>{room.isLocked ? 'PRIVATE' : 'OPEN'}</span>
                        </button>
                      </div>
                    )}

                    {/* Members online list */}
                    <div className="space-y-2 max-h-[180px] overflow-y-auto">
                      {room.users.map((user) => (
                        <div 
                           key={user.id} 
                           className="flex items-center justify-between p-2 rounded-xl bg-white/5 border border-transparent hover:border-white/5 transition-all"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="relative shrink-0">
                              <div className="w-7 h-7 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center font-mono text-xs text-slate-300 font-bold">
                                {user.name.charAt(0).toUpperCase()}
                              </div>
                              <div className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-green-400 border border-slate-900" />
                            </div>
                            <span className="text-xs font-medium text-slate-200 truncate">{user.name}</span>
                          </div>
                          
                          {user.isHost && (
                            <span className="text-[8px] font-mono font-bold tracking-wider bg-purple-400/10 text-purple-400 border border-purple-400/20 px-1.5 py-0.5 rounded uppercase">
                              Host
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              </div>
            </div>

            {/* LIVE CHAT COMPONENT CONTAINER */}
            <div className="flex-1 min-h-[250px]">
              <ChatSection 
                chat={chat}
                users={room.users}
                typingUsers={typingUsers}
                onSendMessage={(text) => socket.emit('send_chat_message', { text })}
                onTypingStatus={(isTyping) => socket.emit('typing_status', { isTyping })}
                currentUsername={currentUser.name}
              />
            </div>

          </aside>

        </div>

      </div>

      {/* PERSISTENT MUSIC HISTORY MODAL (IN ROOM) */}
      <AnimatePresence>
        {showHistoryModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Overlay backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowHistoryModal(false)}
              className="absolute inset-0 bg-black/70 backdrop-blur-md"
            />

            {/* Modal Body */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ type: 'spring', duration: 0.4 }}
              className="w-full max-w-md bg-zinc-950/90 border border-white/10 rounded-3xl p-6 shadow-2xl relative z-10 text-left overflow-hidden flex flex-col max-h-[85vh] backdrop-blur-xl"
            >
              {/* Header */}
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Music className="w-5 h-5 text-purple-400" />
                  <h3 className="text-lg font-bold text-white uppercase tracking-wider">Lounge Catalog</h3>
                </div>
                <button
                  onClick={() => setShowHistoryModal(false)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-xl bg-white/5 hover:bg-white/10 transition-all cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Search Box */}
              <div className="relative mb-4">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  type="text"
                  placeholder="Search previous songs or curators..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-black/50 border border-white/10 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-purple-500 transition-all shadow-inner"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-500 hover:text-white cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>

              {/* Scrollable List */}
              <div className="flex-1 overflow-y-auto scrollbar-thin space-y-2 pr-1 min-h-[250px] max-h-[400px]">
                {isLoadingHistory ? (
                  <div className="flex flex-col items-center justify-center py-12 gap-3">
                    <RefreshCw className="w-6 h-6 animate-spin text-purple-500" />
                    <span className="text-xs text-slate-500 font-mono">Retrieving saved catalog...</span>
                  </div>
                ) : filteredHistory.length === 0 ? (
                  <div className="text-center py-12 px-4 border border-dashed border-white/5 rounded-2xl">
                    <Radio className="w-8 h-8 text-slate-600 mx-auto mb-2 animate-pulse" />
                    <p className="text-xs text-slate-400 font-mono">
                      {searchQuery ? 'No tracks match your query.' : 'Catalog is empty.'}
                    </p>
                  </div>
                ) : (
                  filteredHistory.map((track) => (
                    <motion.div
                      key={track.youtubeId}
                      whileHover={{ scale: 1.01 }}
                      onClick={() => handleSelectHistoryTrack(track)}
                      className="flex items-center gap-3 p-2 bg-white/5 border border-white/5 hover:border-white/15 rounded-xl cursor-pointer hover:bg-white/10 transition-all group"
                    >
                      <img
                        src={track.thumbnailUrl}
                        alt="thumbnail"
                        className="w-14 h-10 object-cover rounded-md border border-white/10 shrink-0"
                        referrerPolicy="no-referrer"
                      />
                      <div className="flex-1 min-w-0">
                        <h4 className="text-xs font-semibold text-slate-200 group-hover:text-purple-300 transition-colors truncate">
                          {track.title}
                        </h4>
                        <div className="flex items-center gap-1.5 text-[9px] font-mono text-slate-400 mt-0.5">
                          <span className="text-purple-400 font-bold">{formatTime(track.duration)}</span>
                          <span>•</span>
                          <span className="truncate">By {track.addedBy}</span>
                        </div>
                      </div>
                      <div className="opacity-0 group-hover:opacity-100 pr-1 transition-opacity">
                        <ChevronRight className="w-4 h-4 text-purple-400" />
                      </div>
                    </motion.div>
                  ))
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
