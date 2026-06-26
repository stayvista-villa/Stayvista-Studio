# StayVista Content Production Studio — Codebase Guide

This is an internal luxury villa content generation tool for StayVista. It generates Instagram reels, carousels, and static posts from property photos using AI. Deployed on Railway.

---

## Stack

- **Backend**: Node.js + Express (`server.js`)
- **Frontend**: Vanilla JS + Tailwind CDN (`public/index.html`, `public/js/`)
- **AI**: Anthropic Claude (`claude-sonnet-4-5-20250929`) for scene analysis and captions, Gemini as fallback
- **Video generation**: WaveSpeed Seedance v1.5 Pro (image-to-video, $0.26/clip)
- **Video assembly**: FFmpeg (via nixpacks on Railway)
- **Queue**: BullMQ + Redis (async reel generation — Railway Redis plugin)
- **Database**: Supabase (Postgres) — `users` and `reel_jobs` tables
- **Email**: Nodemailer via Gmail SMTP port 465 SSL

---

## Auth Flow

- Frontend stores email in `sessionStorage` after login (`public/js/app.js` → `signInWithEmail`)
- Every API request sends `Authorization: Bearer <email>` header
- `middleware/auth.js` validates the email contains `stayvista`, auto-creates user in Supabase `users` table on first login
- `server.js` applies auth middleware to `/api/generate` and `/api/generate-async`

---

## Content Generation Flow

### Reel
1. User uploads 5 photos + picks campaign + optional prompt → `POST /api/generate`
2. `api/generateAsync.js` enqueues a BullMQ job in `services/videoQueue.js`
3. Worker runs:
   - `services/intentParser.js` — parses user prompt for per-image motion hints
   - `services/sceneAnalyzer.js` — Claude analyzes each photo: scene type, camera motion, headline, video prompt
   - `services/generationRouter.js` → `services/wavespeed.js` — sends video prompt to WaveSpeed, gets 5 clips back
   - `services/captionGenerator.js` — Claude sees all images + scene data, writes Instagram caption + hashtags
   - `api/assemble.js` → FFmpeg — normalizes clips, overlays text/logo/gradient, xfade transitions, adds music, outputs final reel MP4
4. Result saved to Supabase `reel_jobs`, email sent via `services/mailer.js`
5. Frontend polls `GET /api/job/:id` until done, then shows download

### Carousel
1. User uploads up to 10 photos → same `/api/generate` flow
2. No video generation — Claude analyzes scenes for headlines only
3. `public/js/canvasRenderer.js` renders slides client-side on Canvas:
   - Slide 1: cover (headline + subheading)
   - Middle slides: feature (villa name + location only, no headline)
   - Last slide: CTA ("Book your stay at" + "www.stayvista.com")

### Static Post
1. User uploads 1 photo → same flow
2. Claude writes a 5-8 word hook line
3. `canvasRenderer.js` renders: hook centered-bottom, villa name + location below it, logo top-right

---

## Key Files

| File | Purpose |
|------|---------|
| `server.js` | Express routes, auth middleware wiring |
| `middleware/auth.js` | Email auth, auto user creation in Supabase |
| `api/generateAsync.js` | Main generation endpoint, BullMQ enqueue + sync fallback |
| `api/assemble.js` | FFmpeg reel assembly — clips → text overlay → xfade → music |
| `services/videoQueue.js` | BullMQ workers for generation and assembly |
| `services/sceneAnalyzer.js` | Claude scene analysis — `SCENE_PROMPT_REEL` and `SCENE_PROMPT_STATIC` |
| `services/captionGenerator.js` | Claude caption + hashtag generation, sees actual images |
| `services/intentParser.js` | Extracts per-image motion hints from user prompt |
| `services/generationRouter.js` | Routes to WaveSpeed or Veo based on availability |
| `services/wavespeed.js` | WaveSpeed Seedance API calls |
| `services/mailer.js` | Nodemailer Gmail SMTP — sends reel-only completion emails |
| `services/supabase.js` | Supabase client init |
| `public/js/canvasRenderer.js` | Client-side Canvas rendering for carousel + static post |
| `public/js/app.js` | Main frontend logic — steps, polling, result display |
| `public/js/api.js` | Frontend fetch helpers with auth headers |
| `brands.json` | Brand configs (stayvista, vieda, vaana, grams) |

---

## Environment Variables (Railway)

```
Anthropic_api=          # Anthropic Claude API key
WAVESPEED_API_KEY=      # WaveSpeed API key
SUPABASE_URL=           # Supabase project URL
SUPABASE_ANON_KEY=      # Supabase anon key (or service role key to bypass RLS)
SUPABASE_SERVICE_ROLE_KEY=  # Preferred — bypasses RLS
REDIS_URL=              # Railway Redis plugin URL (rediss://)
SMTP_USER=              # Gmail address used to send emails
SMTP_PASS=              # Gmail app password (not account password)
SMTP_FROM=              # Display name + email e.g. "StayVista Content Tool <x@gmail.com>"
PUBLIC_URL=             # Your Railway app URL e.g. https://yourapp.railway.app (for email download links)
GEMINI_API_KEY=         # Optional — Gemini fallback for scene analysis
```

---

## Supabase Tables

### `users`
| Column | Type | Notes |
|--------|------|-------|
| id | text | email used as ID |
| email | text | |
| name | text | auto-generated from email |
| role | text | `editor` |
| lastLoginAt | timestamp | |

### `reel_jobs`
| Column | Type | Notes |
|--------|------|-------|
| id | text | job ID e.g. `gen_abc123` |
| userId | text | references users.id |
| brandId | text | e.g. `stayvista` |
| status | text | `pending` → `processing` → `done` / `failed` |
| format | text | `reel` / `carousel` / `static` |
| result | jsonb | full result payload |
| emailSent | boolean | |
| completedAt | timestamp | |

RLS is **disabled** on both tables — auth is handled by the middleware.

---

## FFmpeg Reel Assembly

- Each clip: trimmed to **2.5s** (clip 1, the hook) or **3.5s** (clips 2-5)
- Text overlay per clip: headline + location pill on clip 1, headline on clips 2-5
- Logo overlaid top-right on every clip
- Gradient PNG overlaid for scrim
- xfade transitions (0.3s fade) between all clips
- End card appended (stayvista branded)
- Background music mixed at 0.28 volume, fades out 2s before end

---

## Local Development

```bash
npm install
# create .env with variables above
npm run dev
# visit http://localhost:3000
```

Redis is optional locally — falls back to synchronous generation if unavailable.

---

## Deployment

Deployed on Railway. `nixpacks.toml` installs FFmpeg. Push to main branch triggers redeploy.

Email only sends for **reel** format — not carousel or static.
