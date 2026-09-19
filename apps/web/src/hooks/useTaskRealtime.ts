import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { useApiKey } from "../contexts/ApiKeyContext";
import type { WSMessage } from "@airtone/shared";

type Status = "idle" | "connecting" | "open" | "closed" | "error";

export function useTaskRealtime(taskId: string | null | undefined): {
  status: Status;
  last: WSMessage | null;
  lastProgress: number;
  reconnect: () => void;
} {
  const { apiKey } = useApiKey();
  const [status, setStatus] = useState<Status>("idle");
  const [last, setLast] = useState<WSMessage | null>(null);
  const [lastProgress, setLastProgress] = useState(0);
  const sockRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!taskId) return;

    setStatus("connecting");
    const socket = io({
      path: "/ws/tasks",
      transports: ["websocket"],
      query: apiKey ? { api_key: apiKey } : {},
    });
    sockRef.current = socket;

    // 页面卸载/刷新时主动断开，避免后端此时仍在 push 触发 Vite 代理的 EPIPE
    const handleBeforeUnload = () => {
      try { socket.disconnect(); } catch {}
    };
    window.addEventListener("beforeunload", handleBeforeUnload);

    socket.on("connect", () => {
      setStatus("open");
      socket.emit("subscribe", { taskId });
    });

    socket.on("message", (msg: WSMessage) => {
      if (!msg || typeof msg.type !== "string") return;
      setLast(msg);
      if (msg.type === "progress") setLastProgress(Number(msg.progress) || 0);
    });

    socket.on("disconnect", () => setStatus("closed"));
    socket.on("connect_error", () => setStatus("error"));

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      socket.removeAllListeners();
      socket.disconnect();
      sockRef.current = null;
    };
  }, [taskId, apiKey]);

  const reconnect = () => {
    sockRef.current?.connect();
  };

  return { status, last, lastProgress, reconnect };
}
