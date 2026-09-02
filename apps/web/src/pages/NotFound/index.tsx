import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, SearchX } from "lucide-react";

export function NotFoundPage(): React.ReactElement {
  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center justify-center px-6 py-20 text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-full border mb-5"
        style={{ borderColor: "var(--accent)", backgroundColor: "var(--accent-weak)", color: "var(--accent)", boxShadow: "var(--glow)" }}>
        <SearchX size={36} />
      </div>
      <div className="label-mono mb-2">404 · NOT FOUND</div>
      <h1 className="text-4xl font-light tracking-tight mb-2" style={{ color: "var(--fg-primary)" }}>页面未找到</h1>
      <p className="text-sm mb-6" style={{ color: "var(--fg-secondary)" }}>你访问的路由不存在，可能已被移动或删除。</p>
      <Link to="/dashboard" className="btn-primary min-w-[200px]"><ArrowLeft size={14} /> 回到总览中心</Link>
    </div>
  );
}
