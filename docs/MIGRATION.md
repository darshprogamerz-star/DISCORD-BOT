# Mechan deployment and migration kit

This guide keeps service replacement predictable without putting credentials in Git.

## 1. Protect the admin panel

Set these Render environment variables on the service:

- `PANEL_USERNAME`: admin login name (defaults to `admin`).
- `PANEL_PASSWORD`: a long, unique password. Generate it in a password manager.

The panel uses HTTP Basic authentication. Every `/panel` page and `/panel/api/*` endpoint is protected. If `PANEL_PASSWORD` is missing, the panel fails closed with HTTP 503.

Do not put real passwords, Discord tokens, LLM keys, or database credentials in GitHub, chat messages, screenshots, or exported configuration. If a password was previously shared in a chat, rotate it before production use.

## 2. Keep environment variables when replacing a Render service

Recommended zero-cost workflow:

1. In Render, create an **Environment Group** named `mechan-production`.
2. Move the service's environment variables into that group. Keep secret values marked secret.
3. Link the Environment Group to the current Mechan service.
4. When creating a replacement service, link the same group instead of typing every variable again.
5. Confirm the new service has the required Discord and LLM credentials before deploying.
6. Keep the old service until the new service passes health checks and data restore checks.

Environment Groups centralize values; they do not make a backup of the database or persistent disk. Keep access limited to trusted account members.

## 3. Required and optional environment variables

At minimum, configure `DISCORD_TOKEN`, `LLM_API_KEY`, `PANEL_PASSWORD`, and the appropriate LLM endpoint/model. Copy optional feature settings from `.env.example` or the old Render service. Never copy a value beginning with a real secret into a repository file.

For a new service, check the Node runtime against `package.json` and `.node-version` before deploying.

## 4. Back up Mechan data

Use the authenticated panel's **Data Export** action before replacing a service. Store the downloaded JSON somewhere private and separate from GitHub. It contains user data and must be treated as sensitive.

The current store can restore from a remote JSON URL using `DATA_JSON_URL` only when the local data file does not exist. That URL must point to a trusted, access-controlled JSON backup. Do not use a public paste or a URL containing a long-lived secret. A remote restore URL is not an automatic backup uploader.

For durable live data on Render, use a persistent disk if available on the chosen plan, or implement a separately authenticated backup destination. A free service's local filesystem may be ephemeral.

## 5. Safe migration checklist

- [ ] Create/link the Environment Group.
- [ ] Verify required secrets are present in Render (never print them in logs).
- [ ] Download a fresh authenticated data export.
- [ ] Create the replacement service on the intended branch.
- [ ] Attach persistent storage or configure a trusted restore source.
- [ ] Deploy and inspect health/logs.
- [ ] Verify Discord login, web chat, panel authentication, and data presence.
- [ ] Only then retire the old service.

## 6. Rollback

Keep the previous Render service and its disk/backup until the replacement is verified. If deployment fails, route users back to the previous service and inspect logs before retrying. Never delete the only copy of the data during migration.


Last reviewed: automated regression workflow is defined in `.github/workflows/ci.yml`.
