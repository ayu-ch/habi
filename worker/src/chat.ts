// ─────────────────────────────────────────────────────────────
// TALK conversations for the self-hosted path, one Durable Object per
// user (SQLite-backed, Workers Free plan). Gemini can store a chat on
// Google's side. vLLM can't, so the history lives here and is sent with
// every request.
// ─────────────────────────────────────────────────────────────
import { DurableObject } from 'cloudflare:workers';
import type { Message } from './messages';

/** A chat this old is gone, like a stored Gemini chat on the free tier. */
const TTL_MS = 24 * 60 * 60_000;
/** Chats kept per user. The app starts a new one every 15 messages. */
const MAX_CHATS = 10;

interface Stored {
  updated: number;
  messages: Message[];
}

export class Chat extends DurableObject {
  /** The chat's messages, or null if it doesn't exist or has expired. */
  async load(session: string): Promise<Message[] | null> {
    const chat = await this.ctx.storage.get<Stored>(`s:${session}`);
    return chat && Date.now() - chat.updated < TTL_MS ? chat.messages : null;
  }

  async save(session: string, messages: Message[]): Promise<void> {
    const now = Date.now();
    await this.ctx.storage.put<Stored>(`s:${session}`, { updated: now, messages });

    // Drop expired chats and all but the newest few.
    const all = [...(await this.ctx.storage.list<Stored>({ prefix: 's:' }))].sort((a, b) => b[1].updated - a[1].updated);
    const drop = all.filter(([, c], i) => i >= MAX_CHATS || now - c.updated >= TTL_MS).map(([key]) => key);
    if (drop.length) await this.ctx.storage.delete(drop);
  }
}
