# J.A.R.V.I.S.

Just A Rather Very Intelligent System — an Iron Man-inspired AI assistant web app with a glowing HUD interface, streaming chat, and voice responses.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API + frontend server (port 8080)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)
- Frontend: React + Vite, TailwindCSS, Framer Motion, Orbitron + Share Tech Mono fonts

## Where things live

- `artifacts/api-server/src/app.ts` — Express app; serves `/api` routes AND the built JARVIS frontend at `/`
- `artifacts/api-server/src/routes/openai/index.ts` — SSE streaming chat routes with JARVIS system prompt
- `artifacts/api-server/src/routes/jarvis/index.ts` — TTS route (`POST /api/jarvis/speak`, onyx voice, mp3)
- `artifacts/jarvis/src/pages/JarvisInterface.tsx` — main JARVIS chat page (SSE streaming + TTS playback)
- `artifacts/jarvis/src/components/JarvisRings.tsx` — animated SVG concentric rings component
- `artifacts/jarvis/src/index.css` — full JARVIS theme (cyan glow, dark HUD aesthetic)
- `lib/db/src/schema/` — conversations and messages tables (Drizzle)
- `lib/api-spec/openapi.yaml` — OpenAPI contract (source of truth)

## Architecture decisions

- The JARVIS frontend is built with Vite (`artifacts/jarvis/`) and its static output (`dist/public/`) is served by the API server via `express.static`. This avoids a separate frontend workflow and keeps everything through one port.
- Chat uses SSE (Server-Sent Events) for token-by-token streaming from OpenAI GPT.
- TTS uses OpenAI's "onyx" voice and returns mp3 audio streamed to the browser's Audio API.
- `conversationId` is stored in `sessionStorage` so the chat history persists per browser tab.
- The JARVIS system prompt enforces British formal speech, addresses user as "Sir/Ma'am", and never breaks character.

## Product

- Black HUD-style interface with glowing animated cyan concentric rings and "J.A.R.V.I.S" branding
- Real-time streaming AI chat powered by GPT with a full Iron Man JARVIS persona
- Voice responses: every JARVIS reply is spoken aloud using OpenAI TTS (onyx voice)
- Persistent conversation history stored in PostgreSQL

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- The JARVIS frontend workflow (`artifacts/jarvis: web`) has a persistent platform-level health check issue and will show as "failed" — this is expected. The frontend is served by the API server instead.
- When making backend changes, rebuild with `pnpm --filter @workspace/api-server run build` then restart the API Server workflow.
- After changing the OpenAPI spec, always run codegen before touching route handlers.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
