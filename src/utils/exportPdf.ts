import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AppSettings, BidCase, EvaluationSummary } from '../types/bid';
import {
  computeVendorLineTotal,
  formatIdr,
  formatUnitPrice,
  formatUsd,
  getDisplayRowNumbers,
  parseQuoteUnitPrice,
} from './calculations';

export function exportBidCaseToPdf(
  bidCase: BidCase,
  evaluation: EvaluationSummary,
  settings: AppSettings
): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 8;

  // Title & Document Control Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('PURCHASE ORDER BID ANALYSIS', pageWidth / 2, 12, { align: 'center' });

  doc.setFontSize(10);
  doc.setTextColor(3, 105, 161);
  doc.text(settings.documentControl.companyName, pageWidth - margin, 11, { align: 'right' });
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(settings.documentControl.formCode, pageWidth - margin, 15, { align: 'right' });
  doc.text(settings.documentControl.effectiveDate, pageWidth - margin, 18.5, { align: 'right' });

  // Metadata Block
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text('SUBJECT', margin, 17);
  doc.text('PR. NUMBER', margin, 21);
  doc.setFont('helvetica', 'normal');
  doc.text(`: ${bidCase.subject || '-'}`, margin + 24, 17);
  doc.text(`: ${bidCase.prNumber || '-'}`, margin + 24, 21);

  const midX = 112;
  doc.setFont('helvetica', 'bold');
  doc.text('OPENING DATE', midX, 16.5);
  doc.text('BID CLOSING DATE', midX, 20);
  doc.text('TOTAL VENDOR', midX, 23.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`: ${bidCase.openingDate || '-'}`, midX + 30, 16.5);
  doc.text(`: ${bidCase.bidClosingDate || '-'}`, midX + 30, 20);
  doc.text(`: ${bidCase.vendors.length}`, midX + 30, 23.5);

  // Build Main Comparison Table Header & Body
  const singleWinnerId =
    evaluation.awardEntries.length === 1 ? evaluation.awardEntries[0].vendorId : null;
  const winnerIdx = singleWinnerId
    ? bidCase.vendors.findIndex((v) => v.id === singleWinnerId)
    : -1;

  const headRow1: Array<string | { content: string; colSpan?: number; rowSpan?: number; styles?: Record<string, unknown> }> = [
    { content: 'No.', rowSpan: 3 },
    { content: 'ITEM PURCHASE DESCRIPTION', rowSpan: 3 },
    { content: 'Qty\nOrder', rowSpan: 3 },
    { content: 'Unit', rowSpan: 3 },
    { content: 'Owner Estimated (OE)', colSpan: 2, rowSpan: 2 },
    { content: 'Bid Amount for List of Bidder Invited', colSpan: Math.max(2, bidCase.vendors.length * 2) },
  ];

  const headRow2: Array<Record<string, unknown>> = bidCase.vendors.map((v, idx) => ({
    content: v.name,
    colSpan: 2,
    styles: idx === winnerIdx ? { fillColor: [255, 255, 0] } : undefined,
  }));

  const headRow3: Array<Record<string, unknown>> = [
    { content: 'Unit Price\nIDR' },
    { content: 'Total Price\nIDR' },
    ...bidCase.vendors.flatMap((_v, idx) => [
      {
        content: 'Unit Price\nIDR',
        styles: idx === winnerIdx ? { fillColor: [255, 255, 0] } : undefined,
      },
      {
        content: 'Total Price\nIDR',
        styles: idx === winnerIdx ? { fillColor: [255, 255, 0] } : undefined,
      },
    ]),
  ];

  const rowNums = getDisplayRowNumbers(bidCase.items);
  const bodyRows: Array<Array<string | Record<string, unknown>>> = [];

  bidCase.items.forEach((item, idx) => {
    const oeTotal = Math.round(item.qtyOrder * item.oeUnitPrice);
    const row: Array<string | Record<string, unknown>> = [
      { content: rowNums[idx], styles: { halign: 'center' } },
      { content: item.description, styles: { halign: 'left' } },
      { content: String(item.qtyOrder), styles: { halign: 'center' } },
      { content: item.unit, styles: { halign: 'center' } },
      { content: formatIdr(item.oeUnitPrice), styles: { halign: 'right' } },
      { content: formatIdr(oeTotal), styles: { halign: 'right' } },
    ];

    bidCase.vendors.forEach((v, vIdx) => {
      const isWin = vIdx === winnerIdx || item.awardedVendorId === v.id;
      const fill = isWin ? [255, 255, 0] : undefined;
      const parsed = parseQuoteUnitPrice(item.quotes[v.id]?.unitPrice);
      const tot = computeVendorLineTotal(item, v.id);
      row.push({
        content:
          parsed.kind === 'nq'
            ? 'NQ'
            : parsed.kind === 'invalid'
              ? parsed.raw
              : parsed.kind === 'number'
                ? formatUnitPrice(parsed.value)
                : '-',
        styles: {
          halign: parsed.kind === 'nq' || parsed.kind === 'invalid' ? 'center' : 'right',
          fillColor: fill,
        },
      });
      row.push({
        content:
          tot === 'NQ'
            ? 'NQ'
            : tot === 'INVALID'
              ? 'INVALID'
              : tot === null
                ? '-'
                : formatIdr(tot),
        styles: {
          halign: tot === 'NQ' || tot === 'INVALID' ? 'center' : 'right',
          fillColor: fill,
        },
      });
    });
    bodyRows.push(row);
  });

  // Commercial Terms
  const termList: Array<[string, keyof BidCase['vendors'][number]['terms']]> = [
    ['Note:', 'note'],
    ['Delivery Date:', 'deliveryDate'],
    ['Term of Payment:', 'termOfPayment'],
    ['Discount:', 'discount'],
    ['Warranty:', 'warranty'],
    ['Validity Offers:', 'validityOffers'],
    ['Transportation costs:', 'transportationCosts'],
  ];

  termList.forEach(([label, key]) => {
    const row: Array<string | Record<string, unknown>> = [
      '',
      { content: label, styles: { fontStyle: 'bold', halign: 'left' } },
      '',
      '',
      '',
      '',
      ...bidCase.vendors.map((v, vIdx) => ({
        content: v.terms[key] || '',
        colSpan: 2,
        styles: {
          halign: 'center',
          fillColor: vIdx === winnerIdx ? [255, 255, 0] : undefined,
        },
      })),
    ];
    bodyRows.push(row);
  });

  // Summary & FOREX rows
  bodyRows.push([
    { content: 'FOREX :', colSpan: 2, styles: { fontStyle: 'bold', halign: 'left' } },
    { content: 'Grand Total Cost in Rp', colSpan: 3, styles: { fontStyle: 'bold', halign: 'left' } },
    { content: formatIdr(evaluation.oeGrandTotalRp), styles: { halign: 'right', fontStyle: 'bold' } },
    ...bidCase.vendors.flatMap((v, vIdx) => {
      const vt = evaluation.vendorTotals[v.id];
      const fill = vIdx === winnerIdx ? [255, 255, 0] : undefined;
      return [
        { content: 'NET', styles: { halign: 'center', fillColor: fill } },
        { content: formatIdr(vt?.net ?? 0), styles: { halign: 'right', fillColor: fill } },
      ];
    }),
  ]);

  bodyRows.push([
    {
      content: `1 USD = IDR ${formatIdr(bidCase.forexUsd)}`,
      colSpan: 2,
      styles: { halign: 'left' },
    },
    { content: 'Grand Total Cost in US$', colSpan: 3, styles: { fontStyle: 'bold', halign: 'left' } },
    { content: formatUsd(evaluation.oeGrandTotalUsd), styles: { halign: 'right' } },
    ...bidCase.vendors.flatMap((v, vIdx) => {
      const vt = evaluation.vendorTotals[v.id];
      const fill = vIdx === winnerIdx ? [255, 255, 0] : undefined;
      return [
        { content: `PPN ${bidCase.taxRatePercent}%`, styles: { halign: 'center', fillColor: fill } },
        { content: formatIdr(vt?.ppn ?? 0), styles: { halign: 'right', fillColor: fill } },
      ];
    }),
  ]);

  bodyRows.push([
    {
      content: `1 EUR = IDR ${formatIdr(bidCase.forexEur)}`,
      colSpan: 2,
      styles: { halign: 'left' },
    },
    { content: 'F O B', colSpan: 2, styles: { fontStyle: 'bold', halign: 'left' } },
    { content: bidCase.fob || '-', colSpan: 2, styles: { halign: 'left' } },
    ...bidCase.vendors.flatMap((v, vIdx) => {
      const vt = evaluation.vendorTotals[v.id];
      const fill = vIdx === winnerIdx ? [255, 255, 0] : undefined;
      return [
        { content: 'TOTAL', styles: { halign: 'center', fontStyle: 'bold', fillColor: fill } },
        { content: formatIdr(vt?.total ?? 0), styles: { halign: 'right', fontStyle: 'bold', fillColor: fill } },
      ];
    }),
  ]);

  autoTable(doc, {
    startY: 26,
    margin: { left: margin, right: margin },
    head: [headRow1, headRow2, headRow3] as never,
    body: bodyRows as never,
    theme: 'grid',
    styles: {
      fontSize: 7,
      cellPadding: 1.2,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 8 },
      1: { cellWidth: 58 },
      2: { cellWidth: 11 },
      3: { cellWidth: 11 },
    },
  });

  const afterMainY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 130) + 4;

  // Decision Table (Left) + Justification (Right)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Vendor yang ditunjuk:', margin + 10, afterMainY);
  doc.text('Reason & Justification :', 118, afterMainY);

  const awardRows = (
    evaluation.awardEntries.length
      ? evaluation.awardEntries
      : [{ vendorName: '-', total: 0 }]
  ).map((e) => [e.vendorName, `IDR ${formatIdr(e.total)}`]);

  awardRows.push(['TOTAL (Include PPN)', `IDR ${formatIdr(evaluation.awardedGrandTotalInclPpn)}`]);

  autoTable(doc, {
    startY: afterMainY + 1.5,
    margin: { left: margin + 10, right: pageWidth - 110 },
    head: [['VENDOR', 'VALUE']],
    body: awardRows,
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: 1.3,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      1: { halign: 'right' },
    },
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  let justY = afterMainY + 4;
  bidCase.justifications.forEach((pt, idx) => {
    const wrapped = doc.splitTextToSize(`${idx + 1}. ${pt}`, pageWidth - 126);
    doc.text(wrapped, 118, justY);
    justY += wrapped.length * 3.5 + 1;
  });

  // Approval Signature Matrix
  if (settings.signatureMode !== 'hidden') {
    const afterDecY = Math.max(
      ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? afterMainY + 20),
      justY
    ) + 4;

    const slots =
      settings.signatureMode === 'compact-3'
        ? [
            { conditionLabel: 'Prepared by', roleTitle: 'Buyer', name: bidCase.approvals[0]?.name || '(Nama)', dateLabel: bidCase.approvals[0]?.dateLabel || 'Sign & date' },
            { conditionLabel: 'Checked by', roleTitle: 'Group SCM Manager', name: bidCase.approvals[1]?.name || '(Nama)', dateLabel: bidCase.approvals[1]?.dateLabel || 'Sign & date' },
            { conditionLabel: 'Approved by', roleTitle: 'Chief SCM Officer', name: bidCase.approvals[3]?.name || '(Nama)', dateLabel: bidCase.approvals[3]?.dateLabel || 'Sign & date' },
          ]
        : bidCase.approvals;

    autoTable(doc, {
      startY: afterDecY,
      margin: { left: margin, right: margin },
      body: [
        slots.map((s) => `${s.conditionLabel}\n${s.roleTitle}\n\n\n\n${s.name}\n${s.dateLabel}`),
      ],
      theme: 'grid',
      styles: {
        fontSize: 6.5,
        cellPadding: 1.8,
        minCellHeight: 24,
        textColor: [0, 0, 0],
        lineColor: [0, 0, 0],
        lineWidth: 0.2,
        valign: 'top',
      },
    });
  }

  const safePr = (bidCase.prNumber || bidCase.subject || 'Bid_Analysis').replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`PO_Bid_Analysis_${safePr}.pdf`);
}
