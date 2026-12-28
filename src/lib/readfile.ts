// Opens an Excel or CSV file in the browser and hands back plain rows. Nothing is uploaded here.
import type { Cell, Rows } from './sheet';

export async function readFile(data: ArrayBuffer): Promise<{ tab: string; rows: Rows }[]> {
  const X = await import('@e965/xlsx');
  let book;
  try { book = X.read(data, { cellNF: true, cellDates: false, cellHTML: false }); }
  catch (e) { throw new Error(/password|encrypt/i.test(String(e)) ? 'This file has a password. Remove it in Excel, save, and try again.' : 'This file could not be read. Save it as an Excel file (.xlsx) and try again.'); }
  return book.SheetNames.map(tab => {
    const ws = book.Sheets[tab], rows: Rows = [];
    if (!ws['!ref']) return { tab, rows };
    const range = X.utils.decode_range(ws['!ref']);
    // Row numbers must match what Excel shows, so rows and columns are counted from A1.
    for (let r = 0; r <= Math.min(range.e.r, 5000); r++) {
      const row: Cell[] = [];
      for (let c = 0; c <= Math.min(range.e.c, 200); c++) {
        const cell = ws[X.utils.encode_cell({ r, c })];
        if (!cell || cell.t === 'z') { row.push(null); continue; }
        // 85% is stored as 0.85, and 12/1 as a date. Passing on what the professor sees gets them asked about, not misread.
        if (cell.t === 'n') row.push(/%/.test(String(cell.z ?? '')) || X.SSF.is_date(String(cell.z ?? 'General')) ? String(cell.w ?? cell.v) : Number((cell.v as number).toFixed(6)));
        else if (cell.t === 'e' || cell.t === 'b') row.push(String(cell.w ?? cell.v));
        else row.push(String(cell.v ?? ''));
      }
      rows.push(row);
    }
    return { tab, rows };
  });
}
