'use client';
import { ArrowRight } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

// A few words the first time a professor opens a page: one part lights up, one sentence says what
// it is for. It never plays twice by itself. "Guide" in the side bar brings it back.
export interface Tip { /** The part of the page, named there with data-tour. Left out when it is not on the page. */ at: string; text: string }

const ASK = 'marks:guide', key = (id: string) => `guide:${id}`;
/** Plays the guide of the page that is open. False when that page has none. */
export const askForTour = () => !window.dispatchEvent(new Event(ASK, { cancelable: true }));
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return 'off'; } };
const find = (at: string) => [...document.querySelectorAll<HTMLElement>(`[data-tour='${at}']`)].find(e => e.getClientRects().length) ?? null;

export function Tour({ id, tips }: { id: string; tips: Tip[] }) {
  const [live, setLive] = useState<Tip[] | null>(null), [n, setN] = useState(0), spot = useRef<HTMLDivElement>(null), bubble = useRef<HTMLDivElement>(null), next = useRef<HTMLButtonElement>(null), tip = live?.[n];
  const start = useCallback(() => { const there = tips.filter(t => find(t.at)); if (there.length) { setN(0); setLive(there); } }, [tips]);
  const end = useCallback(() => { try { localStorage.setItem(key(id), 'seen'); } catch { /* Without storage it simply plays again next time. */ } setLive(null); }, [id]);
  const go = useCallback(() => (live && n < live.length - 1 ? setN(n + 1) : end()), [live, n, end]);

  useEffect(() => {
    const first = !read(key(id)) && read('guide:off') == null ? setTimeout(() => { if (!document.querySelector('dialog[open]')) start(); }, 900) : undefined;
    const asked = (e: Event) => { if (tips.some(t => find(t.at))) { e.preventDefault(); start(); } };
    window.addEventListener(ASK, asked); return () => { clearTimeout(first); window.removeEventListener(ASK, asked); };
  }, [id, tips, start]);

  useEffect(() => {
    const e = tip && find(tip.at); if (!e) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; let frame = 0, at: number[] | null = null;
    e.scrollIntoView({ block: e.offsetHeight > innerHeight * .6 ? 'start' : 'center', inline: 'nearest', behavior: calm ? 'instant' : 'smooth' }); next.current?.focus({ preventScroll: true });
    const draw = () => {
      const r = e.getBoundingClientRect(), pad = 8, to = [Math.max(6, r.left - pad), Math.max(6, r.top - pad), Math.min(innerWidth - 6, r.right + pad), Math.min(innerHeight - 6, r.bottom + pad)], b = bubble.current, s = spot.current;
      at = at && !calm ? at.map((v, i) => v + (to[i] - v) * .22) : to;
      if (s) { s.style.transform = `translate(${at[0]}px, ${at[1]}px)`; s.style.width = `${Math.max(0, at[2] - at[0])}px`; s.style.height = `${Math.max(0, at[3] - at[1])}px`; }
      if (b) {
        const w = b.offsetWidth, h = b.offsetHeight, gap = 18, below = to[3] + gap + h < innerHeight - 10, above = to[1] - gap - h > 10, mid = Math.min(Math.max(12, to[0] + Math.min(to[2] - to[0], 420) / 2 - w / 2), innerWidth - w - 12);
        const [x, y, side] = below ? [mid, to[3] + gap, 'below'] : above ? [mid, to[1] - gap - h, 'above'] : [(innerWidth - w) / 2, innerHeight - h - 24, 'none'];
        b.style.transform = `translate(${x}px, ${y}px)`; b.dataset.side = String(side); b.style.setProperty('--tip', `${Math.min(w - 28, Math.max(28, to[0] + Math.min(to[2] - to[0], 420) / 2 - Number(x)))}px`);
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    const press = (k: KeyboardEvent) => { if (k.key === 'Escape') end(); if (k.key === 'ArrowRight') go(); }; addEventListener('keydown', press);
    return () => { cancelAnimationFrame(frame); removeEventListener('keydown', press); };
  }, [tip, go, end]);

  if (!tip || !live) return null;
  return <div className="tour" role="dialog" aria-label="Guide" aria-describedby="tour-text">
    <button className="tour-shield" tabIndex={-1} aria-hidden onClick={go} /><div ref={spot} className="tour-spot" />
    <div ref={bubble} className="tour-bubble"><p id="tour-text" key={tip.text} aria-live="polite">{tip.text}</p>
      <div className="row nowrap"><span className="tour-dots" aria-hidden>{live.map((t, i) => <i key={t.at} className={i === n ? 'on' : ''} />)}</span>{n < live.length - 1 && <button className="tour-skip push" onClick={end}>Skip</button>}<button ref={next} className={`btn orange sm${n < live.length - 1 ? '' : ' push'}`} onClick={go}>{n < live.length - 1 ? <>Next<ArrowRight size={16} /></> : 'Got it'}</button></div></div>
  </div>;
}
