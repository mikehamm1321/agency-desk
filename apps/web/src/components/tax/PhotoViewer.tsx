"use client";
// The document beside the values: zoom and rotate. The address is short-lived; when it stops working the viewer asks
// for a new one once.
import { useState } from "react";
import type { Language } from "@agency/core/contracts";
import { COPY } from "@/lib/tax-desk/copy";
import s from "./tax.module.css";

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];

export function PhotoViewer({ url, mimeType, lang, onExpired }: { url: string; mimeType: string; lang: Language; onExpired: () => void }) {
  const c = COPY[lang];
  const [zoom, setZoom] = useState(2); // index into ZOOMS: 1 (fit width)
  const [turn, setTurn] = useState(0);
  const [retried, setRetried] = useState(false);
  const scale = ZOOMS[zoom] ?? 1;
  const pdf = mimeType === "application/pdf";

  return (
    <div>
      {!pdf && (
        <div className={s.photoTools} role="toolbar" aria-label={c.photoH}>
          <button type="button" className={`${s.btn} ${s.quiet} ${s.small}`} onClick={() => setZoom((z) => Math.max(0, z - 1))} disabled={zoom === 0}>{c.zoomOut}</button>
          <button type="button" className={`${s.btn} ${s.quiet} ${s.small}`} onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))} disabled={zoom === ZOOMS.length - 1}>{c.zoomIn}</button>
          <button type="button" className={`${s.btn} ${s.quiet} ${s.small}`} onClick={() => { setZoom(2); setTurn(0); }}>{c.fit}</button>
          <button type="button" className={`${s.btn} ${s.quiet} ${s.small}`} onClick={() => setTurn((t) => (t + 270) % 360)}>{c.rotateLeft}</button>
          <button type="button" className={`${s.btn} ${s.quiet} ${s.small}`} onClick={() => setTurn((t) => (t + 90) % 360)}>{c.rotateRight}</button>
        </div>
      )}
      <div className={s.photoBox} data-testid="photo">
        {pdf ? (
          <iframe src={url} title={c.photoAlt} />
        ) : (
          // A plain img: the address is private and short-lived, so the Next image optimizer must not fetch or cache it.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt={c.photoAlt}
            data-zoom={scale}
            data-turn={turn}
            style={{ width: `${scale * 100}%`, transform: `rotate(${turn}deg)` }}
            onError={() => { if (!retried) { setRetried(true); onExpired(); } }}
            onLoad={() => setRetried(false)}
          />
        )}
      </div>
      {pdf && <p className={s.note}><a href={url} target="_blank" rel="noopener noreferrer">{c.openPdf}</a></p>}
    </div>
  );
}
