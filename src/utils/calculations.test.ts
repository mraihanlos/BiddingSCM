import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAwardEmailTemplate,
  buildDefaultJustifications,
  computeEvaluation,
  computeVendorLineTotal,
  formatDatePartsToDisplay,
  formatIdr,
  getDisplayRowNumbers,
  parseDiscountAmount,
  parseDisplayDateToParts,
  parseQuoteUnitPrice,
} from './calculations';
import { createSampleBidCase } from './sampleData';

test('parseQuoteUnitPrice handles NQ case-insensitively and currency strings', () => {
  assert.deepEqual(parseQuoteUnitPrice('NQ'), { kind: 'nq', value: null });
  assert.deepEqual(parseQuoteUnitPrice('nq'), { kind: 'nq', value: null });
  assert.deepEqual(parseQuoteUnitPrice(' No Quote '), { kind: 'nq', value: null });
  assert.deepEqual(parseQuoteUnitPrice(''), { kind: 'empty', value: null });
  assert.deepEqual(parseQuoteUnitPrice('Rp 125,000'), { kind: 'number', value: 125000 });
  assert.deepEqual(parseQuoteUnitPrice('1.250.000'), { kind: 'number', value: 1250000 });
});

test('getDisplayRowNumbers skips sub-items without incrementing No.', () => {
  const sample = createSampleBidCase();
  assert.deepEqual(getDisplayRowNumbers(sample.items), ['1', '', '2', '3', '4']);
});

test('sample bid case computes OE, NQ exclusion, PPN 11%, discounts, and FOREX accurately', () => {
  const sample = createSampleBidCase();
  const evalSummary = computeEvaluation(sample);

  // OE: (2*90000) + (1*92000) + (1*105000) + (2*105000) + (1*480000) = 180000 + 92000 + 105000 + 210000 + 480000 = 1067000
  assert.equal(evalSummary.oeGrandTotalRp, 1067000);
  assert.ok(evalSummary.oeGrandTotalUsd !== null);
  assert.equal(Math.round(evalSummary.oeGrandTotalUsd * 100) / 100, 65.86);

  // Vendor 1 has item-4 as NQ -> must not throw NaN and must be marked incomplete
  assert.equal(computeVendorLineTotal(sample.items[4], 'v-1'), 'NQ');
  const v1 = evalSummary.vendorTotals['v-1'];
  assert.equal(v1.nqCount, 1);
  assert.equal(v1.isComplete, false);
  // v1 subtotal: 2*92000 + 95000 + 108000 + 2*105000 = 184000 + 95000 + 108000 + 210000 = 597000
  assert.equal(v1.net, 597000);
  assert.equal(v1.ppn, Math.round(597000 * 0.11));
  assert.equal(v1.total, 597000 + Math.round(597000 * 0.11));

  // Vendor 2 has 2% discount
  const v2 = evalSummary.vendorTotals['v-2'];
  // subtotal: 2*92000 + 96000 + 108000 + 2*108000 + 506000 = 184000 + 96000 + 108000 + 216000 + 506000 = 1110000
  assert.equal(v2.subtotalItems, 1110000);
  assert.equal(v2.discountAmount, 22200);
  assert.equal(v2.net, 1087800);
  assert.equal(v2.isComplete, true);

  // Vendor 3 is complete and cheapest complete bidder
  const v3 = evalSummary.vendorTotals['v-3'];
  // subtotal: 2*82000 + 85000 + 98000 + 2*98000 + 455000 = 164000 + 85000 + 98000 + 196000 + 455000 = 998000
  assert.equal(v3.net, 998000);
  assert.equal(v3.ppn, 109780);
  assert.equal(v3.total, 1107780);
  assert.equal(evalSummary.lowestCompleteVendorId, 'v-3');
  assert.equal(evalSummary.exceedsOeBudget, false);
  assert.ok(v3.savingsVsInitialPct !== null && v3.savingsVsInitialPct > 8);
});

test('flags OE budget overrun when winning vendor exceeds OE', () => {
  const sample = createSampleBidCase();
  sample.selectedWinnerId = 'v-2'; // net 1,087,800 > OE 1,067,000
  sample.items.forEach((it) => {
    it.awardedVendorId = 'v-2';
  });
  const evalSummary = computeEvaluation(sample);
  assert.equal(evalSummary.exceedsOeBudget, true);
  assert.ok(evalSummary.oeVarianceRp < 0);
});

test('multi-vendor item selection aggregates different awarded vendors accurately with PPN', () => {
  const sample = createSampleBidCase();
  sample.items[0].awardedVendorId = 'v-3'; // 2 * 82000 = 164000
  sample.items[1].awardedVendorId = 'v-3'; // 1 * 85000 = 85000
  sample.items[2].awardedVendorId = 'v-1'; // 1 * 108000 = 108000
  sample.items[3].awardedVendorId = 'v-1'; // 2 * 105000 = 210000
  sample.items[4].awardedVendorId = 'v-2'; // 1 * 506000 = 506000 (minus 2% = 495880)

  const evalSummary = computeEvaluation(sample);
  assert.equal(evalSummary.awardEntries.length, 3);
  const v1Award = evalSummary.awardEntries.find((e) => e.vendorId === 'v-1');
  const v3Award = evalSummary.awardEntries.find((e) => e.vendorId === 'v-3');
  assert.equal(v1Award?.net, 318000);
  assert.equal(v3Award?.net, 249000);
  const justifications = buildDefaultJustifications(sample, evalSummary);
  assert.ok(justifications[1].includes('3 rekanan'));
});

test('discount parsing, IDR formatting, justification and award email templates work cleanly', () => {
  assert.equal(parseDiscountAmount('5%', 1000000), 50000);
  assert.equal(parseDiscountAmount('Rp 75,000', 1000000), 75000);
  assert.equal(formatIdr(1107780), '1,107,780');
  assert.equal(formatIdr(0), '-');

  const sample = createSampleBidCase();
  const evalSummary = computeEvaluation(sample);
  const justifications = buildDefaultJustifications(sample, evalSummary);
  assert.ok(justifications[0].includes('3 rekanan'));
  assert.ok(justifications[1].includes('PT Laboratorium Solusi Indonesia'));

  const email = buildAwardEmailTemplate(sample, evalSummary, sample.vendors[2], 'id');
  assert.ok(email.subject.includes('ASB/2026/11/K00/441'));
  assert.ok(email.body.includes('1,107,780'));
  assert.ok(email.body.includes('max 2 weeks after PO'));
});

test('calendar date helpers parse and format dates cleanly without timezone shift', () => {
  assert.deepEqual(parseDisplayDateToParts('December 7, 2026'), { year: 2026, month: 11, day: 7 });
  assert.deepEqual(parseDisplayDateToParts('October 1, 2026'), { year: 2026, month: 9, day: 1 });
  assert.deepEqual(parseDisplayDateToParts('2026-11-15'), { year: 2026, month: 10, day: 15 });
  assert.deepEqual(parseDisplayDateToParts('08/10/2026'), { year: 2026, month: 9, day: 8 });
  assert.deepEqual(parseDisplayDateToParts('7 Juli 2025'), { year: 2025, month: 6, day: 7 });
  assert.equal(parseDisplayDateToParts('not a date'), null);
  assert.equal(formatDatePartsToDisplay(2026, 9, 15), 'October 15, 2026');
  assert.equal(formatDatePartsToDisplay(2026, 11, 7), 'December 7, 2026');
});

