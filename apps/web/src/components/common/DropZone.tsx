import React, { useCallback, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import { XCircle } from "lucide-react";

export function DropZone(props: {
  multiple?: boolean;
  accept?: string[];
  maxSize?: number;
  onAccepted: (files: File[]) => void;
  children: React.ReactNode;
  className?: string;
}): React.ReactElement {
  const { multiple = false, accept, maxSize = 500 * 1024 * 1024, onAccepted, children, className } = props;
  const [dragging, setDragging] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const validate = useCallback((files: FileList | File[]): { ok: File[]; errs: string[] } => {
    const list = Array.from(files);
    const ok: File[] = []; const errs: string[] = [];
    for (const f of list) {
      if (maxSize && f.size > maxSize) errs.push(`${f.name} 超过限制 (${Math.round(maxSize/1024/1024)} MB)`);
      else if (accept && accept.length) {
        const match = accept.some(a => {
          if (a.endsWith("/*")) return f.type.startsWith(a.replace("/*", "/"));
          if (a.startsWith(".")) return f.name.toLowerCase().endsWith(a.toLowerCase());
          return f.type === a;
        });
        if (!match) errs.push(`${f.name} 不支持 (${f.type})`); else ok.push(f);
      } else ok.push(f);
    }
    return { ok: multiple ? ok : ok.slice(0, 1), errs };
  }, [accept, maxSize, multiple]);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault(); setDragging(false);
    const { ok, errs } = validate(e.dataTransfer.files ?? []);
    setErrors(errs);
    if (ok.length) onAccepted(ok);
  };

  return (
    <div className={cn("relative rounded-md border transition-all", className)}
      style={{ borderStyle: dragging ? "solid" : "dashed", borderWidth: "1px", borderColor: dragging ? "var(--accent)" : "var(--border-primary)", backgroundColor: dragging ? "var(--accent-weak)" : "transparent" }}
      onDragOver={e => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      onClick={() => inputRef.current?.click()}
    >
      {children}
      <input
        ref={inputRef}
        type="file"
        multiple={multiple}
        accept={accept?.join(",")}
        className="hidden"
        onChange={e => {
          const { ok, errs } = validate(e.target.files ?? []);
          setErrors(errs); if (ok.length) onAccepted(ok);
          e.target.value = "";
        }}
      />
      <AnimatePresence>
        {errors.length > 0 && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-3 space-y-1 px-4 pb-3">
            {errors.map((e, i) => (
              <div key={i} className="flex items-center gap-2 rounded-md border px-3 py-2 text-xs" style={{ borderColor: "var(--error)", color: "var(--error)", backgroundColor: "rgba(239,68,68,0.08)" }}>
                <XCircle size={14} /> <span>{e}</span>
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
