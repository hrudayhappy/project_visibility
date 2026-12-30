import { Crest } from './logo';

/** The frame around every page outside the platform: signing in, first password, reset. */
export function Door({ children }: { children: React.ReactNode }) {
  const bars = [12, 26, 48, 74, 100, 84, 56, 32, 14];
  return <main className="door">
    <section className="panel"><div className="door-name"><span><Crest size={64} /></span><p>Indian Institute of<br />Management Lucknow</p></div>
      <figure aria-hidden>{bars.map((h, i) => <div key={i} className={i === 5 ? 'me' : ''} style={{ '--h': h / 100, '--i': i } as React.CSSProperties}>{i === 5 && <b>You</b>}<i /></div>)}</figure>
      <div className="stack"><h1>Know where you stand</h1><p>Professors enter marks once. Every student gets their own mark and their place in the class by email, and nobody else’s.</p></div></section>
    <section style={{ display: 'grid' }}>{children}</section>
  </main>;
}
