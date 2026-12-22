import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { dealService } from "@/services/dealService";

const POLL_INTERVAL_MS = 30_000;
export const UNREAD_CHANGED_EVENT = "connections:unread-changed";

export function useHasUnreadConnections(): { hasUnread: boolean } {
  const { user } = useAuth();
  const [hasUnread, setHasUnread] = useState(false);

  useEffect(() => {
    if (!user?.id) {
      setHasUnread(false);
      return;
    }

    let cancelled = false;

    const fetchOnce = async () => {
      try {
        const data = await dealService.getHasUnreadConnections();
        if (!cancelled) setHasUnread(!!data.has_unread);
      } catch (err) {
        // Passive indicator — never toast. Keep prior value, retry next tick.
        console.error("useHasUnreadConnections fetch failed", err);
      }
    };

    fetchOnce();
    const interval = window.setInterval(fetchOnce, POLL_INTERVAL_MS);
    const onFocus = () => fetchOnce();
    const onChanged = () => fetchOnce();

    window.addEventListener("focus", onFocus);
    window.addEventListener(UNREAD_CHANGED_EVENT, onChanged);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(UNREAD_CHANGED_EVENT, onChanged);
    };
  }, [user?.id]);

  return { hasUnread };
}
