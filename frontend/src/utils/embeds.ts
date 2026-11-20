export type Embed = { provider: "youtube" | "tiktok" | "instagram" | "facebook"; src: string; aspect: number; url: string };

const URL_RE = /https?:\/\/[^\s<>"')]+/gi;

/** Turns a YouTube / TikTok / Instagram / Facebook link into an auto-playing (muted) embed, or null. */
export function parseEmbed(url: string): Embed | null {
  let m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|live\/|shorts\/)|youtu\.be\/)([\w-]{11})/i.exec(url);
  if (m) {
    return { provider: "youtube", url, aspect: /shorts\//i.test(url) ? 9 / 16 : 16 / 9, src: `https://www.youtube.com/embed/${m[1]}?autoplay=1&mute=1&playsinline=1&rel=0` };
  }
  m = /tiktok\.com\/(?:@[^/]+\/video|embed\/v2|player\/v1)\/(\d+)/i.exec(url);
  if (m) return { provider: "tiktok", url, aspect: 9 / 16, src: `https://www.tiktok.com/player/v1/${m[1]}?autoplay=1&muted=1&loop=1&rel=0` };
  m = /instagram\.com\/(p|reels?|tv)\/([\w-]+)/i.exec(url);
  if (m) return { provider: "instagram", url, aspect: 0.62, src: `https://www.instagram.com/${m[1].startsWith("reel") ? "reel" : m[1]}/${m[2]}/embed/` };
  if (/(facebook\.com\/(?:.+\/videos\/|watch|reel\/|share\/[rv]\/)|fb\.watch\/)/i.test(url)) {
    const vertical = /\/reel\/|\/share\/r\//i.test(url);
    return { provider: "facebook", url, aspect: vertical ? 9 / 16 : 16 / 9, src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&autoplay=true&mute=true&show_text=false` };
  }
  return null;
}

export function findEmbed(text: string): Embed | null {
  for (const u of text.match(URL_RE) ?? []) {
    const e = parseEmbed(u);
    if (e) return e;
  }
  return null;
}

export const PROVIDER_LABEL: Record<Embed["provider"], string> = { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram", facebook: "Facebook" };
