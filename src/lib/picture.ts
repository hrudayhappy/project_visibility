// Turns a chart on screen into a PNG or JPEG file with its title and figures, ready for a slide.
import { download } from './export';

const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
let font: Promise<string> | null = null;
/** A picture cannot reach the page's fonts, so the font travels inside it. */
const fontCss = () => (font ??= (async () => {
  const rule = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules]; } catch { return []; } }).find(r => r instanceof CSSFontFaceRule && /Figtree/.test(r.cssText) && /U\+(20-7E|0+-0*FF)/i.test(r.cssText)) as CSSFontFaceRule | undefined;
  const src = rule?.style.getPropertyValue('src').match(/url\("?([^")]+)"?\)/)?.[1];
  if (!src) return '';
  const base = rule!.parentStyleSheet?.href ?? location.href, buffer = await (await fetch(new URL(src, base))).arrayBuffer();
  let s = ''; new Uint8Array(buffer).forEach(b => { s += String.fromCharCode(b); });
  return `@font-face{font-family:'Figtree Variable';font-weight:300 900;src:url(data:font/woff2;base64,${btoa(s)}) format('woff2')}`;
})().catch(() => ''));

export async function savePicture(svg: SVGSVGElement, type: 'png' | 'jpeg', title: string, lines: string[], key: { mark: 'bar' | 'line' | 'dash' | 'track' | 'dot'; text: string }[]) {
  const [, , w, h] = svg.getAttribute('viewBox')!.split(' ').map(Number), pad = 36, top = 50 + lines.length * 21 + 14, foot = 34, W = w + pad * 2, H = h + top + foot + pad, copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute('x', String(pad)); copy.setAttribute('y', String(top)); copy.setAttribute('width', String(w)); copy.setAttribute('height', String(h)); copy.removeAttribute('class');
  const crest = await fetch('/iim-lucknow.png').then(async r => { const b = new Uint8Array(await r.arrayBuffer()); let t = ''; b.forEach(x => { t += String.fromCharCode(x); }); return `<image href="data:image/png;base64,${btoa(t)}" x="${W - pad - 58}" y="26" width="58" height="52"/>`; }).catch(() => '');
  let x = pad;
  const legend = key.map(k => { const y = top + h + foot - 4, shape = { bar: `<rect x="${x}" y="${y - 10}" width="14" height="10" rx="3" fill="#141414"/>`, track: `<rect x="${x}" y="${y - 7}" width="18" height="5" rx="2.5" fill="#d4d4d4"/>`, line: `<path d="M${x} ${y - 4}h18" stroke="#ff6b1a" stroke-width="2.5"/>`, dash: `<path d="M${x} ${y - 4}h18" stroke="#5a5a5a" stroke-width="1.5" stroke-dasharray="6 4"/>`, dot: `<circle cx="${x + 7}" cy="${y - 5}" r="6" fill="#ff6b1a"/>` }[k.mark]; const out = `${shape}<text x="${x + 25}" y="${y}" font-size="13" fill="#5a5a5a">${esc(k.text)}</text>`; x += 25 + k.text.length * 6.6 + 24; return out; }).join('');
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="'Figtree Variable', 'Segoe UI', Helvetica, Arial, sans-serif"><style>${await fontCss()}</style><rect width="${W}" height="${H}" fill="#fff"/><text x="${pad}" y="46" font-size="22" font-weight="600" fill="#141414">${esc(title)}</text>${lines.map((l, i) => `<text x="${pad}" y="${70 + i * 21}" font-size="14" fill="#5a5a5a">${esc(l)}</text>`).join('')}${crest}${new XMLSerializer().serializeToString(copy)}${legend}</svg>`;
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }));
  try {
    const img = new Image(); img.src = url; await img.decode();
    const canvas = document.createElement('canvas'), scale = 2; canvas.width = W * scale; canvas.height = H * scale;
    const g = canvas.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height); g.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, `image/${type}`, 0.94));
    if (blob) download(blob, `${title.replace(/[\\/:*?"<>|]+/g, '-')}.${type === 'jpeg' ? 'jpg' : 'png'}`);
  } finally { URL.revokeObjectURL(url); }
}
