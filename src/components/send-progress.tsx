'use client';
import { AlertCircle, CheckCircle2, LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { continueSend, haltSend } from '@/app/actions/course';
import { plural } from '@/lib/engine';
import { ErrorText, useAct } from './ui';

interface State { id: string; kind: 'exam' | 'standing'; examId: string | null; status: string; note: string | null; practice: boolean; counts: Record<string, number>; total: number }

export function SendProgress({ courseId, initial }: { courseId: string; initial: State }) {
  const [s, setS] = useState(initial), [trouble, setTrouble] = useState<string | null>(null), { busy, error, act } = useAct(), router = useRouter(), going = s.status === 'sending';
  // While this page is open it keeps the emails going out. Opening it again later picks up where they stopped.
  useEffect(() => {
    if (!going) return;
    let live = true;
    void (async () => {
      let miss = 0;
      while (live) {
        try {
          const r = await fetch(`/api/send/${initial.id}`, { method: 'POST' }), d = await r.json();
          if (!live) return;
          if (r.ok) { miss = 0; setTrouble(null); setS(d); if (d.status !== 'sending') { router.refresh(); return; } await new Promise(x => setTimeout(x, 400)); }
          else { setTrouble(d.error); if (r.status < 500) return; miss++; }
        } catch { miss++; setTrouble('No connection. The rest goes out when it returns.'); }
        if (miss) await new Promise(x => setTimeout(x, Math.min(15000, 1500 * miss)));
      }
    })();
    return () => { live = false; };
  }, [going, initial.id, router]);

  const c = (k: string) => s.counts[k] ?? 0, left = c('queued') + c('sending'), again = c('failed') + c('bounced') + c('unsure') + c('changed') + c('cancelled');
  return <section className="card stack" aria-live="polite">
    <div className="row">{going ? <LoaderCircle size={24} className="spin" /> : s.status === 'done' && !again ? <CheckCircle2 size={24} /> : <AlertCircle size={24} />}
      <h2 style={{ flex: 1 }}>{going ? `Sending. ${c('sent')} of ${s.total} have gone out` : s.status === 'paused' ? `${c('sent')} sent, ${left} still waiting` : s.status === 'stopped' ? `Stopped after ${plural(c('sent'), 'email')}` : `${plural(c('sent'), 'email')} sent${s.practice ? ' to you' : ''}`}</h2></div>
    <div className="progress" role="progressbar" aria-label="Emails sent" aria-valuemin={0} aria-valuemax={s.total} aria-valuenow={s.total - left}><i style={{ width: `${s.total ? (s.total - left) / s.total * 100 : 0}%` }} /></div>
    {going && <p className="soft">Keep this page open until it is finished. If it closes, the rest waits, and nobody is emailed twice.</p>}
    {s.note && <p>{s.note}</p>}{trouble && going && <p className="soft">{trouble}</p>}
    {again > 0 && !going && <p>{plural(again, 'student')} did not get this email. The list below says why. Once that is fixed, <Link href={`/courses/${courseId}/send?exam=${s.kind === 'standing' ? 'standing' : s.examId}`}>send again</Link>, and only they are emailed.</p>}
    <ErrorText>{error}</ErrorText>
    {(going || s.status === 'paused') && <div className="row">{s.status === 'paused' && <button className="btn orange" disabled={busy} onClick={() => act(() => continueSend({ courseId, sendId: s.id }), () => setS({ ...s, status: 'sending', note: null }))}>Continue</button>}<button className="btn light" disabled={busy} onClick={() => act(() => haltSend({ courseId, sendId: s.id }), () => setS({ ...s, status: 'stopped', note: null }))}>Stop the rest</button></div>}
  </section>;
}
