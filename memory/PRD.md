# Gankku Mobile — PRD

## Original problem
"Bangun aplikasi mobile: dari file di atas". No file was attached; the user clarified: build a mobile app for https://gankku.sbs, a WoWonder v3 social network, with multiple users and accounts. Later requests:
- add chat
- use the uploaded logo
- include all the website features
- make it look and work like Instagram

## Architecture
- Expo Router app (Indonesian UI, Instagram-style, brand colours from the logo) → FastAPI proxy (`/api/*`) → WoWonder API v2 at WOWONDER_URL.
- WOWONDER_SERVER_KEY stays on the backend. The app stores the WoWonder access_token in secure storage and sends the `X-User-Id` header.
- Chat message text is decrypted on the backend (AES-128-ECB, keyed by the message time).
- There is no MongoDB data. All content lives on gankku.sbs.

## Implemented (2026-11)
- Login, register and logout. The session is restored on reload or deep link (AuthGate, sessionReady).
- Tabs: Beranda, Jelajah, Aktivitas, Profil.
- **Beranda:** stories bar, Instagram-style post cards with:
  - double-tap like and 6 reactions
  - comments, share (to timeline or as a link), save
  - delete own post, with confirmation
  - photo carousel
- **Stories:** viewer with progress bars, upload of photo or video, delete with confirmation, view count.
- **Chat:** list and chat room (polls every 4s), unread badge in the feed header.
- **Jelajah:** grid of posts and search across users, posts, groups and pages.
- **Profil:** stats, grid, saved tab, edit profile (name, bio, avatar, cover), share profile, menu.
- **Groups and pages:** lists, detail screens, join or like, post into a group or page.
- Notifications in Indonesian.

- (2026-11) Reels tab: vertical paging video feed with autoplay, tap to pause, double-tap like, mute, upload a reel (video post via postFile). Notifications moved to /activity (heart icon in the feed header).
- (2026-11) Story reply: reply bar, heart and quick emoji reactions; the message is sent to chat with story_id and shown in chat with the story thumbnail.

- (2026-11) Record reel: a sheet with 15/30/60s camera recording (camera permission flow: explain, request, blocked with an Open Settings button) or a gallery pick (max 60s).
- (2026-11) Reels Terpopuler: a strip at the top of Jelajah ranked by likes (GET /api/reels/popular, cached for 2 minutes); tapping a card plays that reel first in the Reels tab.

- (2026-11) Chat photos and stickers: camera and gallery photos (max 15 MB), 20 animated Noto emoji stickers (light SVG previews in the picker, the GIF is sent), full-screen photo viewer, "Foto"/"Stiker" previews in the chat list.

- (2026-11) Chat replies: swipe right or long-press a message to quote it (reply_id). Voice messages: hold to record, slide or trash to cancel, max 60s; iOS records WAV, Android AAC; one player plays at a time. Account verification request (/verification: full name, note, ID photo, selfie) opened from the profile menu.

## Backlog
- P1: Reels / video playback in the feed, comment replies and likes, story replies, sending images in chat
- P2: Create a group or page, privacy settings, blocking, Google login, push notifications (only if the user asks)

## Iteration 9 — Events & Funding (DONE)
- Acara (Events): list with filters (Jelajahi/Akan hadir/Tertarik/Diundang/Acara saya/Sudah lewat), detail (Hadir/Tertarik toggles, attendees, share, owner delete), create form with cover. Backend /api/events*.
- Penggalangan dana (Funding): list (Semua/Milik saya), detail with progress & recent donations, create with photo + target, owner delete. Donation payment opens website show_fund page (WoWonder API "pay" type credits without charging, so intentionally not used). Backend /api/funding*.
- Entry: Profile menu → Acara / Penggalangan dana. Amounts shown as Rupiah (assumption).

## Iteration 10 — Legal links & Google login (DONE, Google pending owner setup)
- Privacy Policy / Terms links (gankku.sbs/terms/*) on login, register and profile menu.
- Google login REMOVED at user request (Iteration 11).
- Owner must add preview + production origins as Authorized JavaScript origins / redirect URIs on the Web client. Native needs EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID / IOS client IDs (and add them to backend GOOGLE_CLIENT_IDS).

## Iteration 11 — Google login removed at user request (legal links kept)

## Iteration 12-13 — Delete account (DONE)
- Profile menu → "Hapus akun" → /delete-account: list of data lost, confirm checkbox, password. Backend /api/auth/delete-account verifies password via WoWonder auth (user_id must match) and deletes through that verified session (WoWonder delete-user doesn't check password itself).
- Failed-login limiter (3 per username / 4 global per 10 min) protects against the site's per-IP lockout; site lockout message translated.

## Iteration 14 — Tulisan (Blog + Polling), social embeds, hide & sensitive blur
- Reels tab header: "Reels | Tulisan" switch. Tulisan = Blog articles (gankku.sbs blogs, detail with native blocks + comments) and Polling (from feed; vote; create at /poll-create).
- YouTube/TikTok/Instagram/Facebook links auto-play muted (WebView on native, iframe on web) in blog articles and text posts.
- Post menu "Sembunyikan postingan" (Mongo hidden_posts per user + WoWonder hide_post), filtered from feed/reels/polls.
- AI sensitive blur: /api/moderation/check (Gemini 3 Flash vision, Emergent LLM key, cached in Mongo media_moderation); feed images & reels blurred with "Tetap lihat".

## Iteration 17 — Stories 24h, forgot password, blogs off feed, write blog, push notifications
- /api/stories keeps only stories < 24h old. Feed hides blog-share posts (blog_id).
- /forgot-password screen → /api/auth/forgot-password (WoWonder send-reset-password-email; same reply whether email exists).
- Tulis blog (/blog-create): cover, title (>=10), summary (>=33), category chips (/api/blogs/categories scraped from website), content (paragraphs, social links auto-embed), tags → /api/blogs posts to website requests.php?f=insert-blog using the API session as `user_id` cookie + form hash. Deleting blogs via site not possible (delete-my-blog returns []) — test blog id 9 remains.
- Push (Emergent managed): backend push.py (/api/register-push verified via token→user mapping saved at login in Mongo `sessions`; poller every 60s over Mongo push_users sends new WoWonder notifications + unread message count). Frontend PushManager in _layout. Needs google-services.json from user + build. EMERGENT_PUSH_KEY=placeholder in preview.
