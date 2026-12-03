import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

/** One printable match line in a day's order of play. */
export interface SchedulePdfRow {
  order: number;
  time: string;
  court: string;
  event: string;
  round: string;
  sideA: string;
  sideB: string;
  /** "4-2" once played, "Live" while on court, else empty. */
  score: string;
}

export interface SchedulePdfSession {
  label: string;
  rows: SchedulePdfRow[];
}

/**
 * One day's order of play as an A4 PDF (download on desktop, share sheet /
 * Files on phones): tournament title, the day, then each session as a table.
 */
export function downloadDaySchedulePdf({
  title,
  venue,
  dayLabel,
  filterLabel,
  sessions,
  fileName
}: {
  title: string;
  venue?: string;
  dayLabel: string;
  /** e.g. "Men(A) Singles only" when the event filter is on. */
  filterLabel?: string;
  sessions: SchedulePdfSession[];
  fileName: string;
}): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 36;
  const total = sessions.reduce((n, s) => n + s.rows.length, 0);
  const hasScores = sessions.some((s) => s.rows.some((r) => r.score));

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 78, 'F');
  doc.setTextColor(190, 242, 100);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('ORDER OF PLAY', margin, 26);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(dayLabel, margin, 48);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(203, 213, 225);
  doc.text([title, venue].filter(Boolean).join('  ·  '), margin, 66);
  doc.text(`${total} ${total === 1 ? 'match' : 'matches'}${filterLabel ? `  ·  ${filterLabel}` : ''}`, pageW - margin, 66, {
    align: 'right'
  });

  let y = 100;
  for (const s of sessions) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    if (y > doc.internal.pageSize.getHeight() - 80) {
      doc.addPage();
      y = margin;
    }
    doc.text(s.label.toUpperCase(), margin, y);
    autoTable(doc, {
      startY: y + 6,
      margin: { left: margin, right: margin },
      head: [['#', 'Time', 'Court', 'Event', 'Round', 'Player / pair', '', 'Player / pair', ...(hasScores ? ['Score'] : [])]],
      body: s.rows.map((r) => [
        String(r.order),
        r.time,
        r.court,
        r.event,
        r.round,
        r.sideA,
        'vs',
        r.sideB,
        ...(hasScores ? [r.score] : [])
      ]),
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 9, cellPadding: 5, valign: 'middle', lineColor: [226, 232, 240], lineWidth: 0.5 },
      headStyles: { fillColor: [6, 95, 70], textColor: 255, fontStyle: 'bold', fontSize: 8 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 22, halign: 'center', textColor: [100, 116, 139] },
        1: { cellWidth: 52, fontStyle: 'bold' },
        2: { cellWidth: 34, halign: 'center' },
        3: { cellWidth: 74 },
        4: { cellWidth: 68 },
        5: { fontStyle: 'bold' },
        6: { cellWidth: 20, halign: 'center', textColor: [148, 163, 184], fontSize: 8 },
        7: { fontStyle: 'bold' },
        ...(hasScores ? { 8: { cellWidth: 38, halign: 'center', fontStyle: 'bold' } } : {})
      }
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 24;
  }

  // Footer on every page
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    const h = doc.internal.pageSize.getHeight();
    doc.text('Times may change on the day — check the live schedule on the site.', margin, h - 18);
    doc.text(`Page ${p} of ${pages}`, pageW - margin, h - 18, { align: 'right' });
  }

  doc.save(fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`);
}
