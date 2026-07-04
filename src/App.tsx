/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { io, Socket } from 'socket.io-client';
import { Room, User } from './types.js';
import LandingPage from './components/LandingPage.js';
import AudioRoom from './components/AudioRoom.js';
import WaveformLoading from './components/WaveformLoading.js';
import { SERVER_URL, apiUrl } from './config.js';

export default function App() {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState('Syncing audio stream...');
  const [globalStats, setGlobalStats] = useState({ activeRooms: 0, totalListeners: 0 });

  // 1. Establish socket connection on mount
  useEffect(() => {
    // Connect to the backend (same-origin by default, or VITE_SERVER_URL
    // when frontend and backend are deployed separately, e.g. Netlify + Fly.io)
    const socketInstance = io(SERVER_URL, { transports: ['websocket', 'polling'] });
    setSocket(socketInstance);

    // Get live initial statistics from the rest api
    fetch(apiUrl('/api/stats'))
      .then(res => res.json())
      .then(data => {
        if (data && typeof data.activeRooms === 'number') {
          setGlobalStats(data);
        }
      })
      .catch(err => console.error('Error fetching global stats:', err));

    // Listen for live stats updates
    socketInstance.on('global_stats', (stats: { activeRooms: number; totalListeners: number }) => {
      setGlobalStats(stats);
    });

    // Check query parameters to auto-inject invite code
    const params = new URLSearchParams(window.location.search);
    const roomCode = params.get('room');
    if (roomCode && roomCode.length === 6) {
      // Room code from link can be utilized by child landing page automatically
      // by injecting into state or window variable
      (window as any).LIZON_INVITE_CODE = roomCode;
    }

    return () => {
      socketInstance.disconnect();
    };
  }, []);

  // 2. Set up Socket Room action listeners
  useEffect(() => {
    if (!socket) return;

    // Room created callback
    socket.on('room_created', ({ roomId, room: newRoom }: { roomId: string; room: Room }) => {
      // Find the user object representing me (the host)
      const me = newRoom.users.find(u => u.id === socket.id);
      
      // Update browser URL query search without full page reload
      const newUrl = `${window.location.origin}/?room=${roomId}`;
      try {
        window.history.pushState({ path: newUrl }, '', newUrl);
      } catch (err) {
        console.warn('Unable to push state, likely due to sandbox restrictions:', err);
      }

      setTimeout(() => {
        setRoom(newRoom);
        if (me) setCurrentUser(me);
        setIsLoading(false);
      }, 1500); // Elegant liquid loading buffer for immersion
    });

    // Room joined callback
    socket.on('room_joined', ({ room: joinedRoom }: { room: Room }) => {
      const me = joinedRoom.users.find(u => u.id === socket.id);
      
      // Update URL query search
      const newUrl = `${window.location.origin}/?room=${joinedRoom.id}`;
      try {
        window.history.pushState({ path: newUrl }, '', newUrl);
      } catch (err) {
        console.warn('Unable to push state, likely due to sandbox restrictions:', err);
      }

      setTimeout(() => {
        setRoom(joinedRoom);
        if (me) setCurrentUser(me);
        setIsLoading(false);
      }, 1500);
    });

    // Handle user connections / departures in active room
    socket.on('user_joined', ({ user, roomState }: { user: User; roomState: Room }) => {
      setRoom(roomState);
    });

    socket.on('user_left', ({ userId, roomState }: { userId: string; roomState: Room }) => {
      setRoom(roomState);
      // Promote client if we were promoted to Host
      const me = roomState.users.find(u => u.id === socket.id);
      if (me) {
        setCurrentUser(me);
      }
    });

    // Handle incoming errors from the server (rate limiting, room lock, etc.)
    socket.on('error', ({ message }: { message: string }) => {
      alert(`Lounge Notice: ${message}`);
      setIsLoading(false);
    });

    return () => {
      socket.off('room_created');
      socket.off('room_joined');
      socket.off('user_joined');
      socket.off('user_left');
      socket.off('error');
    };
  }, [socket]);

  // 3. Command Handlers triggered by the Landing UI
  const handleJoinRoom = (roomId: string, username: string) => {
    if (!socket) return;
    setIsLoading(true);
    setLoadingMsg(`Connecting to Lounge ${roomId}...`);
    socket.emit('join_room', { roomId, username });
  };

  const handleCreateRoom = (roomName: string, username: string, initialTrackUrl?: string) => {
    if (!socket) return;
    setIsLoading(true);
    setLoadingMsg('Spinning up your private audio room...');
    socket.emit('create_room', { roomName, username, initialTrackUrl });
  };

  const handleLeaveRoom = () => {
    if (!socket) return;
    setIsLoading(true);
    setLoadingMsg('Cleaning up session...');
    
    socket.emit('leave_room');

    // Clean up local browser query URL
    const cleanUrl = window.location.origin + '/';
    try {
      window.history.pushState({ path: cleanUrl }, '', cleanUrl);
    } catch (err) {
      console.warn('Unable to push state, likely due to sandbox restrictions:', err);
    }

    setTimeout(() => {
      setRoom(null);
      setCurrentUser(null);
      setIsLoading(false);
    }, 1000);
  };

  // If Socket.IO client is still initializing, render liquid loader briefly
  if (!socket) {
    return <WaveformLoading message="Initializing sonic framework..." />;
  }

  return (
    <div className="min-h-screen w-full bg-slate-950 font-sans">
      {isLoading && <WaveformLoading message={loadingMsg} />}

      {!isLoading && !room && (
        <LandingPage 
          onJoinRoom={handleJoinRoom}
          onCreateRoom={handleCreateRoom}
          stats={globalStats}
        />
      )}

      {!isLoading && room && currentUser && (
        <AudioRoom
          room={room}
          socket={socket}
          currentUser={currentUser}
          onLeaveRoom={handleLeaveRoom}
        />
      )}
    </div>
  );
}
