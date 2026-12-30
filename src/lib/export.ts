// Gives the marks back in the institute's own results sheet, line for line. One description of the
// sheet is drawn twice, as an Excel file and as a PDF, so the two can never differ.
import { type Course, codeOf, cumulative, fmt, isNum, markOf, plural, round, studentsIn, units } from './engine';

/** Marks as they were entered, scaled to their weightage, or the two side by side. */
export type Show = 'raw' | 'scaled' | 'both';

export interface SheetCell { v?: string | number; font?: 'Arial' | 'Calibri'; size?: number; bold?: boolean; align?: 'left' | 'center'; wrap?: boolean; fill?: string; thick?: 'box' | 'sides'; /** No line on this side, because a long text runs over it. */ open?: 'left' | 'right' | 'both' }
export interface SheetLine { /** Points. */ h: number; /** One value across the whole width. */ across?: SheetCell; cells: SheetCell[] }
export interface ResultSheet { /** Pixels. */ widths: number[]; lines: SheetLine[]; head: number; notes: string[][]; file: string }

const LINE = 14.6, YELLOW = '#FFFF00';
const listed = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0] ?? '');
/** How many lines a text takes in a column, counted a little on the safe side. */
function linesIn(text: string, px: number, each: number) {
  let lines = 1, used = 0;
  for (const word of text.split(' ')) {
    const w = word.length * each;
    if (used && used + each * .5 + w > px - 6) { lines++; used = w; } else used += (used ? each * .5 : 0) + w;
  }
  return lines;
}

/**
 * The sheet itself. A single section follows the institute's one-section sheet. Several sections
 * follow the joint one: a Section column, yellow headings and heavier lines.
 */
export function resultSheet(c: Course, sectionId: string | null, show: Show = 'raw'): ResultSheet {
  const cum = cumulative(c), names = new Map(c.sections.map(s => [s.id, s.name])), students = studentsIn(c, sectionId);
  const shown = c.sections.filter(s => !sectionId || s.id === sectionId).map(s => s.name), joint = shown.length > 1;
  const raw = show !== 'scaled', scaled = show !== 'raw', exact = cum.included.every(e => e.max === e.weight) ? 4 : 2;
  const marks = c.exams.flatMap(e => [...(raw || e.max === e.weight ? [{ e, by: 1, head: `${e.name} (${fmt(e.max)})` }] : []), ...(scaled && e.max !== e.weight ? [{ e, by: e.weight / e.max, head: raw ? `${e.name} scaled (${fmt(e.weight)})` : `${e.name} (${fmt(e.weight)})` }] : [])]);
  const word = (t: string) => Math.max(...t.split(' ').map(w => w.length)), wide = (t: string) => Math.round(Math.min(170, Math.max(88, word(t) * 9 + 16, t.length * 9 <= 110 ? t.length * 8 + 14 : t.length * 4.5 + 16)));
  const widths = [...(joint ? [92, 135, 176, 88] : [99, 205, 235]), ...marks.map(m => wide(m.head)), 103], n = widths.length;

  const title = (v: string, h = LINE): SheetLine => ({ h, across: { v, font: 'Arial', size: 12, bold: true, align: 'center' }, cells: [] });
  const empty = (h = LINE): SheetLine => ({ h, cells: Array.from({ length: n }, () => ({})) });
  const fact = (k: string, v: string, least = LINE): SheetLine => {
    // A long list of professors runs on over the empty cells beside it, as it does in the original.
    const runs = k === 'Professor' && linesIn(v, widths[1], 7.4) > 1, lines = runs ? 1 : linesIn(v, widths[1], 8);
    let end = widths[1]; const under = widths.slice(2).map(w => { const on = runs && end < v.length * 6.2; end += w; return on; });
    return { h: Math.max(runs ? 30 : least, lines * LINE + (lines > 1 ? 1 : 0)), cells: [{ v: k, font: 'Arial', size: 12, bold: true, align: 'center' }, { v, bold: true, align: runs ? 'left' : 'center', wrap: !runs, open: runs ? 'right' : undefined }, ...under.map((on, i): SheetCell => ({ open: on ? (under[i + 1] ? 'both' : 'left') : undefined }))] };
  };
  const heads = ['S.No.', 'Roll No', 'Student Name', ...(joint ? ['Section'] : []), ...marks.map(m => m.head), 'Total Marks'], tallest = Math.max(2, ...heads.map((h, i) => linesIn(h, widths[i], 8.4)));
  const lines: SheetLine[] = [
    title('INDIAN INSTITUTE OF MANAGEMENT LUCKNOW', 30.5), title('Faculty Results Template'), title(`Batch(s) : ${c.batch}`.trim()), title(`Academic Year : ${c.academicYear}`.trim()), title(`Term : ${c.term}`.trim()),
    empty(), fact('Course', c.name.toUpperCase(), 29), fact('Section(s)', listed(shown), joint ? 30 : 15), fact('Professor', listed(c.professors ?? []), 16), fact('Term', c.term, 15.2),
    ...Array.from({ length: 7 }, () => empty()),
    { h: tallest * 15.2, cells: heads.map(v => ({ v, font: 'Arial', size: 12, bold: true, align: 'center', wrap: true, ...(joint ? { fill: YELLOW, thick: 'box' as const } : {}) })) },
    ...students.map((s, i): SheetLine => {
      const name = s.name.toUpperCase(), st = cum.by.get(s.id)!;
      const values = [i + 1, s.roll, name, ...(joint ? [names.get(s.sectionId) ?? ''] : []), ...marks.map(m => { const v = markOf(c, m.e.id, s.id); return isNum(v) ? round(v * m.by, m.by === 1 ? 4 : 2) : codeOf(v); }), cum.included.length ? round(st.earned, exact) : ''];
      return { h: linesIn(name, widths[2], 7.4) * LINE, cells: values.map((v, k) => ({ v, align: 'center', wrap: k === 2, ...(joint ? { thick: 'sides' as const } : {}) })) };
    }),
  ];

  // How the total is made goes on a second page of the Excel file, so that the sheet itself stays as the institute has it.
  const notes: string[][] = [];
  if (c.exams.length && (c.groups.length || cum.waiting.length || c.exams.some(e => e.max !== e.weight) || students.some(s => c.exams.some(e => !isNum(markOf(c, e.id, s.id)) && markOf(c, e.id, s.id) != null)))) {
    notes.push(['Component', 'Maximum marks', 'Weightage']);
    for (const u of units(c)) for (const e of u.exams) notes.push([e.name, fmt(e.max), u.group ? `${fmt(e.weight)} each, best ${u.best} of ${u.exams.length}` : fmt(e.weight)]);
    notes.push([], ['Each mark is scaled to its weightage, and "Total Marks" adds them up.']);
    if (cum.included.length < c.exams.length && cum.included.length) notes.push([`The total so far covers ${listed(cum.included.map(e => e.name))}, which is ${fmt(cum.covered)} of the 100 marks.`]);
    for (const w of cum.waiting) notes.push([`${w.exam.name} is not in the total yet: ${plural(w.missing, 'student has', 'students have')} no entry.`]);
    notes.push(['AB is absent. It earns no marks and is left out of the class average.']);
    if (Object.values(c.marks).some(m => Object.values(m).includes('EX'))) notes.push(['EX is excused. That component is left out for the student.']);
  }
  return { widths, lines, head: 17, notes, file: `${c.name}${sectionId ? ` Section ${shown[0]}` : ''} marks`.replace(/[\\/:*?"<>|]+/g, '-') };
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
type Load = (path: string) => Promise<ArrayBuffer>;
const fromSite: Load = async path => { const r = await fetch(path); if (!r.ok) throw new Error(path); return r.arrayBuffer(); };
export const LOGO = '/iim-lucknow.png';

/* ---------- Excel ---------- */

/** What the Excel writer leaves out: US letter as in the original, one page wide, with Excel's own margins. */
const printing = { files: { transform: { 'xl/worksheets/sheet{id}.xml': { transform: (xml: string) => {
  const setup = '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><pageSetup paperSize="1" orientation="portrait" fitToWidth="1" fitToHeight="0"/>';
  const out = xml.replace(/<pageMargins[^>]*\/>/, '').replace(/<pageSetup[^>]*\/>/, '').replace(/<sheetPr[^>]*\/>/, ''), at = out.search(/<(headerFooter|drawing|legacyDrawing|tableParts)\b|<\/worksheet>/);
  return `${out.slice(0, at)}${setup}${out.slice(at)}`.replace(/(<worksheet[^>]*>)/, '$1<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>');
} } } } };

export async function sheetBlob(s: ResultSheet, load: Load = fromSite): Promise<Blob> {
  const { default: write } = await import('write-excel-file/universal-single-thread'), n = s.widths.length;
  const cell = (x: SheetCell, height: number) => {
    const edge = x.open ? { borderStyle: undefined, borderColor: undefined, ...Object.fromEntries(['top', 'bottom', ...(x.open === 'right' ? ['left'] : x.open === 'left' ? ['right'] : [])].flatMap(e => [[`${e}BorderStyle`, 'thin'], [`${e}BorderColor`, '#000000']])) } : {};
    const sides = x.thick === 'box' ? { borderStyle: 'medium' } : x.thick === 'sides' ? { borderStyle: 'thin', leftBorderStyle: 'medium', rightBorderStyle: 'medium' } : { borderStyle: 'thin' };
    return { value: x.v === '' ? undefined : x.v, ...(x.v === '' || x.v == null ? {} : { type: isNum(x.v) ? Number : String }), fontFamily: x.font ?? 'Calibri', fontSize: x.size ?? 11, fontWeight: x.bold ? 'bold' : undefined, align: x.align, alignVertical: 'center', wrap: x.wrap, backgroundColor: x.fill, borderColor: '#000000', ...sides, ...edge, height };
  };
  const data = s.lines.map(l => (l.across ? [{ ...cell(l.across, l.h), columnSpan: n }, ...Array.from({ length: n - 1 }, () => null)] : l.cells.map(x => cell(x, l.h))));
  const chars = (px: number) => (px - 5) / 7, logo = await load(LOGO).then(b => new Blob([b], { type: 'image/png' })).catch(() => null);
  const image = logo && { content: logo, contentType: 'image/png', width: 44, height: 39, dpi: 96, anchor: { row: 1, column: 1 }, offsetX: 1, offsetY: 1, title: 'IIM Lucknow' };
  const pages = [{ data, sheet: 'Marks', columns: s.widths.map(w => ({ width: chars(w) })), images: image ? [image] : undefined }];
  const notes = s.notes.map((r, i) => r.map(v => ({ value: v, type: String, fontFamily: 'Calibri', fontSize: 11, ...(i ? {} : { fontWeight: 'bold' }) })));
  if (notes.length) pages.push({ data: notes as never, sheet: 'How the total is made', columns: [{ width: 34 }, { width: 18 }, { width: 28 }], images: undefined });
  return await write(pages as never, { features: [printing] } as never).toBlob();
}
export const excelBlob = (c: Course, sectionId: string | null, show: Show = 'raw', load: Load = fromSite) => sheetBlob(resultSheet(c, sectionId, show), load);
export async function saveSheet(s: ResultSheet) { download(await sheetBlob(s), `${s.file}.xlsx`); }
export const exportExcel = (c: Course, sectionId: string | null, show: Show = 'raw') => saveSheet(resultSheet(c, sectionId, show));

/* ---------- PDF ---------- */

const base64 = (b: ArrayBuffer) => { let t = ''; const a = new Uint8Array(b); for (let i = 0; i < a.length; i += 8192) t += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(t); };

export async function pdfBlob(c: Course, sectionId: string | null, show: Show = 'raw', load: Load = fromSite): Promise<Blob> {
  const [{ jsPDF }, regular, bold, logo] = await Promise.all([import('jspdf'), load('/fonts/marks-sheet-regular.ttf'), load('/fonts/marks-sheet-bold.ttf'), load(LOGO)]), s = resultSheet(c, sectionId, show);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'letter', compress: true }), left = 50.4, top = 54, W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  // Carlito (renamed, as its licence asks of a shortened copy) has exactly the measurements of Calibri, which a web page may not pass on.
  for (const [file, data, style] of [['regular', regular, 'normal'], ['bold', bold, 'bold']] as const) { doc.addFileToVFS(`carlito-${file}.ttf`, base64(data)); doc.addFont(`carlito-${file}.ttf`, 'Carlito', style); }
  const natural = s.widths.map(w => w * .75), k = Math.min(.8, (W - left * 2) / natural.reduce((a, b) => a + b, 0)), widths = natural.map(w => w * k), full = widths.reduce((a, b) => a + b, 0), thin = .6, thick = 1.3;
  doc.setDrawColor(0).setTextColor(0).setLineCap('square');
  const text = (x: SheetCell, x0: number, y0: number, w: number, h: number) => {
    if (x.v == null || x.v === '') return;
    const size = (x.size ?? 11) * k, each = size * (x.font === 'Arial' ? 1.24 : 1.3); doc.setFont(x.font === 'Arial' ? 'helvetica' : 'Carlito', x.bold ? 'bold' : 'normal').setFontSize(size);
    const rows: string[] = x.wrap ? doc.splitTextToSize(String(x.v), w - 3 * k) : [String(x.v)], first = y0 + h / 2 - (rows.length - 1) * each / 2 + size * .345;
    rows.forEach((r, i) => doc.text(r, x.align === 'left' ? x0 + 2.4 * k : x0 + w / 2, first + i * each, { align: x.align === 'left' ? 'left' : 'center' }));
  };
  let y = top;
  s.lines.forEach((l, i) => {
    const h = l.h * k; if (y + h > H - top + .5) { doc.addPage(); y = top; }
    if (l.across) { doc.setLineWidth(thin).rect(left, y, full, h); text(l.across, left, y, full, h); if (!i) doc.addImage(new Uint8Array(logo), 'PNG', left + 1.2, y + 1, (h - 2) * 1.12, h - 2, 'logo'); y += h; return; }
    let x0 = left;
    l.cells.forEach((x, j) => { if (x.fill) doc.setFillColor(x.fill).rect(x0, y, widths[j], h, 'F'); x0 += widths[j]; });
    x0 = left; doc.setLineWidth(thin).line(left, y, left + full, y).line(left, y + h, left + full, y + h);
    for (let j = 0; j <= l.cells.length; j++) { if (!/left|both/.test(l.cells[j]?.open ?? '')) doc.setLineWidth(l.cells[0].thick ? thick : thin).line(x0, y, x0, y + h); x0 += widths[j] ?? 0; }
    if (l.cells[0].thick === 'box') doc.setLineWidth(thick).line(left, y, left + full, y).line(left, y + h, left + full, y + h);
    x0 = left; l.cells.forEach((x, j) => { text(x, x0, y, widths[j], h); x0 += widths[j]; });
    y += h;
  });
  return doc.output('blob');
}
export async function exportPdf(c: Course, sectionId: string | null, show: Show = 'raw') { download(await pdfBlob(c, sectionId, show), `${resultSheet(c, sectionId, show).file}.pdf`); }
