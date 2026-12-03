# Chithila Transport PO Portal

Full-stack logistics portal for **Chithila Transport Services** (`chithilatransport.lk`) to automate:
- **Email Ingestion (Gmail OAuth 2.0 + Titan Mail IMAP/SMTP):** Reads `CHITHILA PO REPORT` tables from `@advantis.world`, tracks reminder threads (`2nd Reminder!!!!`), and preserves full `To` / `Cc` / `Message-ID` / `threadId` metadata.
- **Mobile-First Driver Scanner (`/driver`):** Separate driver accounts created from the Admin Panel. Drivers scan & tag **Gate Pass**, **BOI Pass**, **Highway Pass**, **Cusdec**, **Delivery Note / POD**, and **Seal Photos** straight from their phone camera.
- **WhatsApp + OpenRouter Low-Cost AI:** Matches forwarded WhatsApp messages (`Po 6530010932`, lorry numbers like `DAC-1694` or `41-4239`) and classifies documents via OpenRouter (`google/gemini-2.5-flash-lite` default).
- **Auto-ZIP & Reply-All Engine:** Bundles documents strictly as `Po <PO_NUMBER>.zip`, saves backups to Supabase Storage or Dokploy persistent volume, and sends corporate HTML emails with an editable **Chithila Transport Services** signature.

---

## 1. Quick Local Start (Demo Mode — Zero Credentials Needed)

```bash
cp .env.example .env.local
# Ensure DEMO_MODE=true in .env.local
npm install
npm run dev
```

1. Open `http://localhost:3000/login`
2. Sign in as **Office / Admin**: username `admin`, PIN `2580`
3. Click **Load Demo Data** in the top bar:
   - Seeds sample Hayleys POs (`6530010674`, `6530010672` on `DAC-1694` with `2nd Reminder`, plus `6530010932` and `6530010525` on `41-4239`).
   - Creates sample driver accounts: `kasun` (PIN `1111`, lorry `41-4239`) and `nimal` (PIN `2222`, lorry `DAC-1694`).
4. Test the **Driver View** (`/driver`), upload a photo/PDF tagged as `Gate Pass` or `BOI Pass`, then return to **Admin Dashboard** (`/dashboard`), review the staged files, preview the HTML signature, and click **Zip & Reply All to Hayleys** to generate and download `Po <PO_NUMBER>.zip`.

---

## 2. Hosting on Dokploy + Built-In PostgreSQL + WhatsApp QR (`chithilatransport.lk`)

1. Push `chithila-po-portal` to GitHub / GitLab.
2. In **Dokploy**, create a **Compose** service pointing to `docker-compose.yml` — this launches 3 containers together:
   - **`postgres`** (`postgres:16-alpine`): Self-hosted PostgreSQL database inside your Dokploy panel, auto-initialized with `schema.sql`!
   - **`chithila-po-portal`**: Next.js app on port `3000` with persistent volume `/app/data` for uploaded files and `Po <PO_NUMBER>.zip` backups.
   - **`whatsapp-bridge`**: Lightweight Baileys WhatsApp Web bridge — open **WhatsApp + OpenRouter AI** tab in the Admin Dashboard and scan the QR code once with your phone!
3. Attach your domain `chithilatransport.lk` (or `portal.chithilatransport.lk`) to `chithila-po-portal:3000` with **HTTPS / Let's Encrypt** enabled.
4. Set environment variables (`DEMO_MODE=false`, strong `AUTH_SECRET`, `ADMIN_PIN`, `OPENROUTER_API_KEY`, `DISCORD_WEBHOOK_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `TITAN_EMAIL`, `TITAN_PASSWORD`).
5. **Automated Email Sync Cron in Dokploy:**
   - Schedule a Dokploy Cron / Uptime check hitting:
     `GET https://chithilatransport.lk/api/cron/sync` with header `Authorization: Bearer <CRON_SECRET>` every 5 minutes.

---

## 3. Google Cloud Console OAuth Setup (Gmail `chithilatransport01@gmail.com`)

1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create a project (e.g. `Chithila Transport PO Portal`).
2. Navigate to **APIs & Services -> Library**, search for **Gmail API**, and click **Enable**.
3. Go to **APIs & Services -> OAuth consent screen**:
   - Choose **External** (or Internal if using Google Workspace).
   - App name: `Chithila Transport PO Portal`.
   - Add Scopes:
     - `https://www.googleapis.com/auth/gmail.readonly`
     - `https://www.googleapis.com/auth/gmail.send`
     - `https://www.googleapis.com/auth/gmail.modify`
     - `https://www.googleapis.com/auth/userinfo.email`
   - Under **Test users** (while in Testing mode), add `chithilatransport01@gmail.com`.
4. Go to **APIs & Services -> Credentials -> Create Credentials -> OAuth client ID**:
   - Application type: **Web application**.
   - Authorized redirect URI:
     - Local: `http://localhost:3000/api/auth/gmail/callback`
     - Production: `https://chithilatransport.lk/api/auth/gmail/callback`
5. Copy `Client ID` and `Client secret` into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, set `GOOGLE_REDIRECT_URI`, then open `/settings` and click **Connect Gmail Account**.

---

## 4. Titan Mail (`@chithilatransport.lk`) Setup

To sync & Reply-All from your `@chithilatransport.lk` Titan mailbox alongside Gmail:
1. Set in Dokploy Environment:
   ```env
   TITAN_ENABLED=true
   TITAN_EMAIL=dispatch@chithilatransport.lk
   TITAN_PASSWORD=your-titan-mailbox-password
   TITAN_IMAP_HOST=imap.titan.email
   TITAN_IMAP_PORT=993
   TITAN_SMTP_HOST=smtp.titan.email
   TITAN_SMTP_PORT=465
   ```
2. Click **Sync Gmail / Titan Now** on the dashboard.

---

## 5. Supabase Setup (Optional Cloud PostgreSQL & Storage)

1. Create a Supabase project.
2. Open **SQL Editor** and run `schema.sql`.
3. Go to **Storage -> New Bucket**, create private bucket `po-zips`.
4. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.

---

## 6. OpenRouter AI & WhatsApp Connection

- **OpenRouter:** Add `OPENROUTER_API_KEY` (and select model in `/settings`, default `google/gemini-2.5-flash-lite`).
- **WhatsApp Cloud API:** Point Meta Webhook to `https://chithilatransport.lk/api/webhooks/whatsapp` using `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_ACCESS_TOKEN`, and `WHATSAPP_PHONE_NUMBER_ID`.
- **Self-Hosted WhatsApp Web Bridge (Dokploy):** Any Baileys/Evolution worker can POST multipart form data (`senderPhone`, `senderName`, `messageText`, `files`) to `https://chithilatransport.lk/api/whatsapp/ingest` with header `x-bridge-secret: <WHATSAPP_BRIDGE_SECRET>`.
