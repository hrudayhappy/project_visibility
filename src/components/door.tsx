import { Logo } from './logo';

/** The frame around every page outside the platform: signing in, first password, reset. */
export function Door({ children }: { children: React.ReactNode }) {
  const bars = [18, 34, 58, 86, 100, 78, 52, 30, 14];
  return <main className="door">
    <section className="panel"><Logo size={48} /><figure aria-hidden style={{ display: 'flex', alignItems: 'flex-end', gap: 12, height: '34vh', minHeight: 180 }}>{bars.map((h, i) => <i key={i} style={{ flex: 1, height: `${h}%`, borderRadius: 99, background: i === 5 ? 'var(--orange)' : '#343434' }} />)}</figure>
      <div className="stack"><h1>Know where you stand</h1><p style={{ color: '#c4c4c4', maxWidth: '44ch' }}>Professors enter marks once. Every student hears their own mark and their place in the class, and nobody else’s.</p></div></section>
    <section style={{ display: 'grid' }}>{children}</section>
  </main>;
}
