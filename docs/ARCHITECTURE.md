# Architecture

## Overview

FORABOT is a TypeScript ES module modular monolith. `src/index.ts` constructs one Discord.js client, dispatches interactions and `?` music messages, starts RSS work on client-ready, and coordinates graceful shutdown. Slash commands are registered centrally in `src/core/commands/registry.ts`; individual modules own their command definitions and services.

## Module boundaries

- `core/commands`: command types and registry.
- `core/lifecycle`: shutdown tasks.
- `modules/announce`, `download`, `command-permissions`: Discord command behavior and permission evaluation. `download/Song-yt-downloader` contains the MP3 command; `download/Video-yt-downloader` uses `yt-dlp`/FFmpeg to prepare a bounded MP4 attachment from one YouTube video URL.
- `modules/news`: source management, RSS/feed and sitemap ingestion, article metadata, scheduling, and Discord delivery.
- `modules/music`: prefix/slash commands, per-guild voice players and panels, providers (local/remote library, Spotify metadata, YouTube audio), saved playlists, and R2 storage.
- `database`: Prisma client and SQLite migration application.
- `shared` and `config`: shared utilities/configuration; inspect their current contents before extending.
- `src/generated/prisma`: generated Prisma client. Do not hand-edit generated output; regenerate from the schema.

The RSS scheduler starts an immediate cycle and then runs every 15 minutes. A cycle fetches enabled sources and then attempts pending Discord deliveries. Shutdown stops the scheduler and waits for its active cycle, stops music players/panels, destroys the Discord client, and disconnects Prisma.

## Data flow and persistence

- Prisma schema is `prisma/schema.prisma`; migrations are ordered under `prisma/migrations/`.
- SQLite defaults to `data/foragame.db`. A `file:` `DATABASE_URL` is resolved from project root; a non-`file:` URL falls back to the default database with a warning.
- `NewsSource`, `Article`, `ArticleSource`, `NewsCategory`, and `NewsDelivery` store ingestion and delivery state. `MusicPlaylist` stores saved server playlists, including serialized `tracksJson`.
- `src/database/migrate-on-load.ts` applies the custom migration runner before normal startup. `npm run db:deploy` also builds and invokes the migration runner. Prisma's development migration commands remain available.
- Command role/channel overrides are persisted separately in `data/command-permissions.json`, not in SQLite.

## External services

The bot integrates with Discord, RSS/sitemap HTTP sources, YouTube through yt-dlp and FFmpeg, optional Spotify catalog APIs, optional HTTP/local audio libraries, and optional Cloudflare R2. Runtime credentials and host paths are configured through environment variables; use `.env.example` for names and never copy secret values into documentation.

## Build and verification

Node.js and npm scripts are defined in `package.json`. `npm run build` compiles `src` to `dist`; `npm run typecheck` checks TypeScript without output; `npm run db:validate` validates Prisma schema; `npm test` builds and runs `tests/rss-delivery.test.mjs`. That test uses a temporary SQLite database and local mocked HTTP/Discord behavior, not production credentials.
