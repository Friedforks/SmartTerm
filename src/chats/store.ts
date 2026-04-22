import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { AgentMessage } from "../providers/agent-provider.js";

export interface StoredChat {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: AgentMessage[];
}

export interface ChatSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
}

function getChatsDir(aitermHome = defaultAitermHome()): string {
  return path.join(aitermHome, "chats");
}

function defaultAitermHome(): string {
  return process.env.AITERM_HOME ?? path.join(homedir(), ".aiterm");
}

function ensureDir(dir: string): void {
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
}

function chatPath(id: string, aitermHome = defaultAitermHome()): string {
  return path.join(getChatsDir(aitermHome), `${id}.json`);
}

export function listChatSummaries(aitermHome = defaultAitermHome()): ChatSummary[] {
  const dir = getChatsDir(aitermHome);
  if (!existsSync(dir)) {
    return [];
  }

  const entries = readdirSync(dir).filter((name) => name.endsWith(".json"));
  const summaries: ChatSummary[] = [];

  for (const entry of entries) {
    try {
      const raw = readFileSync(path.join(dir, entry), "utf8");
      const chat = JSON.parse(raw) as Partial<StoredChat>;
      if (!chat || typeof chat.id !== "string") {
        continue;
      }

      summaries.push({
        id: chat.id,
        title: typeof chat.title === "string" ? chat.title : "Untitled",
        createdAt: typeof chat.createdAt === "string" ? chat.createdAt : new Date(0).toISOString(),
        updatedAt: typeof chat.updatedAt === "string" ? chat.updatedAt : new Date(0).toISOString(),
        messageCount: Array.isArray(chat.messages) ? chat.messages.length : 0,
      });
    } catch {
      continue;
    }
  }

  summaries.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  return summaries;
}

export function loadChat(id: string, aitermHome = defaultAitermHome()): StoredChat | null {
  const file = chatPath(id, aitermHome);
  if (!existsSync(file)) {
    return null;
  }

  try {
    const raw = readFileSync(file, "utf8");
    const parsed = JSON.parse(raw) as Partial<StoredChat>;
    if (!parsed || typeof parsed.id !== "string" || !Array.isArray(parsed.messages)) {
      return null;
    }

    return {
      id: parsed.id,
      title: typeof parsed.title === "string" ? parsed.title : "Untitled",
      createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : new Date().toISOString(),
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
      messages: parsed.messages as AgentMessage[],
    };
  } catch {
    return null;
  }
}

export function saveChat(chat: StoredChat, aitermHome = defaultAitermHome()): void {
  ensureDir(getChatsDir(aitermHome));
  const file = chatPath(chat.id, aitermHome);
  writeFileSync(file, `${JSON.stringify(chat, null, 2)}\n`, { mode: 0o600 });
}

export function deleteChat(id: string, aitermHome = defaultAitermHome()): void {
  const file = chatPath(id, aitermHome);
  if (existsSync(file)) {
    unlinkSync(file);
  }
}

export function createChat(title?: string): StoredChat {
  const now = new Date().toISOString();
  return {
    id: randomUUID(),
    title: title?.trim() || "New chat",
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

export function renameChat(id: string, title: string, aitermHome = defaultAitermHome()): StoredChat | null {
  const existing = loadChat(id, aitermHome);
  if (!existing) {
    return null;
  }

  const updated: StoredChat = {
    ...existing,
    title: title.trim() || existing.title,
    updatedAt: new Date().toISOString(),
  };
  saveChat(updated, aitermHome);
  return updated;
}

export function deriveTitleFromFirstUserMessage(chat: StoredChat): string {
  const firstUser = chat.messages.find((m) => m.role === "user");
  if (!firstUser || firstUser.role !== "user") {
    return chat.title;
  }

  const firstLine = firstUser.content.split(/\r?\n/).find((line) => line.trim());
  if (!firstLine) {
    return chat.title;
  }

  const trimmed = firstLine.trim();
  return trimmed.length > 64 ? `${trimmed.slice(0, 64)}…` : trimmed;
}
