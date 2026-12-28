import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/figtree/wght.css';
import './globals.css';

export const metadata: Metadata = { title: { default: 'Marks', template: '%s · Marks' }, description: 'Marks for professors, standing for students.', robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: '#141414', width: 'device-width', initialScale: 1 };

export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
