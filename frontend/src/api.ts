import { uploadForm, LocalFile } from "@/src/utils/upload";

const BASE = `${process.env.EXPO_PUBLIC_BACKEND_URL}/api`;

let token: string | null = null;
let currentUserId: string | null = null;
let onUnauthorized: (() => void) | null = null;
let markReady: () => void = () => {};
// Requests wait until the saved session has been read from storage.
const sessionReady = new Promise<void>((resolve) => {
  markReady = resolve;
});

export function setApiToken(t: string | null, userId: string | null = null) {
  token = t;
  currentUserId = userId;
}
export function markSessionReady() {
  markReady();
}
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function handle<T>(res: Response, sentToken: string | null = null): Promise<T> {
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    // Only sign out when the rejected request carried the token that is still current
    // (a request fired before the session hydrated must not wipe the saved login).
    if (res.status === 401 && onUnauthorized && sentToken && sentToken === token) onUnauthorized();
    const detail = data?.detail;
    throw new ApiError(typeof detail === "string" ? detail : "Terjadi kesalahan, coba lagi", res.status);
  }
  return data as T;
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  await sessionReady;
  const sentToken = token;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (currentUserId) headers["X-User-Id"] = currentUserId;
  const res = await fetch(`${BASE}${path}`, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  return handle<T>(res, sentToken);
}

function authHeaders(): Record<string, string> {
  const h: Record<string, string> = {};
  if (token) h.Authorization = `Bearer ${token}`;
  if (currentUserId) h["X-User-Id"] = currentUserId;
  return h;
}

/** Multipart POST; fields only (no file) uses plain FormData. */
export async function upload<T>(path: string, fields: Record<string, string>, files: Record<string, LocalFile> = {}) {
  const sentToken = token;
  if (Object.keys(files).length > 0) {
    const res = await uploadForm(`${BASE}${path}`, { fields, files, headers: authHeaders() });
    return handle<T>(res as unknown as Response, sentToken);
  }
  const form = new FormData();
  Object.entries(fields).forEach(([k, v]) => form.append(k, v));
  const res = await fetch(`${BASE}${path}`, { method: "POST", body: form, headers: authHeaders() });
  return handle<T>(res, sentToken);
}

export function createPost(text: string, photo?: LocalFile, target: { group_id?: string; page_id?: string } = {}) {
  const fields: Record<string, string> = { text, privacy: "0" };
  if (target.group_id) fields.group_id = target.group_id;
  if (target.page_id) fields.page_id = target.page_id;
  return upload<Post>("/posts", fields, photo ? { photo } : {});
}

export const REACTIONS: { id: string; emoji: string; label: string }[] = [
  { id: "1", emoji: "👍", label: "Suka" },
  { id: "2", emoji: "❤️", label: "Cinta" },
  { id: "3", emoji: "😂", label: "Haha" },
  { id: "4", emoji: "😮", label: "Wow" },
  { id: "5", emoji: "😢", label: "Sedih" },
  { id: "6", emoji: "😡", label: "Marah" },
];

export type Story = { id: string; type: "image" | "video"; media: string; thumbnail: string; description: string; time: number; view_count: number };
export type StoryGroup = { user: User; stories: Story[] };

export type Group = {
  id: string;
  title: string;
  username: string;
  avatar: string;
  cover: string;
  about: string;
  members: number;
  is_joined: boolean;
  is_owner: boolean;
  privacy: string;
  category: string;
};

export type Page = {
  id: string;
  title: string;
  username: string;
  avatar: string;
  cover: string;
  about: string;
  likes: number;
  is_liked: boolean;
  is_owner: boolean;
  category: string;
};

export type EventItem = {
  id: string;
  name: string;
  location: string;
  description: string;
  start_date: string; // YYYY-MM-DD
  start_time: string; // HH:MM
  end_date: string;
  end_time: string;
  cover: string;
  url: string;
  is_owner: boolean;
  is_going: boolean;
  is_interested: boolean;
  going_count: number;
  interested_count: number;
  host: User;
  going_users?: User[];
};

export type Fund = {
  id: string;
  hashed_id: string;
  title: string;
  description: string;
  amount: number;
  raised: number;
  percent: number;
  donations: number;
  image: string;
  time: number;
  url: string; // website page where donations are paid
  is_owner: boolean;
  user: User;
  recent_donations?: { user: User; amount: number; time: number }[];
};

export type User = {
  id: string;
  username: string;
  name: string;
  avatar: string;
  cover: string;
  about: string;
  verified: boolean;
  is_following: number;
  post_count: number;
  followers_count: number;
  following_count: number;
};

export type Post = {
  id: string;
  text: string;
  images: string[];
  time: number;
  time_text: string;
  author: User;
  reactions_count: number;
  is_reacted: boolean;
  reaction_type: string;
  comments_count: number;
  shares_count: number;
  url: string;
  is_saved: boolean;
  video: string;
  video_thumb: string;
  poll: Poll | null;
};

export type Poll = { options: { id: string; text: string; votes: number; percent: number }[]; total: number; voted_id: string };

export type BlogBlock =
  | { type: "text"; text: string }
  | { type: "heading"; text: string }
  | { type: "image"; url: string }
  | { type: "link"; url: string };

export type Blog = {
  id: string;
  title: string;
  description: string;
  thumbnail: string;
  category: string;
  views: number;
  posted: string;
  time: number;
  url: string;
  author: User;
  blocks?: BlogBlock[];
  tags?: string[];
};

export type Comment = { id: string; text: string; time: number; author: User };

export type Message = {
  id: string;
  text: string;
  time: number;
  from_me: boolean;
  seen: boolean;
  media: string;
  sticker: string;
  audio: string;
  reply: { id: string; text: string; from_me: boolean; media: string; sticker: string; audio?: string } | null;
  has_attachment: boolean;
  story: { id: string; thumbnail: string } | null;
  pending?: boolean;
};

export type Chat = { user: User; online: boolean; unread: number; time: number; last_message: Message | null };

export type Notification = {
  id: string;
  type: string;
  text: string;
  time: number;
  seen: boolean;
  post_id: string;
  notifier: User;
};
