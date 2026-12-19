import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/aoh/integrations/supabase/client";
import type { Role, User } from "@/aoh/types";

type Row = Record<string, unknown>;
const text = (v: unknown) => (v == null ? "" : String(v));

function mapDirectoryUser(row: Row): User | null {
  const id = text(row.id);
  if (!id) return null;
  const role = (text(row.role) || "Student") as Role;
  return {
    id,
    name: text(row.name) || text(row.email) || "Portal member",
    email: text(row.email),
    phone: text(row.phone),
    role,
    status: "Active",
    joinedDate: "",
    title: row.title ? text(row.title) : undefined,
    bio: row.bio ? text(row.bio) : undefined,
    avatarUrl: row.avatar_url ? text(row.avatar_url) : undefined,
    isOnline: row.is_online === true,
    lastSeenAt: row.last_seen_at ? text(row.last_seen_at) : null,
    programIds: [],
    cohortIds: [],
  };
}

/** Safe directory of active members for messaging (works for every role). */
export async function fetchMessagingDirectory(): Promise<User[]> {
  try {
    const { data, error } = await supabase.rpc("messaging_directory");
    if (error || !Array.isArray(data)) return [];
    return (data as Row[]).map(mapDirectoryUser).filter((u): u is User => Boolean(u));
  } catch {
    return [];
  }
}

/** Fill missing directory fields from the RPC without losing full profile data. */
export function mergeMessagingUsers(base: User[], extra: User[]): User[] {
  const map = new Map(base.map((user) => [user.id, user]));
  for (const other of extra) {
    const existing = map.get(other.id);
    if (!existing) {
      map.set(other.id, other);
      continue;
    }
    map.set(other.id, {
      ...existing,
      name: existing.name || other.name,
      email: existing.email || other.email,
      phone: existing.phone || other.phone,
      role: existing.role || other.role,
      avatarUrl: existing.avatarUrl || other.avatarUrl,
      title: existing.title || other.title,
      bio: existing.bio || other.bio,
      isOnline: existing.isOnline ?? other.isOnline,
      lastSeenAt: existing.lastSeenAt ?? other.lastSeenAt,
    });
  }
  return Array.from(map.values());
}

/** React hook: base users plus the messaging directory RPC. */
export function useMessagingDirectory(base: User[], enabled = true): User[] {
  const [extra, setExtra] = useState<User[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void fetchMessagingDirectory().then((rows) => {
      if (alive && rows.length) setExtra(rows);
    });
    return () => {
      alive = false;
    };
  }, [enabled]);
  return useMemo(() => mergeMessagingUsers(base, extra), [base, extra]);
}
