import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import { getDatabase, ref, set, get, child, Database, remove } from 'firebase/database';
import { Room, Track } from '../types.js';

let app: FirebaseApp | null = null;
let db: Database | null = null;

// Local fallbacks in case Firebase is not configured
const localRooms = new Map<string, Room>();
const localHistory = new Map<string, any>();

let firebaseConfigured: boolean | null = null;

export function isFirebaseEnabled(): boolean {
  if (firebaseConfigured === null) {
    // Not yet initialized — reflect whether the required env vars are present.
    return Boolean(process.env.FIREBASE_API_KEY && process.env.FIREBASE_DATABASE_URL);
  }
  return firebaseConfigured;
}

export function initFirebase() {
  if (app && db) return { app, db };

  // No hardcoded fallback credentials — every deployment must supply its own
  // Firebase project. Without these env vars the app runs in Local Cache Mode
  // (in-memory), which works out of the box with zero setup.
  const apiKey = process.env.FIREBASE_API_KEY;
  const databaseURL = process.env.FIREBASE_DATABASE_URL;
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const authDomain = process.env.FIREBASE_AUTH_DOMAIN;
  const storageBucket = process.env.FIREBASE_STORAGE_BUCKET;
  const messagingSenderId = process.env.FIREBASE_MESSAGING_SENDER_ID;
  const appId = process.env.FIREBASE_APP_ID;

  if (!databaseURL || !apiKey) {
    console.log('💡 Firebase Realtime Database is not configured. Running in Local Cache Mode.');
    firebaseConfigured = false;
    return null;
  }

  try {
    const config = {
      apiKey,
      authDomain,
      databaseURL,
      projectId,
      storageBucket,
      messagingSenderId,
      appId
    };

    if (getApps().length === 0) {
      app = initializeApp(config);
    } else {
      app = getApps()[0];
    }
    db = getDatabase(app);
    firebaseConfigured = true;
    console.log('🔥 Firebase Realtime Database initialized successfully!');
    return { app, db };
  } catch (error) {
    console.error('❌ Failed to initialize Firebase:', error);
    firebaseConfigured = false;
    return null;
  }
}

// 1. Room synchronization
export async function dbSaveRoom(roomId: string, room: Room): Promise<void> {
  const fb = initFirebase();
  if (fb && fb.db) {
    try {
      const roomRef = ref(fb.db, `rooms/${roomId}`);
      // Ensure we convert any undefined values to null or omit them to prevent Firebase write errors
      const sanitizedRoom = JSON.parse(JSON.stringify(room));
      await set(roomRef, sanitizedRoom);
    } catch (err) {
      console.error(`Error saving room ${roomId} to Firebase:`, err);
    }
  } else {
    localRooms.set(roomId, room);
  }
}

export async function dbGetRoom(roomId: string): Promise<Room | null> {
  const fb = initFirebase();
  if (fb && fb.db) {
    try {
      const roomRef = ref(fb.db, `rooms/${roomId}`);
      const snapshot = await get(roomRef);
      if (snapshot.exists()) {
        return snapshot.val() as Room;
      }
      return null;
    } catch (err) {
      console.error(`Error getting room ${roomId} from Firebase:`, err);
      return null;
    }
  } else {
    return localRooms.get(roomId) || null;
  }
}

export async function dbDeleteRoom(roomId: string): Promise<void> {
  const fb = initFirebase();
  if (fb && fb.db) {
    try {
      const roomRef = ref(fb.db, `rooms/${roomId}`);
      await remove(roomRef);
    } catch (err) {
      console.error(`Error deleting room ${roomId} from Firebase:`, err);
    }
  } else {
    localRooms.delete(roomId);
  }
}

export async function dbGetAllRooms(): Promise<Room[]> {
  const fb = initFirebase();
  if (fb && fb.db) {
    try {
      const roomsRef = ref(fb.db, 'rooms');
      const snapshot = await get(roomsRef);
      if (snapshot.exists()) {
        const roomsData = snapshot.val();
        return Object.values(roomsData) as Room[];
      }
      return [];
    } catch (err) {
      console.error('Error fetching all rooms from Firebase:', err);
      return [];
    }
  } else {
    return Array.from(localRooms.values());
  }
}

// 2. Persistent music history
export async function dbSaveHistory(track: Track, addedBy: string): Promise<void> {
  const fb = initFirebase();
  const timestamp = Date.now();

  const historyItem = {
    youtubeId: track.youtubeId,
    title: track.title,
    thumbnailUrl: track.thumbnailUrl || `https://img.youtube.com/vi/${track.youtubeId}/mqdefault.jpg`,
    duration: track.duration || 0,
    addedTime: timestamp,
    addedBy: addedBy || 'Anonymous',
    lastPlayedTime: timestamp,
  };

  if (fb && fb.db) {
    try {
      const historyRef = ref(fb.db, `music_history/${track.youtubeId}`);
      await set(historyRef, historyItem);
      console.log(`🎵 Saved track history to Firebase: ${track.title}`);
    } catch (err) {
      console.error(`Error saving history to Firebase:`, err);
    }
  } else {
    localHistory.set(track.youtubeId, historyItem);
  }
}

export async function dbGetHistory(): Promise<any[]> {
  const fb = initFirebase();
  if (fb && fb.db) {
    try {
      const historyRef = ref(fb.db, 'music_history');
      const snapshot = await get(historyRef);
      if (snapshot.exists()) {
        const historyData = snapshot.val();
        const items = Object.values(historyData);
        // Sort by lastPlayedTime descending
        return items.sort((a: any, b: any) => (b.lastPlayedTime || 0) - (a.lastPlayedTime || 0));
      }
      return [];
    } catch (err) {
      console.error('Error getting history from Firebase:', err);
      return [];
    }
  } else {
    return Array.from(localHistory.values()).sort((a, b) => b.lastPlayedTime - a.lastPlayedTime);
  }
}
