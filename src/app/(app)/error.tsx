'use client';
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <div className="card empty"><h1>This page did not load</h1><p>Nothing you saved is lost. Try again, and if it keeps happening, check your connection.</p><button className="btn" onClick={reset}>Try again</button></div>;
}
