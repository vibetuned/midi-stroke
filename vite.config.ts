import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
// `mode` is 'tauri' when started by the Tauri shell (`npm run dev:tauri`).
// A mode flag rather than an env var: `FOO=1 vite` is POSIX-only and breaks
// on Windows, where npm runs scripts through cmd.exe.
// The version the About screen shows (and links the source of).
const { version } = JSON.parse(fs.readFileSync('./package.json', 'utf8')) as { version: string }

export default defineConfig(({ mode }) => ({
  define: { __APP_VERSION__: JSON.stringify(version) },
  // Pages deploy serves the app under https://ms.vibetuned.com/app/ (the root
  // is the Starlight docs site) — deploy.yml builds with DEPLOY_BASE=/app/.
  // Local dev and the Tauri shell keep the default root base.
  base: process.env.DEPLOY_BASE || '/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // Registered by the app itself (src/main.tsx), and only on the web: the
      // desktop and mobile apps carry their files, and a webview's custom
      // scheme (tauri://, http://tauri.localhost) cannot serve a worker.
      injectRegister: false,
      manifest: {
        name: 'Midi Stroke',
        short_name: 'MidiStroke',
        description: 'MIDI training for piano, finger drums and saxophone, with music theory and rhythm games',
        theme_color: '#1a1a2e',
        background_color: '#1a1a2e',
        display: 'standalone',
        // Installed on a phone, the app holds landscape (the phone layout is
        // landscape only: components/mobile/MobileShell.tsx). Desktops ignore it.
        orientation: 'landscape',
        icons: [
          { src: `${process.env.DEPLOY_BASE || '/'}vite.svg`, sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        // Precached — there offline from the first visit, and replaced with
        // each deploy: the Vite bundles and the catalog JSON files, and the
        // small fixed assets a feature cannot do without: the jazz licks, the
        // games' sounds, the licences' texts.
        globPatterns: ['**/*.{js,css,html,wasm}', '*.json', 'jazz/*.json', 'games/sounds/**/*.mp3', 'licenses/*.txt'],
        maximumFileSizeToCacheInBytes: 50 * 1024 * 1024, // 50 MiB (Verovio WASM is large)
        // Cached as they are first used, once the worker has the page: the
        // scores are too many to fetch up front. Every instrument's, so what
        // was played online plays offline — and what the song picker's "Save
        // for offline" puts in `mei-files` itself (components/SongSelector.tsx)
        // is served from there.
        runtimeCaching: [
          {
            // MEI score files: piano, drums and saxophone
            urlPattern: /\/(?:piano|drums|saxo)\/.*\.mei$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'mei-files',
              expiration: { maxEntries: 700, maxAgeSeconds: 30 * 24 * 60 * 60 },
            },
          },
          {
            // Theory: each exercise's worksheet and model answer (public/courses/)
            urlPattern: /\/courses\/.*\.musicxml$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'course-files',
              expiration: { maxEntries: 1500, maxAgeSeconds: 30 * 24 * 60 * 60 },
            },
          },
          {
            // The grooves (public/groove/): the index and each take's MIDI file, on first use
            urlPattern: /\/groove\/.*\.(?:mid|json)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'groove-files',
              expiration: { maxEntries: 1200, maxAgeSeconds: 30 * 24 * 60 * 60 },
            },
          },
          {
            // Cache Salamander piano audio samples from external CDN
            urlPattern: /^https:\/\/tonejs\.github\.io\/audio\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'salamander-audio',
              expiration: { maxEntries: 200, maxAgeSeconds: 365 * 24 * 60 * 60 },
            },
          },
        ],
      },
    }),
  ],
  server: {
    // Never watch the Rust tree: `tauri dev` relinks target/debug/*.exe on
    // every rebuild, and Windows holds an exclusive lock on the new binary —
    // the watcher then dies with EBUSY and takes the dev server with it.
    // (Harmless elsewhere; Tauri watches src-tauri itself.)
    watch: { ignored: ['**/src-tauri/**'] },
    // The Tauri shell loads http://localhost:5173 (`npm run dev:tauri`);
    // the https certs are only for LAN Web-MIDI use in a browser.
    https: mode !== 'tauri' && fs.existsSync('./certs/localhost+2-key.pem')
      ? {
          key: fs.readFileSync('./certs/localhost+2-key.pem'),
          cert: fs.readFileSync('./certs/localhost+2.pem'),
        }
      : undefined,
  },
}))
