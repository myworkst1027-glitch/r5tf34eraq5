# LIZON AUDIO ROOM 🎵

Lizon Audio Room is a synchronized real-time audio listening platform where friends create or join lounges and listen to YouTube tracks together in perfect sync — built with **React**, **Express**, and **Socket.IO**.

---

## ✨ Features

- 🌟 **Premium dark, glassmorphic UI** with glowing backdrops and animated wave effects.
- 🌊 **Liquid loading transitions** before entering a room.
- ⏱️ **Low-latency playback sync** — listeners auto-correct if they drift more than ~2 seconds from the host.
- 📋 **Queue management** — paste a YouTube URL to fetch title + thumbnail via the official oEmbed API (no API key needed).
- 👑 **Automatic host promotion** if the host disconnects.
- 🔒 **Lockable rooms** (public/private).
- 💬 **Live chat** with typing indicators and quick emoji reactions.
- 🔗 **Shareable invite links** that auto-fill the 6-digit room code.

---

## 🏗️ Architecture

This app has two independently-deployable parts:

| Part | What it is | Where it runs |
|---|---|---|
| **Frontend** | React 19 + Vite static build | **Netlify** |
| **Backend** | Express + Socket.IO (real-time sync, chat, queue, REST API) | **Fly.io** (needs a long-lived WebSocket-capable server — Netlify cannot host this part) |

The frontend talks to the backend over `VITE_SERVER_URL`. In local development you don't need to set anything — both are served from the same Express process on `http://localhost:3000`.

```
├── server.ts                  # Express + Socket.IO backend
├── index.html                 # SPA shell
├── src/
│   ├── config.ts              # SERVER_URL — same-origin locally, cross-origin in split deploys
│   ├── types.ts
│   ├── main.tsx / App.tsx
│   ├── db/firebase-service.ts # Optional persistence (falls back to in-memory)
│   └── components/
│       ├── LandingPage.tsx
│       ├── AudioRoom.tsx
│       ├── ChatSection.tsx
│       └── WaveformLoading.tsx
├── netlify.toml                # Frontend build config
├── fly.toml + Dockerfile       # Backend deploy config
```

---

## 💻 Local development

```bash
npm install
npm run dev
```

Open `http://localhost:3000` — frontend and backend run together, no env vars required.

---

## 🚀 Deploying: Netlify (frontend) + Fly.io (backend)

### 1. Deploy the backend to Fly.io

```bash
fly launch --no-deploy      # creates/edits fly.toml, pick a unique app name
fly deploy
```

This builds the included `Dockerfile`, which bundles only `server.ts` (no frontend assets) — a small, fast API/Socket.IO service.

Note the resulting URL, e.g. `https://lizon-audio-backend.fly.dev`.

Optional environment variables (`fly secrets set KEY=value`):
- `FRONTEND_URL` — your Netlify domain, for CORS (e.g. `https://your-site.netlify.app`). Leave unset to allow all origins.
- `FIREBASE_*` — set all seven Firebase vars to enable persistent rooms/history; otherwise the backend runs in in-memory mode (works fine, just resets on restart).

### 2. Deploy the frontend to Netlify

1. Push this repo to GitHub/GitLab and connect it in Netlify, **or** deploy via CLI:
   ```bash
   npm run build:client
   npx netlify deploy --prod --dir=dist
   ```
2. In **Site settings → Environment variables**, add:
   - `VITE_SERVER_URL` = the Fly.io URL from step 1 (e.g. `https://lizon-audio-backend.fly.dev`)
3. Build settings (already in `netlify.toml`):
   - Build command: `npm run build:client`
   - Publish directory: `dist`

Once both are live, open your Netlify URL — it will connect to the Fly.io backend automatically for Socket.IO and the REST API.

---

## 🔒 Notes

- **YouTube URL validation**: `server.ts` extracts and validates YouTube IDs; invalid links are rejected.
- **Debounced typing signals** limit socket chatter.
- **Volume control** is client-side only, per listener.
- No secrets are hardcoded in this repo — copy `.env.example` to `.env` (backend) and configure Netlify env vars (frontend) yourself.
