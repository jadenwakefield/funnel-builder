// A spreadsheet (CSV) to download.

// Stop spreadsheet apps running a cell as a formula (=, +, -, @). A plain
// +61400123456 can't do anything, and texting apps need it as it is.
const cell = (v: string | null | undefined) => {
  const t = v ?? "";
  const safe = /^[=+\-@\t\r]/.test(t) && !/^\+\d+$/.test(t) ? `'${t}` : t;
  return `"${safe.replace(/"/g, '""')}"`;
};

export const toCsv = (rows: (string | null | undefined)[][]) => "\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n");

export const csvResponse = (rows: (string | null | undefined)[][], name: string) =>
  new Response(toCsv(rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${name}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "no-store",
    },
  });
