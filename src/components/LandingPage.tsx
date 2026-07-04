/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Sparkles, Play, Plus, RefreshCw, Radio, Users, Check, AlertTriangle, ChevronRight, Moon, Search, X, Clock, Music } from 'lucide-react';
import { apiUrl } from '../config.js';

interface LandingPageProps {
  onJoinRoom: (roomId: string, username: string) => void;
  onCreateRoom: (roomName: string, username: string, initialTrackUrl?: string) => void;
  stats: { activeRooms: number; totalListeners: number };
}

const ADJECTIVES = ['Sonic', 'Vibe', 'Stereo', 'Melody', 'Synth', 'Aura', 'Tempo', 'Echo', 'Bass', 'Decibel', 'Prism', 'Cosmic', 'Stellar', 'Deep', 'Liquid', 'Ambient'];
const NOUNS = ['DJ', 'Curator', 'Listener', 'Auditor', 'Composer', 'Captain', 'Seeker', 'Explorer', 'Maestro', 'Rider', 'Voyager', 'Pilot', 'Beatmaker', 'Enthusiast'];

export default function LandingPage({ onJoinRoom, onCreateRoom, stats }: LandingPageProps) {
  const [username, setUsername] = useState('');
  const [roomId, setRoomId] = useState('');
  const [roomName, setRoomName] = useState('');
  const [showJoinForm, setShowJoinForm] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isValidating, setIsValidating] = useState(false);

  // Music history states
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [historyItems, setHistoryItems] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTrack, setSelectedTrack] = useState<any | null>(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  // Generate a random username and pre-fill room code from invite link if present
  useEffect(() => {
    generateRandomUsername();
    if ((window as any).LIZON_INVITE_CODE) {
      setRoomId((window as any).LIZON_INVITE_CODE);
      // Clean up the global variable so it doesn't persist inappropriately
      delete (window as any).LIZON_INVITE_CODE;
    }
  }, []);

  const generateRandomUsername = () => {
    const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
    const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
    const num = Math.floor(100 + Math.random() * 899);
    setUsername(`${adj}${noun}${num}`);
  };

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

  const handleSelectTrack = (track: any) => {
    setSelectedTrack(track);
    setShowHistoryModal(false);
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedCode = roomId.trim();
    if (!trimmedCode || trimmedCode.length !== 6 || isNaN(Number(trimmedCode))) {
      setError('Please enter a valid 6-digit numeric room code.');
      return;
    }

    if (!username.trim()) {
      setError('Please provide a username first.');
      return;
    }

    setIsValidating(true);
    try {
      const response = await fetch(apiUrl(`/api/rooms/${trimmedCode}/validate`));
      const data = await response.json();
      
      if (response.ok && data.valid) {
        onJoinRoom(trimmedCode, username.trim());
      } else {
        setError(data.message || 'Room not found. Please double-check the 6-digit code.');
      }
    } catch (err) {
      console.error(err);
      setError('Failed to reach server. Please try again.');
    } finally {
      setIsValidating(false);
    }
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!username.trim()) {
      setError('Please enter a username first.');
      return;
    }

    const defaultRoomName = roomName.trim() || `${username}'s Lounge`;
    const initialUrl = selectedTrack ? `https://www.youtube.com/watch?v=${selectedTrack.youtubeId}` : undefined;
    onCreateRoom(defaultRoomName, username.trim(), initialUrl);
  };

  const formatDuration = (seconds: number) => {
    if (!seconds || isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const filteredHistory = historyItems.filter(item => 
    item.title?.toLowerCase().includes(searchQuery.toLowerCase()) || 
    item.addedBy?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="relative min-h-screen w-full flex flex-col items-center justify-center p-4 overflow-hidden bg-[#050508] font-sans text-slate-200">
      {/* Atmospheric Background Glows */}
      <div className="absolute top-[-10%] left-[-10%] w-[500px] h-[500px] bg-purple-900/20 rounded-full blur-[120px] pointer-events-none"></div>
      <div className="absolute bottom-[-10%] right-[-10%] w-[500px] h-[500px] bg-blue-900/20 rounded-full blur-[120px] pointer-events-none"></div>
      
      {/* Soundwave background mesh grids */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.02)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_50%,#000_70%,transparent_100%)] opacity-30 pointer-events-none" />

      {/* Main Container */}
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8 }}
        className="w-full max-w-md z-10"
      >
        {/* LOGO HEADER */}
        <div className="text-center mb-8 flex flex-col items-center">
          <motion.div 
            className="inline-flex items-center gap-3 bg-white/5 border border-white/10 px-4 py-2 rounded-full backdrop-blur-md mb-4 shadow-[0_4px_30px_rgba(0,0,0,0.4)]"
            whileHover={{ scale: 1.02 }}
          >
            <div className="w-5 h-5 bg-gradient-to-tr from-purple-600 to-blue-500 rounded-md flex items-center justify-center shadow-lg shadow-purple-500/20">
              <span className="font-bold text-white text-[10px]">LZ</span>
            </div>
            <span className="text-xs font-mono font-medium tracking-widest text-purple-400 uppercase">
              Now Streaming
            </span>
            <div className="w-2 h-2 rounded-full bg-purple-400 animate-ping" />
          </motion.div>

          <h1 className="text-4xl sm:text-5xl font-sans font-bold tracking-tight text-white mb-2 select-none uppercase">
            Lizon <span className="text-purple-400">Audio Room</span>
          </h1>
          <p className="text-xs sm:text-sm font-mono tracking-widest text-slate-400 uppercase">
            Synchronized Room Listening
          </p>
        </div>

        {/* GLASSMORPHIC INTERACTIVE CARD */}
        <div className="relative overflow-hidden bg-white/5 border border-white/10 rounded-3xl backdrop-blur-xl p-6 sm:p-8 shadow-[0_8px_32px_0_rgba(0,0,0,0.5)]">
          {/* Decorative glowing gradient borders */}
          <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-purple-500/50 to-transparent" />

          {/* STATS SECTION */}
          <div className="flex justify-around items-center bg-black/40 border border-white/5 rounded-2xl py-3 px-4 mb-6 select-none">
            <div className="flex items-center gap-2">
              <Radio className="w-4 h-4 text-purple-400" />
              <div className="text-left">
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Rooms</div>
                <div className="text-sm font-semibold text-white">{stats.activeRooms}</div>
              </div>
            </div>
            <div className="h-6 w-[1px] bg-white/10" />
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-400" />
              <div className="text-left">
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">Listeners</div>
                <div className="text-sm font-semibold text-white">{stats.totalListeners}</div>
              </div>
            </div>
          </div>

          {/* USERNAME SECTION */}
          <div className="mb-6">
            <label className="block text-xs font-mono uppercase tracking-wider text-slate-400 mb-2">
              Enter Username / Handle
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Pick an identity..."
                value={username}
                onChange={(e) => setUsername(e.target.value.slice(0, 20))}
                className="flex-1 bg-black/50 border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-purple-500 transition-all shadow-inner"
              />
              <button
                type="button"
                onClick={generateRandomUsername}
                title="Generate Random Username"
                className="bg-white/5 border border-white/10 hover:bg-white/10 rounded-xl px-3 flex items-center justify-center transition-all cursor-pointer active:scale-95 text-purple-400"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* VIEW TOGGLE (JOIN / CREATE) */}
          <div className="grid grid-cols-2 bg-black/30 border border-white/5 p-1 rounded-xl mb-6">
            <button
              onClick={() => { setShowJoinForm(true); setError(null); }}
              className={`py-2 text-xs font-mono uppercase tracking-wider rounded-lg transition-all cursor-pointer ${
                showJoinForm 
                  ? 'bg-gradient-to-r from-purple-600 to-purple-500 text-white shadow-md' 
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Join Room
            </button>
            <button
              onClick={() => { setShowJoinForm(false); setError(null); }}
              className={`py-2 text-xs font-mono uppercase tracking-wider rounded-lg transition-all cursor-pointer ${
                !showJoinForm 
                  ? 'bg-gradient-to-r from-blue-600 to-blue-500 text-white shadow-md' 
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Create Lounge
            </button>
          </div>

          {/* ERRORS */}
          <AnimatePresence mode="wait">
            {error && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="flex items-center gap-2 bg-red-500/10 border border-red-500/30 text-red-400 text-xs rounded-xl p-3 mb-4"
              >
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* FORMS */}
          <AnimatePresence mode="wait">
            {showJoinForm ? (
              // JOIN ROOM CODE FORM
              <motion.form
                key="join-form"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                onSubmit={handleJoin}
                className="space-y-4"
              >
                <div>
                  <label className="block text-xs font-mono uppercase tracking-wider text-slate-400 mb-2">
                    6-Digit Room Code
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    placeholder="E.g., 842911"
                    value={roomId}
                    onChange={(e) => setRoomId(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-full text-center bg-black/50 border border-white/10 rounded-xl px-4 py-4 text-2xl font-bold tracking-[0.4em] font-mono text-purple-400 placeholder-slate-700 focus:outline-none focus:border-purple-500 transition-all shadow-inner"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isValidating || !username}
                  className="w-full bg-gradient-to-r from-purple-600 to-blue-500 hover:from-purple-500 hover:to-blue-400 disabled:opacity-50 text-white font-semibold py-3.5 px-4 rounded-xl shadow-[0_4px_20px_rgba(168,85,247,0.3)] transition-all flex items-center justify-center gap-2 active:scale-[0.98] cursor-pointer"
                >
                  {isValidating ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Verifying Lounge...</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      <span>Enter Audio Room</span>
                    </>
                  )}
                </button>
              </motion.form>
            ) : (
              // CREATE NEW ROOM FORM
              <motion.form
                key="create-form"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                onSubmit={handleCreate}
                className="space-y-4"
              >
                <div>
                  <label className="block text-xs font-mono uppercase tracking-wider text-slate-400 mb-2">
                    Lounge Name (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    placeholder="E.g., Smooth Midnight Jazz"
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value.slice(0, 30))}
                    className="w-full bg-black/50 border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-all shadow-inner"
                  />
                </div>

                {/* LOAD TRACK / SELECTED TRACK CONTAINER */}
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <label className="block text-xs font-mono uppercase tracking-wider text-slate-400">
                      Starting Track (Optional)
                    </label>
                    <button
                      type="button"
                      onClick={handleOpenHistory}
                      className="text-[10px] font-mono text-purple-400 hover:text-purple-300 transition-colors uppercase tracking-wider flex items-center gap-1 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Load Track</span>
                    </button>
                  </div>

                  {selectedTrack ? (
                    <div className="flex items-center gap-3 p-2 bg-purple-500/10 border border-purple-500/20 rounded-xl relative group">
                      <img 
                        src={selectedTrack.thumbnailUrl} 
                        alt="track thumbnail" 
                        className="w-14 h-10 object-cover rounded-md border border-white/10"
                        referrerPolicy="no-referrer"
                      />
                      <div className="flex-1 min-w-0 pr-6">
                        <h4 className="text-xs font-semibold text-white truncate">{selectedTrack.title}</h4>
                        <p className="text-[10px] font-mono text-purple-400/80 truncate">
                          {formatDuration(selectedTrack.duration)} • by {selectedTrack.addedBy}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedTrack(null)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white rounded-lg hover:bg-white/5 transition-all cursor-pointer"
                        title="Remove track selection"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="text-center py-3 border border-dashed border-white/10 rounded-xl text-slate-500 text-xs font-mono">
                      No track loaded. Room will boot blank.
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={!username}
                  className="w-full bg-gradient-to-r from-purple-600 to-blue-500 hover:from-purple-500 hover:to-blue-400 disabled:opacity-50 text-white font-semibold py-3.5 px-4 rounded-xl shadow-[0_4px_20px_rgba(168,85,247,0.3)] transition-all flex items-center justify-center gap-2 active:scale-[0.98] cursor-pointer mt-2"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create New Lounge</span>
                </button>
              </motion.form>
            )}
          </AnimatePresence>
        </div>

        {/* BOTTOM METADATA / T.O.S NOTICE */}
        <div className="text-center mt-8 space-y-1">
          <p className="text-[10px] text-slate-500 font-mono">
            Powered by the official YouTube IFrame Player API.
          </p>
          <p className="text-[10px] text-slate-500 max-w-xs mx-auto">
            Subject to YouTube Terms of Service. Lizon Audio Room does not store, re-host, or restream copyrighted media.
          </p>
        </div>
      </motion.div>

      {/* PERSISTENT MUSIC HISTORY MODAL */}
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
                  <h3 className="text-lg font-bold text-white uppercase tracking-wider">Lounge History</h3>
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
                    <span className="text-xs text-slate-500 font-mono">Retrieving saved lounge catalog...</span>
                  </div>
                ) : filteredHistory.length === 0 ? (
                  <div className="text-center py-12 px-4 border border-dashed border-white/5 rounded-2xl">
                    <Radio className="w-8 h-8 text-slate-600 mx-auto mb-2 animate-pulse" />
                    <p className="text-xs text-slate-400 font-mono">
                      {searchQuery ? 'No tracks match your query.' : 'Lounge music history catalog is empty.'}
                    </p>
                    <p className="text-[10px] text-slate-600 font-mono mt-1">
                      {searchQuery ? 'Try adjusting your terms.' : 'Add some YouTube songs in rooms to build history.'}
                    </p>
                  </div>
                ) : (
                  filteredHistory.map((track) => (
                    <motion.div
                      key={track.youtubeId}
                      whileHover={{ scale: 1.01 }}
                      onClick={() => handleSelectTrack(track)}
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
                          <span className="text-purple-400 font-bold">{formatDuration(track.duration)}</span>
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
