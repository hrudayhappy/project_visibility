'use client';
import { AlertCircle, Check, ChevronDown, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Result } from '@/server/problem';

/* ---------- short messages at the foot of the page ---------- */
interface Toast { id: number; text: string; act?: { label: string; run: () => void } }
const Toasts = createContext<(text: string, act?: Toast['act']) => void>(() => {});
export const useToast = () => useContext(Toasts);
export function ToastHost({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]), next = useRef(1);
  const show = useCallback((text: string, act?: Toast['act']) => {
    const id = next.current++;
    setList(l => [...l.slice(-1), { id, text, act }]);
    setTimeout(() => setList(l => l.filter(t => t.id !== id)), act ? 10000 : 4500);
  }, []);
  return <Toasts value={show}>{children}
    <div className="toasts" role="status">{list.map(t => <div key={t.id} className="toast"><Check size={18} />{t.text}{t.act && <button onClick={() => { t.act!.run(); setList(l => l.filter(x => x.id !== t.id)); }}>{t.act.label}</button>}</div>)}</div>
  </Toasts>;
}

/** False while the page is still loading its code. What someone types before that would show, but nothing would save it. */
export const useReady = () => useSyncExternalStore(() => () => {}, () => true, () => false);

/** Runs an action and keeps track of whether it is busy and what went wrong. */
export function useAct() {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const act = useCallback(async <T,>(run: () => Promise<Result<T>>, then?: (data: T) => void) => {
    setBusy(true); setError(null);
    try {
      const r = await run();
      if (r && !r.ok) setError(r.error); else then?.(r?.data as T);
    } catch (e) {
      if (String((e as { digest?: string })?.digest ?? '').startsWith('NEXT_')) throw e;
      setError('The connection dropped. Check your internet and try again.');
    } finally { setBusy(false); }
  }, []);
  return { busy, error, setError, act };
}

export const ErrorText = ({ children }: { children: ReactNode }) => (children ? <p className="error" role="alert"><AlertCircle size={19} />{children}</p> : null);

export function Dialog({ title, sub, wide, onClose, children, footer, locked }: { title: string; sub?: ReactNode; wide?: boolean; onClose: () => void; children: ReactNode; footer?: ReactNode; locked?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { const d = ref.current; if (d && !d.open) { d.showModal(); d.querySelector<HTMLElement>('[data-first]')?.focus(); } return () => d?.close(); }, []);
  return <dialog ref={ref} className={`dialog${wide ? ' wide' : ''}`} aria-labelledby={id} onCancel={e => { e.preventDefault(); if (!locked) onClose(); }}>
    <header><div><h2 id={id}>{title}</h2>{sub && <p className="soft">{sub}</p>}</div><button className="icon-btn" onClick={onClose} disabled={locked} aria-label="Close"><X size={22} /></button></header>
    <div className="body">{children}</div>
    {footer && <footer>{footer}</footer>}
  </dialog>;
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

export function Menu({ label, icon, items, className = 'btn light' }: { label: string; icon?: ReactNode; className?: string; items: { label: string; run: () => void }[] }) {
  const [open, setOpen] = useState(false), ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', off); document.addEventListener('keydown', off);
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', off); };
  }, [open]);
  return <div className="menu" ref={ref}><button type="button" className={className} aria-expanded={open} aria-haspopup="true" onClick={() => setOpen(o => !o)}>{icon}{label}<ChevronDown size={17} /></button>
    {open && <div>{items.map(i => <button type="button" key={i.label} onClick={() => { setOpen(false); i.run(); }}>{i.label}</button>)}</div>}</div>;
}

export function Drop({ title, children, onFiles, multiple, busy, big }: { big?: boolean; title: string; children?: ReactNode; onFiles: (files: File[]) => void; multiple?: boolean; busy?: boolean }) {
  const [over, setOver] = useState(false), input = useRef<HTMLInputElement>(null);
  return <div className={`drop${big ? ' big-drop' : ''}${over ? ' over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); if (!busy && e.dataTransfer.files.length) onFiles([...e.dataTransfer.files]); }}>
    <div className="disc" aria-hidden><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#141414" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4m0 0L7 9m5-5 5 5M4 16v3a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-3" /></svg></div>
    <h2>{title}</h2>{children}
    <button type="button" className={`btn${big ? ' orange' : ''}`} disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Reading the file' : 'Choose a file'}</button>
    <input ref={input} type="file" hidden multiple={multiple} accept=".xlsx,.xls,.xlsm,.csv,.ods" onChange={e => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f); }} />
  </div>;
}

export function Capsules({ value, label }: { value: number; label: string }) {
  return <div className="capsules" role="img" aria-label={label}>{Array.from({ length: 10 }, (_, i) => { const f = Math.max(0, Math.min(1, value / 10 - i)); return <i key={i} className={f >= 0.999 ? 'full' : f > 0.001 ? 'part' : ''} style={f > 0.001 && f < 0.999 ? { '--h': `${f * 100}%` } as React.CSSProperties : undefined} />; })}</div>;
}

export function CopyLink({ link }: { link: string }) {
  const [done, setDone] = useState(false);
  return <div className="row nowrap"><input className="input" readOnly value={link} aria-label="Sign-in link" onFocus={e => e.target.select()} /><button type="button" className="btn" onClick={async () => { await navigator.clipboard.writeText(link).catch(() => {}); setDone(true); }}>{done ? 'Copied' : 'Copy'}</button></div>;
}
