import type { ReportDocumentItem } from './reports';

export async function reportFile(report: ReportDocumentItem): Promise<Blob> {
  const rows = [
    ['Pulso Industrial', report.title],
    ['Escopo', report.periodSubtitle],
    ['Data', report.dateLabel],
    ...report.kpis.map(k => [k.label, k.value]),
    ['Destaque', report.noteText],
    ['Indicador', 'Referência', 'Leitura', 'Diagnóstico'],
    ...report.tableRows.map(r => [r.metric, r.baseline, r.current, r.status]),
    ...report.recommendations.map(r => ['Observação', r]),
  ];
  if (report.format === 'XLSX') {
    const { default: write } = await import('write-excel-file/browser');
    return write([
      ...rows, ...report.series.map((value, i) => [report.chartTitle, i + 1, value]),
    ], { columns: [{width: 42}, {width: 65}, {width: 24}, {width: 22}] }).toBlob();
  }

  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(normal.getCharacterSet());
  const clean = (text: string) => Array.from(text, c => supported.has(c.codePointAt(0)!) ? c : ' ').join('');
  const ink = rgb(0.04, 0.12, 0.24);
  const orange = rgb(0.76, 0.28, 0.02);
  let page = pdf.addPage();
  let y = 780;
  function reserve(height: number) {
    if (y - height < 38) { page = pdf.addPage(); y = 780; }
  }
  for (const [i, row] of rows.entries()) {
    const size = i === 0 ? 18 : 11;
    const font = i === 0 || i === 7 ? bold : normal;
    let line = '';
    const flush = () => {
      reserve(size + 8);
      page.drawText(line, { x: 42, y, font, size, color: i === 0 ? orange : ink });
      y -= size + 8;
      line = '';
    };
    for (const c of clean(row.join('   |   '))) {
      if (font.widthOfTextAtSize(line + c, size) > 500) flush();
      line += c;
    }
    flush();
    if (i === 0 || i === 6) y -= 10;
  }
  if (report.series.length > 1) {
    reserve(170);
    y -= 18;
    page.drawText(clean(report.chartTitle), { x:42, y, size:12, font:bold, color:ink });
    const min = Math.min(...report.series);
    const span = Math.max(0.01, Math.max(...report.series) - min);
    const points = report.series.map((v,i) => ({
      x: 44 + i * 484 / (report.series.length - 1), y: y - 120 + (v - min) * 92 / span,
    }));
    points.slice(1).forEach((end,i) => page.drawLine({start:points[i], end, thickness:1.8, color:orange}));
    page.drawText(clean(report.xLabels.join('     ') + '     /     ' + report.calloutText), {x:42,y:y-142,font:normal,size:10,color:ink});
  }
  return new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' });
}
