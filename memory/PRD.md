# Gankku Mobile — PRD

## Original problem
"Bangun aplikasi mobile: dari file di atas" → no file attached; user clarified: build a mobile app for https://gankku.sbs (a WoWonder v3 social network), multi-user with accounts.

## Architecture
- Expo Router app (Indonesian UI, sage green theme) → FastAPI proxy (`/api/*`) → WoWonder API v2 at WOWONDER_URL.
- WOWONDER_SERVER_KEY is kept in the backend only; the app stores the user's WoWonder access_token in secure storage.
- No MongoDB data. All content lives on gankku.sbs.

## Implemented (2026-06)
- Login / register / logout (real gankku.sbs accounts)
- Beranda feed with infinite scroll, pull to refresh, like toggle, "Buat Post" button
- Create post (text + photo) as a modal
- Post detail with comments + sticky comment input
- Profile tab (cover, avatar, stats, posts, logout); other user profiles with follow/unfollow
- Notifications list
- Common site errors translated to Indonesian

## Backlog
- P1: Chat / messages (WoWonder get_chats, send-message)
- P1: Stories, search for users and posts
- P1: Edit profile and avatar
- P2: Multiple reactions, share, groups/pages, Google login
