import { uploadForm, LocalFile } from "@/src/utils/upload";

const BASE = `${process.env.EXPO_PUBLIC_BACKEND_URL}/api`;

let token: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setApiToken(t: string | null) {
  token = t;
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

async function handle<T>(res: Response): Promise<T> {
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    if (res.status === 401 && onUnauthorized) onUnauthorized();
    const detail = data?.detail;
    throw new ApiError(typeof detail === "string" ? detail : "Terjadi kesalahan, coba lagi", res.status);
  }
  return data as T;
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  return handle<T>(res);
}

export async function createPost(text: string, photo?: LocalFile) {
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  if (photo) {
    const res = await uploadForm(`${BASE}/posts`, { fields: { text, privacy: "0" }, files: { photo }, headers });
    return handle<Post>(res as unknown as Response);
  }
  const form = new FormData();
  form.append("text", text);
  form.append("privacy", "0");
  const res = await fetch(`${BASE}/posts`, { method: "POST", body: form, headers });
  return handle<Post>(res);
}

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
};

export type Comment = { id: string; text: string; time: number; author: User };

export type Notification = {
  id: string;
  type: string;
  text: string;
  time: number;
  seen: boolean;
  post_id: string;
  notifier: User;
};
