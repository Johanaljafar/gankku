## TEST AGENT PROMPT – IMAGE INTEGRATION RULES ##
- Always use base64-encoded images or real https image URLs for tests.
- Accepted formats: JPEG, PNG, WEBP only. No SVG/BMP/HEIC.
- Do not use blank, solid-color, or uniform-variance images; images must contain real visual features.
- Re-detect MIME after any transformation; extract first frame of animated images.
- Resize large images to reasonable bounds.
- In this app, /api/moderation/check only accepts https://gankku.sbs/... URLs (other hosts are ignored).
