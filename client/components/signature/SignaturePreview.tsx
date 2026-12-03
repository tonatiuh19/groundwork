import { useEffect, useRef, useState } from "react";

/** A signature as the recipient sees it: isolated iframe (sandboxed, no scripts), grows to its content. */
export default function SignaturePreview({ html, title }: { html: string; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(120);
  const doc = `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>body{margin:12px;background:#fff;}</style></head><body>${html}</body></html>`;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const h = el.contentDocument?.body?.scrollHeight;
      if (h) setHeight(Math.min(900, h + 24));
    };
    el.addEventListener("load", fit);
    return () => el.removeEventListener("load", fit);
  }, [html]);
  return <iframe ref={ref} title={title} className="gw-sig-preview" sandbox="allow-same-origin allow-popups" srcDoc={doc} style={{ height }} />;
}
