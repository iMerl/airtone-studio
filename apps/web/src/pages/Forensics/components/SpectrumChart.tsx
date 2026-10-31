import React, { useEffect, useRef } from "react";

/**
 * 轻量频谱预览（纯 canvas，不引入图表库）。
 * values 为相对峰值的 dB（约 -100..0）。
 */
export function SpectrumChart({ values, height = 160 }: { values: number[]; height?: number }): React.ReactElement {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 720;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const accent = getComputedStyle(canvas).getPropertyValue("--accent").trim() || "#f59e0b";
    const border = getComputedStyle(canvas).getPropertyValue("--border-primary").trim() || "#2a2a2e";

    // 网格
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const y = (height / 4) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    if (!values.length) return;

    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, accent);
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    ctx.beginPath();
    const step = width / Math.max(1, values.length - 1);
    values.forEach((v, i) => {
      const norm = Math.max(0, Math.min(1, (v + 80) / 80));
      const x = i * step;
      const y = height - norm * height;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.beginPath();
    values.forEach((v, i) => {
      const norm = Math.max(0, Math.min(1, (v + 80) / 80));
      const x = i * step;
      const y = height - norm * height;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }, [values, height]);

  return <canvas ref={ref} style={{ width: "100%", height }} />;
}
