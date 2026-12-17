# Technical Decisions (Observed)

This file records decisions evident in the current implementation and existing project documentation. Where the original rationale is not recorded, it is marked as unknown rather than reconstructed.

## Modular monolith

**Decision:** Keep Discord command handling and feature services in one TypeScript process, grouped by `core`, `modules`, and `database`.

**Evidence:** `src/index.ts` owns client lifecycle and delegates to registered command/module services. README describes the project as a modular monolith.

**Rationale:** The original selection rationale is not recorded. This keeps runtime deployment as one bot process while maintaining feature folders.

## SQLite with Prisma adapter

**Decision:** Persist structured application data in SQLite through Prisma's better-sqlite3 adapter; apply ordered SQL migrations from the repository.

**Evidence:** `prisma/schema.prisma`, `src/database/client.ts`, `src/database/migrate.ts`, and `prisma/migrations/`.

**Rationale:** No separate design record was found. SQLite is the configured/default database in the current implementation.

## Separate JSON command-permission store

**Decision:** Persist command role/channel policies in `data/command-permissions.json`, separately from Prisma data.

**Evidence:** `src/modules/command-permissions/store.ts` and README.

**Rationale:** No explicit rationale was found. Preserve this storage contract unless a migration is intentionally planned.

## Guild-scoped command deployment

**Decision:** The deploy script registers slash commands for `DISCORD_GUILD_ID` using Discord guild command routes.

**Evidence:** `src/deploy-commands.ts`.

**Rationale:** Global-vs-guild deployment rationale is not recorded. Runtime deployment currently requires token, client ID, and guild ID.

## Separate video download command

**Decision:** Provide video downloads through a separate `/video-download` command in `src/modules/download/Video-yt-downloader`, alongside the existing MP3 flow in `Song-yt-downloader`. Reuse the configured yt-dlp/FFmpeg executables instead of adding a new package.

**Evidence:** `src/modules/download/Video-yt-downloader/`, `src/modules/download/Song-yt-downloader/`, and the environment variables in `.env.example`.

**Rationale:** The command has different output format, attachment size constraints, and handling from audio extraction. Reusing the host tools avoids another application dependency.
