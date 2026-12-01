# AI Training · CRM

Lead tracker for Taron Badalyan's AI trainings. Separate from the Stone Market CRM: its own Vercel
project (`training-crm`) and its own private Vercel Blob store (`training-crm-leads`) — no shared database.

- `index.html`, `app.css`, `app.js` — the app (Armenian UI): kanban by stage, list, dashboard, lead card with notes and history.
- `api/lead.js` — public door for the website form (ai-training page); repeat requests from the same phone join the open lead.
- `api/leads.js` — the CRM data (needs sign-in token).
- `api/login.js` — password (`CRM_PASSWORD`) → 30-day token.
- `api/remind.js` — daily 09:00 Yerevan digest to Telegram (needs `TG_BOT_TOKEN` + `TG_CHAT_ID`).

Env: `CRM_PASSWORD`, `CRON_SECRET`, `BLOB_READ_WRITE_TOKEN` (set by the Blob store), optional `TG_BOT_TOKEN`, `TG_CHAT_ID`.
