<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Code formatting

- Format TypeScript, TSX, JavaScript, and CSS with Prettier before completing code changes.
- Use two spaces for indentation and keep statements, conditions, JSX, and object literals expanded for readability; avoid compressed one-line code.
- Run `npm run format` to format source code and `npm run format:check` to check formatting.
- Keep SQL migrations readable with one column or clause per line and consistent indentation.
- Automatically convert letter-based form input to uppercase while typing across the app. Preserve case for emails, usernames, passwords, IDs, and search fields unless a feature explicitly requires different behavior.
