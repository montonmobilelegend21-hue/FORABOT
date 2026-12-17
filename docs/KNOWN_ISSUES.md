# Known Issues and Risks

## Confirmed documentation issue

- The previous README introduction described the bot as a foundation whose features would be added later, and the RSS section said delivery was not implemented. Current source contains the features and `src/modules/news/rss-fetcher/scheduler.ts` invokes `deliverPendingNews` after fetching. The inaccurate statements were corrected in README during this audit.

## Potential risks (not confirmed failures)

- **Delivery can duplicate after an uncertain send:** Discord may accept a message before the process persists `SENT`. A stale `PENDING` delivery is retried after its lease; the source code and README explicitly document possible duplicates in this failure window.
- **Local file persistence assumes a single runtime:** SQLite and `data/command-permissions.json` are local files. Multi-instance deployments or ephemeral filesystems would need shared persistence and coordination; no such deployment was verified.
- **External services are not covered end-to-end here:** RSS/delivery has a regression test, but this audit did not verify live Discord, Spotify, YouTube, FFmpeg, yt-dlp, or R2 integration.
- **Startup applies migrations:** importing `src/database/migrate-on-load.ts` applies database migrations during bot startup. Deployments must preserve access to migration files and writable database storage; operational rollout behavior was not verified.

No additional reproducible application defect was established by this read-only source/configuration audit. Potential risks above should not be treated as observed incidents.
