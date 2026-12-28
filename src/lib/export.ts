// Gives the marks back in the layout of the institute's own results sheet.
import { type Course, codeOf, cumulative, fmt, isNum, markOf, studentsIn } from './engine';

export function layout(c: Course, sectionId: string | null) {
  const cum = cumulative(c), names = new Map(c.sections.map(s => [s.id, s.name])), students = studentsIn(c, sectionId);
  const shown = c.sections.filter(s => (sectionId ? s.id === sectionId : true)).map(s => s.name);
  return {
    titles: ['INDIAN INSTITUTE OF MANAGEMENT LUCKNOW', 'Faculty Results Template', c.batch && `Batch(s) : ${c.batch}`, c.academicYear && `Academic Year : ${c.academicYear}`, c.term && `Term : ${c.term}`].filter(Boolean) as string[],
    facts: [['Course', c.name], ['Section(s)', shown.join(' and ')], ...(c.professors?.length ? [['Professor', c.professors.join(' and ')]] : []), ...(c.term ? [['Term', c.term]] : [])],
    head: ['S.No.', 'Roll No', 'Student Name', 'Section', ...c.exams.map(e => `${e.name} (${fmt(e.max)})`), `Total so far (out of ${fmt(cum.covered)})`],
    rows: students.map((s, i) => [i + 1, s.roll, s.name, names.get(s.sectionId) ?? '', ...c.exams.map(e => { const m = markOf(c, e.id, s.id); return isNum(m) ? m : codeOf(m); }), cum.included.length ? Math.round(cum.by.get(s.id)!.earned * 100) / 100 : ''] as (string | number)[]),
    note: `Weightages: ${c.exams.map(e => `${e.name} ${fmt(e.weight)}`).join(', ')}.${c.groups.map(g => ` ${g.name}: best ${g.best} of ${c.exams.filter(e => e.groupId === g.id).length} count.`).join('')} AB is absent, EX is excused.${cum.waiting.length ? ` The total leaves out ${cum.waiting.map(w => w.exam.name).join(' and ')}, which some students have no entry for.` : ''}`,
    file: `${c.name}${sectionId ? ` ${shown[0]}` : ''} marks`.replace(/[\\/:*?"<>|]+/g, '-'),
  };
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

export async function excelBlob(c: Course, sectionId: string | null): Promise<Blob> {
  const { default: write } = await import('write-excel-file/universal-single-thread'), l = layout(c, sectionId), width = l.head.length;
  const wide = (value: string, bold: boolean) => [{ value, columnSpan: width, align: 'center' as const, fontWeight: bold ? 'bold' as const : undefined }, ...Array(width - 1).fill(null)];
  const cell = (value: string | number, i: number, bold = false) => ({ value: value === '' ? undefined : value, type: isNum(value) ? Number : String, borderStyle: 'thin' as const, align: i === 2 ? 'left' as const : 'center' as const, alignVertical: 'center' as const, wrap: bold, fontWeight: bold ? 'bold' as const : undefined, backgroundColor: bold ? '#EDEDED' : undefined });
  const data = [...l.titles.map((t, i) => wide(t, i < 2)), [], ...l.facts.map(([k, v]) => [{ value: k, fontWeight: 'bold' as const }, { value: v }]), [], l.head.map((h, i) => cell(h, i, true)), ...l.rows.map(r => r.map((v, i) => cell(v, i))), [], [{ value: l.note }]];
  return await write(data as never, { sheet: 'Marks', columns: l.head.map((_, i) => ({ width: [7, 14, 34, 9][i] ?? 14 })) } as never).toBlob();
}
export async function exportExcel(c: Course, sectionId: string | null) { download(await excelBlob(c, sectionId), `${layout(c, sectionId).file}.xlsx`); }

export async function pdfBlob(c: Course, sectionId: string | null): Promise<Blob> {
  const [{ jsPDF }, { default: table }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]), l = layout(c, sectionId);
  const doc = new jsPDF({ orientation: l.head.length > 8 ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' }), mid = doc.internal.pageSize.getWidth() / 2;
  let y = 16;
  l.titles.forEach((t, i) => { doc.setFont('helvetica', i < 2 ? 'bold' : 'normal').setFontSize(i ? 10 : 12).text(t, mid, y, { align: 'center' }); y += 5.5; });
  y += 3;
  l.facts.forEach(([k, v]) => { doc.setFont('helvetica', 'bold').text(k, 14, y); doc.setFont('helvetica', 'normal').text(v, 38, y); y += 5.5; });
  table(doc, { startY: y + 1, head: [l.head], body: l.rows.map(r => r.map(String)), theme: 'grid', styles: { fontSize: 8, cellPadding: 1.6, halign: 'center', textColor: 20, lineColor: 190, lineWidth: 0.15 }, headStyles: { fillColor: [20, 20, 20], textColor: 255 }, columnStyles: { 2: { halign: 'left' } }, margin: { left: 14, right: 14, bottom: 16 },
    didDrawPage: () => { doc.setFontSize(8).setTextColor(110).text(String(doc.getCurrentPageInfo().pageNumber), mid, doc.internal.pageSize.getHeight() - 8, { align: 'center' }); doc.setTextColor(20); } });
  const end = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  if (end > doc.internal.pageSize.getHeight() - 18) doc.addPage();
  doc.setFontSize(8).text(doc.splitTextToSize(l.note, mid * 2 - 28), 14, end > doc.internal.pageSize.getHeight() - 18 ? 16 : end);
  return doc.output('blob');
}
export async function exportPdf(c: Course, sectionId: string | null) { download(await pdfBlob(c, sectionId), `${layout(c, sectionId).file}.pdf`); }
