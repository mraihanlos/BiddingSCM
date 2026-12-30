import ExcelJS from 'exceljs';
import type { AppSettings, BidCase, EvaluationSummary } from '../types/bid';
import {
  getDisplayRowNumbers,
  parseDiscountAmount,
  parseQuoteUnitPrice,
  parseTransportCost,
} from './calculations';

function colLetter(colIdx: number): string {
  let n = colIdx;
  let str = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    str = String.fromCharCode(65 + rem) + str;
    n = Math.floor((n - 1) / 26);
  }
  return str;
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF000000' } },
  left: { style: 'thin', color: { argb: 'FF000000' } },
  bottom: { style: 'thin', color: { argb: 'FF000000' } },
  right: { style: 'thin', color: { argb: 'FF000000' } },
};

const YELLOW_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFFFFF00' },
};

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF1F5F9' },
};

export async function exportBidCaseToExcel(
  bidCase: BidCase,
  evaluation: EvaluationSummary,
  settings: AppSettings
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'PO Bid Analysis & Negotiation Suite';
  wb.created = new Date();

  const ws = wb.addWorksheet('PO Bid Analysis', {
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      margins: {
        left: 0.3,
        right: 0.3,
        top: 0.3,
        bottom: 0.3,
        header: 0.15,
        footer: 0.15,
      },
    },
  });

  const vendorCount = bidCase.vendors.length;
  const totalCols = 6 + vendorCount * 2; // A..F (No, Desc, Qty, Unit, OE Unit, OE Total) + 2 cols per vendor
  const lastCol = colLetter(totalCols);

  // Column widths
  ws.getColumn(1).width = 5;
  ws.getColumn(2).width = 36;
  ws.getColumn(3).width = 9;
  ws.getColumn(4).width = 8;
  ws.getColumn(5).width = 14;
  ws.getColumn(6).width = 15;
  for (let i = 0; i < vendorCount; i++) {
    ws.getColumn(7 + i * 2).width = 14;
    ws.getColumn(8 + i * 2).width = 15;
  }

  // Row 1: Title + Company Header
  ws.mergeCells(`A1:${colLetter(Math.max(6, totalCols - 2))}1`);
  const titleCell = ws.getCell('A1');
  titleCell.value = 'PURCHASE ORDER BID ANALYSIS';
  titleCell.font = { name: 'Trebuchet MS', size: 13, bold: true };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };

  ws.mergeCells(`${colLetter(totalCols - 1)}1:${lastCol}1`);
  const brandCell = ws.getCell(`${colLetter(totalCols - 1)}1`);
  brandCell.value = settings.documentControl.companyName;
  brandCell.font = { name: 'Trebuchet MS', size: 12, bold: true, color: { argb: 'FF0369A1' } };
  brandCell.alignment = { horizontal: 'right', vertical: 'middle' };

  // Row 2-4: Metadata + Document Control
  ws.getCell('A2').value = 'SUBJECT';
  ws.getCell('A2').font = { name: 'Trebuchet MS', size: 9, bold: true };
  ws.getCell('B2').value = `: ${bidCase.subject}`;
  ws.getCell('B2').font = { name: 'Trebuchet MS', size: 9 };

  ws.getCell('A3').value = 'PR. NUMBER';
  ws.getCell('A3').font = { name: 'Trebuchet MS', size: 9, bold: true };
  ws.getCell('B3').value = `: ${bidCase.prNumber}`;
  ws.getCell('B3').font = { name: 'Trebuchet MS', size: 9 };

  ws.getCell('E2').value = 'OPENING DATE';
  ws.getCell('E2').font = { name: 'Trebuchet MS', size: 9, bold: true };
  ws.getCell('F2').value = `: ${bidCase.openingDate}`;
  ws.getCell('F2').font = { name: 'Trebuchet MS', size: 9 };

  ws.getCell('E3').value = 'BID CLOSING DATE';
  ws.getCell('E3').font = { name: 'Trebuchet MS', size: 9, bold: true };
  ws.getCell('F3').value = `: ${bidCase.bidClosingDate}`;
  ws.getCell('F3').font = { name: 'Trebuchet MS', size: 9 };

  ws.getCell('E4').value = 'TOTAL VENDOR';
  ws.getCell('E4').font = { name: 'Trebuchet MS', size: 9, bold: true };
  ws.getCell('F4').value = `: ${vendorCount}`;
  ws.getCell('F4').font = { name: 'Trebuchet MS', size: 9 };

  ws.mergeCells(`${colLetter(totalCols - 1)}2:${lastCol}2`);
  const formCodeCell = ws.getCell(`${colLetter(totalCols - 1)}2`);
  formCodeCell.value = settings.documentControl.formCode;
  formCodeCell.font = { name: 'Trebuchet MS', size: 8, bold: true };
  formCodeCell.alignment = { horizontal: 'right' };

  ws.mergeCells(`${colLetter(totalCols - 1)}3:${lastCol}3`);
  const effDateCell = ws.getCell(`${colLetter(totalCols - 1)}3`);
  effDateCell.value = settings.documentControl.effectiveDate;
  effDateCell.font = { name: 'Trebuchet MS', size: 8 };
  effDateCell.alignment = { horizontal: 'right' };

  // Table Headers: Rows 6, 7, 8
  const h1 = 6;
  const h2 = 7;
  const h3 = 8;

  ws.mergeCells(`A${h1}:A${h3}`);
  ws.mergeCells(`B${h1}:B${h3}`);
  ws.mergeCells(`C${h1}:C${h3}`);
  ws.mergeCells(`D${h1}:D${h3}`);
  ws.mergeCells(`E${h1}:F${h2}`);

  ws.getCell(`A${h1}`).value = 'No.';
  ws.getCell(`B${h1}`).value = 'ITEM PURCHASE DESCRIPTION';
  ws.getCell(`C${h1}`).value = 'Qty\nOrder';
  ws.getCell(`D${h1}`).value = 'Unit';
  ws.getCell(`E${h1}`).value = 'Owner Estimated (OE)';
  ws.getCell(`E${h3}`).value = 'Unit Price\nIDR';
  ws.getCell(`F${h3}`).value = 'Total Price\nIDR';

  if (vendorCount > 0) {
    ws.mergeCells(`G${h1}:${lastCol}${h1}`);
    ws.getCell(`G${h1}`).value = 'Bid Amount for List of Bidder Invited';
  }

  const singleWinnerId =
    evaluation.awardEntries.length === 1 ? evaluation.awardEntries[0].vendorId : null;

  bidCase.vendors.forEach((vendor, idx) => {
    const uCol = 7 + idx * 2;
    const tCol = 8 + idx * 2;
    const isWinnerCol = singleWinnerId === vendor.id;
    ws.mergeCells(`${colLetter(uCol)}${h2}:${colLetter(tCol)}${h2}`);
    ws.getCell(`${colLetter(uCol)}${h2}`).value = vendor.name;
    ws.getCell(`${colLetter(uCol)}${h3}`).value = 'Unit Price\nIDR';
    ws.getCell(`${colLetter(tCol)}${h3}`).value = 'Total Price\nIDR';

    if (isWinnerCol) {
      ws.getCell(`${colLetter(uCol)}${h2}`).fill = YELLOW_FILL;
      ws.getCell(`${colLetter(uCol)}${h3}`).fill = YELLOW_FILL;
      ws.getCell(`${colLetter(tCol)}${h3}`).fill = YELLOW_FILL;
    }
  });

  for (let r = h1; r <= h3; r++) {
    ws.getRow(r).height = r === h3 ? 28 : 20;
    for (let c = 1; c <= totalCols; c++) {
      const cell = ws.getCell(r, c);
      cell.font = { name: 'Trebuchet MS', size: 9, bold: true };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = THIN_BORDER;
      if (!cell.fill) cell.fill = HEADER_FILL;
    }
  }

  // Line Items
  const firstItemRow = 9;
  const rowNums = getDisplayRowNumbers(bidCase.items);

  bidCase.items.forEach((item, idx) => {
    const r = firstItemRow + idx;
    ws.getRow(r).height = 20;

    ws.getCell(r, 1).value = rowNums[idx];
    ws.getCell(r, 1).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.getCell(r, 2).value = item.description;
    ws.getCell(r, 2).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

    ws.getCell(r, 3).value = item.qtyOrder;
    ws.getCell(r, 3).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.getCell(r, 4).value = item.unit;
    ws.getCell(r, 4).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.getCell(r, 5).value = item.oeUnitPrice;
    ws.getCell(r, 5).numFmt = '#,##0;(#,##0);"-"';
    ws.getCell(r, 5).alignment = { horizontal: 'right', vertical: 'middle' };

    ws.getCell(r, 6).value = { formula: `C${r}*E${r}` };
    ws.getCell(r, 6).numFmt = '#,##0;(#,##0);"-"';
    ws.getCell(r, 6).alignment = { horizontal: 'right', vertical: 'middle' };

    bidCase.vendors.forEach((vendor, vIdx) => {
      const uCol = 7 + vIdx * 2;
      const tCol = 8 + vIdx * 2;
      const uLtr = colLetter(uCol);
      const isWinnerCell =
        singleWinnerId === vendor.id || item.awardedVendorId === vendor.id;

      const parsed = parseQuoteUnitPrice(item.quotes[vendor.id]?.unitPrice);
      const uCell = ws.getCell(r, uCol);
      const tCell = ws.getCell(r, tCol);

      if (parsed.kind === 'nq') {
        uCell.value = 'NQ';
        uCell.alignment = { horizontal: 'center', vertical: 'middle' };
        tCell.value = 'NQ';
        tCell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else if (parsed.kind === 'number') {
        uCell.value = parsed.value;
        uCell.numFmt = '#,##0;(#,##0);"-"';
        uCell.alignment = { horizontal: 'right', vertical: 'middle' };
        tCell.value = { formula: `IF(ISNUMBER(${uLtr}${r}),C${r}*${uLtr}${r},"NQ")` };
        tCell.numFmt = '#,##0;(#,##0);"-"';
        tCell.alignment = { horizontal: 'right', vertical: 'middle' };
      } else {
        uCell.value = null;
        tCell.value = null;
      }

      if (isWinnerCell) {
        uCell.fill = YELLOW_FILL;
        tCell.fill = YELLOW_FILL;
      }
    });

    for (let c = 1; c <= totalCols; c++) {
      const cell = ws.getCell(r, c);
      cell.font = { name: 'Trebuchet MS', size: 9 };
      cell.border = THIN_BORDER;
    }
  });

  const lastItemRow = firstItemRow + Math.max(0, bidCase.items.length - 1);

  // Commercial Terms Rows
  const termRows: Array<{ label: string; key: keyof BidCase['vendors'][number]['terms'] }> = [
    { label: 'Note:', key: 'note' },
    { label: 'Delivery Date:', key: 'deliveryDate' },
    { label: 'Term of Payment:', key: 'termOfPayment' },
    { label: 'Discount:', key: 'discount' },
    { label: 'Warranty:', key: 'warranty' },
    { label: 'Validity Offers:', key: 'validityOffers' },
    { label: 'Transportation costs:', key: 'transportationCosts' },
  ];

  let curRow = lastItemRow + 1;
  termRows.forEach((tr) => {
    ws.getRow(curRow).height = tr.key === 'termOfPayment' ? 28 : 19;
    ws.getCell(curRow, 2).value = tr.label;
    ws.getCell(curRow, 2).font = { name: 'Trebuchet MS', size: 9, bold: true };

    bidCase.vendors.forEach((vendor, vIdx) => {
      const uCol = 7 + vIdx * 2;
      const tCol = 8 + vIdx * 2;
      const isWinnerCol = singleWinnerId === vendor.id;
      ws.mergeCells(`${colLetter(uCol)}${curRow}:${colLetter(tCol)}${curRow}`);
      const cell = ws.getCell(curRow, uCol);
      cell.value = vendor.terms[tr.key] || '';
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      if (isWinnerCol) cell.fill = YELLOW_FILL;
    });

    for (let c = 1; c <= totalCols; c++) {
      const cell = ws.getCell(curRow, c);
      if (c !== 2) cell.font = { name: 'Trebuchet MS', size: 9 };
      cell.border = THIN_BORDER;
    }
    curRow += 1;
  });

  // Financial Summary & FOREX Block (3 rows)
  const netRow = curRow;
  const ppnRow = curRow + 1;
  const totRow = curRow + 2;

  ws.getCell(netRow, 1).value = 'FOREX :';
  ws.getCell(netRow, 1).font = { name: 'Trebuchet MS', size: 9, bold: true };
  ws.getCell(ppnRow, 1).value = '1 USD =';
  ws.getCell(ppnRow, 2).value = bidCase.forexUsd;
  ws.getCell(ppnRow, 2).numFmt = '"IDR "#,##0';
  ws.getCell(totRow, 1).value = '1 EUR =';
  ws.getCell(totRow, 2).value = bidCase.forexEur;
  ws.getCell(totRow, 2).numFmt = '"IDR "#,##0';

  ws.mergeCells(`C${netRow}:E${netRow}`);
  ws.getCell(`C${netRow}`).value = 'Grand Total Cost in Rp';
  ws.getCell(`C${netRow}`).font = { name: 'Trebuchet MS', size: 9, bold: true };
  ws.getCell(`F${netRow}`).value = { formula: `SUM(F${firstItemRow}:F${lastItemRow})` };
  ws.getCell(`F${netRow}`).numFmt = '#,##0;(#,##0);"-"';
  ws.getCell(`F${netRow}`).alignment = { horizontal: 'right' };

  ws.mergeCells(`C${ppnRow}:E${ppnRow}`);
  ws.getCell(`C${ppnRow}`).value = 'Grand Total Cost in US$';
  ws.getCell(`C${ppnRow}`).font = { name: 'Trebuchet MS', size: 9, bold: true };
  ws.getCell(`F${ppnRow}`).value = { formula: `IF(B${ppnRow}>0,F${netRow}/B${ppnRow},0)` };
  ws.getCell(`F${ppnRow}`).numFmt = '#,##0.00;(#,##0.00);"-"';
  ws.getCell(`F${ppnRow}`).alignment = { horizontal: 'right' };

  ws.mergeCells(`C${totRow}:D${totRow}`);
  ws.getCell(`C${totRow}`).value = 'F O B';
  ws.getCell(`C${totRow}`).font = { name: 'Trebuchet MS', size: 9, bold: true };
  ws.mergeCells(`E${totRow}:F${totRow}`);
  ws.getCell(`E${totRow}`).value = bidCase.fob;

  const taxDecimal = (bidCase.taxRatePercent || 11) / 100;

  bidCase.vendors.forEach((vendor, vIdx) => {
    const uCol = 7 + vIdx * 2;
    const tCol = 8 + vIdx * 2;
    const tLtr = colLetter(tCol);
    const isWinnerCol = singleWinnerId === vendor.id;
    const vt = evaluation.vendorTotals[vendor.id];
    const discountAmt = vt?.discountAmount ?? parseDiscountAmount(vendor.terms.discount, vt?.subtotalItems ?? 0, vendor.fixedDiscountRule);
    const transportAmt = vt?.transportAmount ?? parseTransportCost(vendor.terms.transportationCosts);

    ws.getCell(netRow, uCol).value = 'NET';
    ws.getCell(netRow, uCol).alignment = { horizontal: 'center' };
    const netFormula =
      discountAmt > 0 || transportAmt > 0
        ? `MAX(0,SUM(${tLtr}${firstItemRow}:${tLtr}${lastItemRow})-${discountAmt})+${transportAmt}`
        : `SUM(${tLtr}${firstItemRow}:${tLtr}${lastItemRow})`;
    ws.getCell(netRow, tCol).value = { formula: netFormula };
    ws.getCell(netRow, tCol).numFmt = '#,##0;(#,##0);"-"';
    ws.getCell(netRow, tCol).alignment = { horizontal: 'right' };

    ws.getCell(ppnRow, uCol).value = `PPN ${bidCase.taxRatePercent}%`;
    ws.getCell(ppnRow, uCol).alignment = { horizontal: 'center' };
    ws.getCell(ppnRow, tCol).value = { formula: `ROUND(${tLtr}${netRow}*${taxDecimal},0)` };
    ws.getCell(ppnRow, tCol).numFmt = '#,##0;(#,##0);"-"';
    ws.getCell(ppnRow, tCol).alignment = { horizontal: 'right' };

    ws.getCell(totRow, uCol).value = 'TOTAL';
    ws.getCell(totRow, uCol).alignment = { horizontal: 'center' };
    ws.getCell(totRow, tCol).value = { formula: `${tLtr}${netRow}+${tLtr}${ppnRow}` };
    ws.getCell(totRow, tCol).numFmt = '#,##0;(#,##0);"-"';
    ws.getCell(totRow, tCol).alignment = { horizontal: 'right' };

    if (isWinnerCol) {
      [netRow, ppnRow, totRow].forEach((rr) => {
        ws.getCell(rr, uCol).fill = YELLOW_FILL;
        ws.getCell(rr, tCol).fill = YELLOW_FILL;
      });
    }
  });

  [netRow, ppnRow, totRow].forEach((rr) => {
    ws.getRow(rr).height = 20;
    for (let c = 1; c <= totalCols; c++) {
      const cell = ws.getCell(rr, c);
      cell.font = { name: 'Trebuchet MS', size: 9, bold: rr === totRow || c === 1 || c === 3 };
      cell.border = THIN_BORDER;
    }
  });

  // Decision & Justification Block
  const decStart = totRow + 2;
  ws.getCell(decStart, 2).value = 'Vendor yang ditunjuk:';
  ws.getCell(decStart, 2).font = { name: 'Trebuchet MS', size: 9, bold: true };

  ws.getCell(decStart, 6).value = 'Reason & Justification :';
  ws.getCell(decStart, 6).font = { name: 'Trebuchet MS', size: 9, bold: true };

  ws.getCell(decStart + 1, 2).value = 'VENDOR';
  ws.getCell(decStart + 1, 2).font = { name: 'Trebuchet MS', size: 9, bold: true };
  ws.getCell(decStart + 1, 2).alignment = { horizontal: 'center' };
  ws.getCell(decStart + 1, 2).fill = HEADER_FILL;
  ws.getCell(decStart + 1, 2).border = THIN_BORDER;

  ws.mergeCells(`C${decStart + 1}:E${decStart + 1}`);
  ws.getCell(decStart + 1, 3).value = 'VALUE';
  ws.getCell(decStart + 1, 3).font = { name: 'Trebuchet MS', size: 9, bold: true };
  ws.getCell(decStart + 1, 3).alignment = { horizontal: 'center' };
  ws.getCell(decStart + 1, 3).fill = HEADER_FILL;
  for (let c = 3; c <= 5; c++) ws.getCell(decStart + 1, c).border = THIN_BORDER;

  const entries = evaluation.awardEntries.length
    ? evaluation.awardEntries
    : [{ vendorId: '', vendorName: '-', itemIds: [], net: 0, ppn: 0, total: 0 }];

  entries.forEach((entry, idx) => {
    const r = decStart + 2 + idx;
    ws.getCell(r, 2).value = entry.vendorName;
    ws.getCell(r, 2).font = { name: 'Trebuchet MS', size: 9 };
    ws.getCell(r, 2).border = THIN_BORDER;
    ws.mergeCells(`C${r}:E${r}`);
    ws.getCell(r, 3).value = entry.total;
    ws.getCell(r, 3).numFmt = '"IDR "#,##0';
    ws.getCell(r, 3).alignment = { horizontal: 'right' };
    ws.getCell(r, 3).font = { name: 'Trebuchet MS', size: 9 };
    for (let c = 3; c <= 5; c++) ws.getCell(r, c).border = THIN_BORDER;
  });

  const awardTotalRow = decStart + 2 + entries.length;
  ws.getCell(awardTotalRow, 2).value = 'TOTAL (Include PPN)';
  ws.getCell(awardTotalRow, 2).font = { name: 'Trebuchet MS', size: 9, bold: true };
  ws.getCell(awardTotalRow, 2).border = THIN_BORDER;
  ws.mergeCells(`C${awardTotalRow}:E${awardTotalRow}`);
  ws.getCell(awardTotalRow, 3).value = evaluation.awardedGrandTotalInclPpn;
  ws.getCell(awardTotalRow, 3).numFmt = '"IDR "#,##0';
  ws.getCell(awardTotalRow, 3).alignment = { horizontal: 'right' };
  ws.getCell(awardTotalRow, 3).font = { name: 'Trebuchet MS', size: 9, bold: true };
  for (let c = 3; c <= 5; c++) ws.getCell(awardTotalRow, c).border = THIN_BORDER;

  bidCase.justifications.forEach((line, idx) => {
    const r = decStart + 1 + idx;
    ws.mergeCells(`F${r}:${lastCol}${r}`);
    const cell = ws.getCell(r, 6);
    cell.value = `${idx + 1}. ${line}`;
    cell.font = { name: 'Trebuchet MS', size: 9 };
    cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
  });

  // Approval Signature Matrix (if enabled)
  if (settings.signatureMode !== 'hidden') {
    const sigRow = Math.max(awardTotalRow, decStart + 1 + bidCase.justifications.length) + 2;
    const slots =
      settings.signatureMode === 'compact-3'
        ? [
            { conditionLabel: 'Prepared by', roleTitle: 'Buyer', name: bidCase.approvals[0]?.name || '(Nama)', dateLabel: bidCase.approvals[0]?.dateLabel || 'Sign & date' },
            { conditionLabel: 'Checked by', roleTitle: 'Group SCM Manager', name: bidCase.approvals[1]?.name || '(Nama)', dateLabel: bidCase.approvals[1]?.dateLabel || 'Sign & date' },
            { conditionLabel: 'Approved by', roleTitle: 'Chief SCM Officer', name: bidCase.approvals[3]?.name || '(Nama)', dateLabel: bidCase.approvals[3]?.dateLabel || 'Sign & date' },
          ]
        : bidCase.approvals;

    ws.getRow(sigRow).height = 76;
    slots.forEach((slot, idx) => {
      const col = idx + 1;
      if (col > totalCols) return;
      const cell = ws.getCell(sigRow, col);
      cell.value = `${slot.conditionLabel}\n${slot.roleTitle}\n\n\n${slot.name}\n${slot.dateLabel}`;
      cell.font = { name: 'Trebuchet MS', size: 8 };
      cell.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
      cell.border = THIN_BORDER;
    });
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const safePr = (bidCase.prNumber || bidCase.subject || 'Bid_Analysis').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `PO_Bid_Analysis_${safePr}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
