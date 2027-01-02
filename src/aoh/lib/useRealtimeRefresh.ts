import { useEffect, useRef } from "react";
import { supabase } from "@/aoh/integrations/supabase/client";

export type LiveTable = string | { table: string; filter?: string };

/**
 * Subscribe to postgres changes on one or more tables and call `onChange`
 * after a short debounce. Used by views that load data directly instead of
 * reading from AppContext.
 */
export function useRealtimeRefresh(
  channelName: string,
  tables: LiveTable[],
  onChange: () => void,
  enabled = true,
) {
  const callback = useRef(onChange);
  callback.current = onChange;
  const instance = useRef(`${Math.random().toString(36).slice(2, 10)}`);
  const tablesKey = JSON.stringify(tables);

  useEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;
    const channel = supabase.channel(`aoh-refresh-${channelName}-${instance.current}`);
    for (const entry of tables) {
      const table = typeof entry === "string" ? entry : entry.table;
      const filter = typeof entry === "string" ? undefined : entry.filter;
      const config = filter
        ? { event: "*" as const, schema: "public", table, filter }
        : { event: "*" as const, schema: "public", table };
      channel.on("postgres_changes", config, () => {
        if (timer) window.clearTimeout(timer);
        timer = window.setTimeout(() => callback.current(), 400);
      });
    }
    channel.subscribe();
    return () => {
      if (timer) window.clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelName, tablesKey, enabled]);
}
