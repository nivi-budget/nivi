// Turns tables into files people can keep: CSV, Excel and PDF. Made on the
// device, from what is on it; nothing is sent anywhere. Pure, so a test can open
// what comes out.
import { strToU8, zipSync } from "fflate";
import { currencyDecimals, currencyLocale } from "./currency";

export type ColumnKind = "text" | "date" | "money" | "percent" | "number";
export interface Column {
  name: string;
  kind: ColumnKind;
}
/** Money cells are whole hundredths in `currency`. null = nothing to show. */
export interface Table {
  title: string;
  note?: string;
  currency: string;
  columns: Column[];
  rows: (string | number | null)[][] /** The last row is a total. */;
  total?: boolean;
}

const plain = (v: string | number | null, kind: ColumnKind): string | number | null =>
  v === null || v === "" ? null : kind === "money" && typeof v === "number" ? v / 100 : v;

// ------------------------------------------------------------------- CSV

/** Text that a spreadsheet would run as a formula gets a mark in front. */
const csvText = (v: string): string => {
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function toCsv(t: Table): string {
  const line = (cells: string[]): string => cells.join(",");
  const head = t.columns.map((c) => csvText(c.kind === "money" ? `${c.name} (${t.currency})` : c.name));
  const body = t.rows.map((r) =>
    line(
      r.map((v, i) => {
        const x = plain(v, t.columns[i]!.kind);
        return x === null
          ? ""
          : typeof x === "number"
            ? t.columns[i]!.kind === "money"
              ? x.toFixed(2)
              : String(Math.round(x * 100) / 100)
            : csvText(x);
      }),
    ),
  );
  // The mark at the start lets Excel read ₹ and é.
  return `\uFEFF${[line(head), ...body].join("\r\n")}\r\n`;
}

/** For pasting straight into a spreadsheet: tabs between cells. */
export function toPaste(tables: Table[]): string {
  const cell = (s: string): string => (/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/[\t\r\n]+/g, " ");
  return tables
    .map((t) => {
      const head = t.columns.map((c) => cell(c.kind === "money" ? `${c.name} (${t.currency})` : c.name));
      const body = t.rows.map((r) =>
        r.map((v, i) => {
          const x = plain(v, t.columns[i]!.kind);
          if (x === null) return "";
          if (typeof x === "string") return cell(x);
          return t.columns[i]!.kind === "money" ? x.toFixed(2) : String(Math.round(x * 100) / 100);
        }),
      );
      return [...(tables.length > 1 ? [[cell(t.title)]] : []), head, ...body].map((r) => r.join("\t")).join("\n");
    })
    .join("\n\n");
}

// ----------------------------------------------------------------- Excel

const xml = (s: string): string =>
  s
    // biome-ignore lint/suspicious/noControlCharactersInRegex: taking these out is what it is for.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const colName = (n: number): string => {
  let out = "";
  for (let i = n + 1; i > 0; i = Math.floor((i - 1) / 26)) out = String.fromCharCode(65 + ((i - 1) % 26)) + out;
  return out;
};
const serial = (iso: string): number | null => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? Math.round(Date.parse(iso) / 86_400_000) + 25_569 : null);

/** One workbook with a sheet for each table. Amounts are real numbers and dates
 *  real dates, so they can be summed and sorted. Text is never a formula. */
export function toXlsx(tables: Table[]): Uint8Array {
  const names: string[] = [];
  for (const t of tables) {
    const base =
      t.title
        .replace(/[\\/?*[\]:]/g, " ")
        .trim()
        .slice(0, 28) || "Sheet";
    let name = base;
    for (let i = 2; names.some((n) => n.toLowerCase() === name.toLowerCase()); i++) name = `${base} ${i}`;
    names.push(name);
  }
  // Styles: 0 text, 1 bold, 2 money, 3 bold money, 4 date, 5 percent, 6 bold percent
  const styleOf = (kind: ColumnKind, bold: boolean): number =>
    kind === "money" ? (bold ? 3 : 2) : kind === "date" ? 4 : kind === "percent" ? (bold ? 6 : 5) : bold ? 1 : 0;
  const sheet = (t: Table): string => {
    const text = (ref: string, v: string, style: number): string =>
      `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
    const rows = [
      `<row r="1">${t.columns.map((c, i) => text(`${colName(i)}1`, c.kind === "money" ? `${c.name} (${t.currency})` : c.name, 1)).join("")}</row>`,
      ...t.rows.map((r, y) => {
        const bold = t.total === true && y === t.rows.length - 1;
        return `<row r="${y + 2}">${r
          .map((v, i) => {
            const kind = t.columns[i]!.kind;
            const ref = `${colName(i)}${y + 2}`;
            const x = plain(v, kind);
            if (x === null) return "";
            const n = typeof x === "number" ? (kind === "percent" ? x / 100 : x) : kind === "date" ? serial(x) : null;
            return n === null ? text(ref, String(x), bold ? 1 : 0) : `<c r="${ref}" s="${styleOf(kind, bold)}"><v>${n}</v></c>`;
          })
          .join("")}</row>`;
      }),
    ].join("");
    const widths = t.columns
      .map((c, i) => {
        const longest = Math.max(
          c.name.length + (c.kind === "money" ? 6 : 0),
          ...t.rows.slice(0, 500).map((r) => String(plain(r[i] ?? null, c.kind) ?? "").length),
        );
        return `<col min="${i + 1}" max="${i + 1}" width="${Math.min(46, Math.max(10, longest + 2))}" customWidth="1"/>`;
      })
      .join("");
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>${widths}</cols><sheetData>${rows}</sheetData></worksheet>`;
  };
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const files: Record<string, string> = {
    "[Content_Types].xml": `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${tables.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    "_rels/.rels": `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${names.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${tables.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${tables.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `${head}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="7"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="4" applyNumberFormat="1"/><xf numFmtId="4" fontId="1" applyNumberFormat="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="10" applyNumberFormat="1"/><xf numFmtId="10" fontId="1" applyNumberFormat="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  };
  tables.forEach((t, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = sheet(t);
  });
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])), { level: 6 });
}

// ------------------------------------------------------------------- PDF

// Widths of Helvetica, characters 32 to 126, in thousandths of the size.
const W = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278,
  278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722,
  667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556,
  556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const width = (s: string, size: number): number => {
  let n = 0;
  for (const ch of s) n += W[ch.charCodeAt(0) - 32] ?? 556;
  return (n * size) / 1000;
};
/** The built-in fonts know Western letters only. Accents outside them are
 *  dropped, and a sign like the rupee's becomes the currency's code. */
const latin = (s: string): string =>
  [
    ...s
      .replace(/[\u2212\u2013\u2014]/g, "-")
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/\u20B9\s?/g, "INR ")
      .replace(/\u20AC\s?/g, "EUR "),
  ]
    .map((ch) => {
      if (/[\x20-\x7E\u00A1-\u00FF]/.test(ch)) return ch;
      const base = ch.normalize("NFKD").replace(/[^\x20-\x7E]/g, "");
      return base || "?";
    })
    .join("");
const fit = (s: string, size: number, max: number): string => {
  if (width(s, size) <= max) return s;
  let t = s;
  while (t.length > 1 && width(`${t}..`, size) > max) t = t.slice(0, -1);
  return `${t}..`;
};

/** A printable report: A4 on its side, a heading and page number on every page. */
export function toPdf(title: string, subtitle: string, tables: Table[]): Uint8Array {
  const PW = 842;
  const PH = 595;
  const M = 36;
  const pages: string[] = [];
  let ops: string[] = [];
  let y = 0;
  const put = (s: string, x: number, size: number, bold = false, gray = 0): void => {
    ops.push(
      `${gray} g BT /${bold ? "F2" : "F1"} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${latin(s).replace(/([\\()])/g, "\\$1")}) Tj ET`,
    );
  };
  const page = (): void => {
    if (ops.length > 0) pages.push(ops.join("\n"));
    ops = [];
    y = PH - M;
  };
  page();
  y -= 8;
  put(title, M, 18, true);
  y -= 16;
  put(subtitle, M, 9, false, 0.4);
  y -= 26;

  for (const t of tables) {
    const n = t.columns.length;
    const size = n > 10 ? 7 : 8.5;
    const line = size + 5;
    const show = (v: string | number | null, kind: ColumnKind): string => {
      if (v === null || v === "") return "";
      if (typeof v === "string") return latin(v);
      if (kind === "money") {
        const digits = n > 10 || currencyDecimals(t.currency) === 0 ? 0 : 2;
        return latin(
          new Intl.NumberFormat(currencyLocale(t.currency), {
            minimumFractionDigits: digits,
            maximumFractionDigits: digits,
          }).format(v / 100),
        );
      }
      return kind === "percent" ? `${v.toFixed(1)}%` : new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(v);
    };
    const cells = t.rows.map((r) => r.map((v, i) => show(v, t.columns[i]!.kind)));
    const right = t.columns.map((c) => c.kind === "money" || c.kind === "percent" || c.kind === "number");
    // Numbers get the room they need; text shares what is left.
    const need = t.columns.map(
      (c, i) => 8 + Math.max(width(latin(c.name), size) * 1.06, ...cells.map((r) => width(r[i]!, size) * (right[i] ? 1.06 : 1))),
    );
    const room = PW - 2 * M;
    const fixed = need.reduce((s, w, i) => s + (right[i] ? w : 0), 0);
    const texts = need.reduce((s, w, i) => s + (right[i] ? 0 : w), 0);
    const spare = Math.max(60 * right.filter((x) => !x).length, room - fixed);
    const w = need.map((x, i) => (right[i] ? x : texts > spare ? (x / texts) * spare : x));
    // Too wide: everything gets a little less. Room left: the first column and
    // the gaps between the others get some, up to where a row is easy to follow.
    const used = w.reduce((a, b) => a + b, 0);
    const scale = Math.min(1, room / used);
    const gap = n > 1 ? Math.min(34, Math.max(0, room - used) / n) : 0;
    w.forEach((x, i) => {
      w[i] = x + gap;
    });
    const wide = Math.min(room, w.reduce((a, b) => a + b, 0) * scale);
    const line2 = (): void => {
      ops.push(`0.6 G 0.5 w ${M} ${(y - 3.5).toFixed(2)} m ${(M + wide).toFixed(2)} ${(y - 3.5).toFixed(2)} l S`);
    };
    const heading = (again: boolean): void => {
      put(again ? `${t.title}, continued` : t.title, M, 11, true);
      const extra =
        `${t.columns.some((c) => c.kind === "money") ? `Amounts in ${t.currency}${n > 10 ? ", without cents" : ""}. ` : ""}${again ? "" : (t.note ?? "")}`.trim();
      if (extra) {
        const from = width(latin(again ? `${t.title}, continued` : t.title), 11) * 1.08 + 10;
        put(fit(latin(extra), 7.5, room - from), M + from, 7.5, false, 0.4);
      }
      y -= line + 3;
      row(
        t.columns.map((c) => c.name),
        true,
      );
      line2();
      y -= line;
    };
    const row = (r: string[], bold: boolean): void => {
      let x = M;
      r.forEach((v, i) => {
        const cw = w[i]! * scale;
        const s = fit(latin(v), size * (bold ? 1.06 : 1), cw - (right[i - 1] && !right[i] ? 12 : 4));
        const sz = size;
        put(s, right[i] ? x + cw - 4 - width(s, sz) * (bold ? 1.05 : 1) : x + (right[i - 1] ? 8 : 0), sz, bold);
        x += cw;
      });
    };
    if (y < M + 5 * line + 20) page();
    heading(false);
    cells.forEach((r, i) => {
      if (y < M + 14) {
        page();
        heading(true);
      }
      const last = t.total === true && i === cells.length - 1;
      if (last) {
        y += line;
        line2();
        y -= line;
      }
      row(r, last);
      y -= line;
    });
    if (cells.length === 0) {
      put("Nothing to show.", M, size, false, 0.4);
      y -= line;
    }
    y -= 14;
  }
  page();

  const objects: string[] = [];
  const add = (s: string): number => objects.push(s);
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(" ")}] >>`);
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  pages.forEach((p, i) => {
    const foot = `0.4 g BT /F1 7.5 Tf ${M} 18 Td (${latin(title).replace(/([\\()])/g, "\\$1")}) Tj ET BT /F1 7.5 Tf ${PW - M - 50} 18 Td (Page ${i + 1} of ${pages.length}) Tj ET`;
    const body = `${p}\n${foot}`;
    add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`,
    );
    add(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
  });
  let out = "%PDF-1.4\n";
  const at: number[] = [];
  objects.forEach((o, i) => {
    at.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  // Every character is one byte: the text is Western letters only.
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}
