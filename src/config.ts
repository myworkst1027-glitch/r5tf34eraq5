/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// SERVER_URL controls where the frontend sends API requests and opens its
// Socket.IO connection.
//
// - Single-service deployment (frontend + backend served by the same Node
//   process): leave VITE_SERVER_URL unset. The app falls back to
//   window.location.origin, i.e. everything is same-origin.
// - Split deployment (frontend on Netlify, backend on Fly.io/Render/etc.):
//   set VITE_SERVER_URL to the backend's public URL, e.g.
//   https://lizon-audio-backend.fly.dev
export const SERVER_URL: string =
  (import.meta.env.VITE_SERVER_URL as string | undefined)?.replace(/\/+$/, '') ||
  window.location.origin;

// Convenience helper for building API endpoint URLs.
export function apiUrl(path: string): string {
  return `${SERVER_URL}${path.startsWith('/') ? path : `/${path}`}`;
}
