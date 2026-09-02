import { useEffect, useRef, useState } from "react";
import { useApiKey } from "../contexts/ApiKeyContext";
import type { WSMessage } from "@airtone/shared";

type Status = "idle" | "connecting" | "open" | "closed" | "error";

export function useTaskRealtime(taskId: string | null | undefined): {
  status: Status;
  last: WSMessage | null;
  lastProgress: number;
  reconnect: () => void;
} {
  const { buildWsUrl } = useApiKey();
  const [status, setStatus] = useState<Status>("idle");
  const [last, setLast] = useState<WSMessage | null>(null);
  const [lastProgress, setLastProgress] = useState(0);
  const sockRef = useRef<WebSocket | null>(null);
  const reconRef = useRef<number>(0);

  const connect = () => {
    if (!taskId) return;
    setStatus("connecting");
    try {
      const proto = typeof window !== "undefined" && window.location.protocol === "https:" ? "wss:" : "ws:";
      const host = typeof window !== "undefined" ? window.location.host : "127.0.0.1:4000";
      const base = `${proto}//${host}`;
      const path = buildWsUrl(`/ws/tasks?EIO=4&transport=websocket`).replace(/^ws(s)?:\/\/[^/]+/, "");
      const ws = new WebSocket(base + path);
      sockRef.current = ws;
      let opened = false;
      ws.onopen = () => {
        setStatus("open"); opened = true;
        try { ws.send(JSON.stringify({ event: "subscribe", data: { taskId } })); } catch {}
      };
      ws.onmessage = (e) => {
        try {
          const text = typeof e.data === "string" ? e.data : "";
          const msg = JSON.parse(text);
          const payload: WSMessage | null = msg?.data ?? (typeof msg?.type === "string" ? msg : null);
          if (payload && typeof (payload as any).type === "string") {
            setLast(payload as WSMessage);
            if ((payload as any).type === "progress") setLastProgress(Number((payload as any).progress) || 0);
          }
        } catch { /* ignore */ }
      };
      ws.onerror = () => setStatus("error");
      ws.onclose = () => {
        setStatus("closed");
        if (opened) reconRef.current = 0;
      };
    } catch { setStatus("error"); }
  };

  useEffect(() => {
    connect();
    const t = setInterval(() => {
      if (!taskId) return;
      const s = sockRef.current;
      if (!s || s.readyState === WebSocket.CLOSED || s.readyState === WebSocket.CLOSING) {
        reconRef.current = Math.min(10, reconRef.current + 1);
        connect();
      }
    }, 3500);
    return () => { clearInterval(t); try { sockRef.current?.close(); } catch {} };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskId]);

  return { status, last, lastProgress, reconnect: connect };
}
