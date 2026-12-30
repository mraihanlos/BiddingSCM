import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyParsedQuotationToCase,
  buildAwardEmailTemplate,
  buildDefaultJustifications,
  computeEvaluation,
  computeOptimalLandedSplitAward,
  computeVendorLineTotal,
  formatDatePartsToDisplay,
  formatIdr,
  formatUnitPrice,
  getDisplayRowNumbers,
  getVendorSelectionWarnings,
  parseDiscountAmount,
  parseDiscountTerm,
  parseDisplayDateToParts,
  parseNumericCurrency,
  parseQuoteUnitPrice,
  parseTransportTerm,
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

test('Phase 1.1: decimal-comma parsing and unreadable input rejection (never silent 0)', () => {
  assert.equal(parseNumericCurrency('125000,50'), 125000.5);
  assert.equal(parseNumericCurrency('1250,5'), 1250.5);
  assert.equal(parseNumericCurrency('125.000,50'), 125000.5);
  assert.equal(parseNumericCurrency('1,250,000.50'), 1250000.5);
  assert.equal(parseNumericCurrency('Rp 125.000,50'), 125000.5);
  assert.equal(parseNumericCurrency('500rb'), 500000);
  assert.equal(parseNumericCurrency('1,5jt'), 1500000);
  assert.equal(parseNumericCurrency('250k'), 250000);
  assert.equal(parseNumericCurrency('abc'), null);
  assert.equal(parseNumericCurrency('125.00.00'), null);
  assert.equal(parseNumericCurrency('TBA'), null);

  assert.deepEqual(parseQuoteUnitPrice('125000,50'), { kind: 'number', value: 125000.5 });
  assert.deepEqual(parseQuoteUnitPrice('1250,5'), { kind: 'number', value: 1250.5 });
  assert.deepEqual(parseQuoteUnitPrice('TBA'), { kind: 'invalid', value: null, raw: 'TBA' });
  assert.deepEqual(parseQuoteUnitPrice('125.00.00'), {
    kind: 'invalid',
    value: null,
    raw: '125.00.00',
  });
  assert.equal(formatUnitPrice(125000.5), '125,000.5');

  const sample = createSampleBidCase();
  sample.items[0].quotes['v-1'] = { unitPrice: 'TBA' };
  assert.equal(computeVendorLineTotal(sample.items[0], 'v-1'), 'INVALID');
  const evalSummary = computeEvaluation(sample);
  assert.equal(evalSummary.vendorTotals['v-1'].invalidPriceCount, 1);
  assert.equal(evalSummary.vendorTotals['v-1'].isComplete, false);
});

test('Phase 1.2: shipping and discount parsing handles shorthand, annotated text, and flags unclear terms', () => {
  assert.deepEqual(parseTransportTerm('500rb'), { status: 'parsed', amount: 500000 });
  assert.deepEqual(parseTransportTerm('Rp 500.000 (include asuransi)'), {
    status: 'parsed',
    amount: 500000,
  });
  assert.deepEqual(parseTransportTerm('500rb (include asuransi)'), {
    status: 'parsed',
    amount: 500000,
  });
  assert.deepEqual(parseTransportTerm('Free delivery Jabodetabek'), {
    status: 'free',
    amount: 0,
  });
  assert.deepEqual(parseTransportTerm('Included'), { status: 'free', amount: 0 });
  const loco = parseTransportTerm('Loco Bekasi');
  assert.equal(loco.status, 'unclear');
  assert.equal(loco.amount, null);

  const discRb = parseDiscountTerm('500rb', { subtotal: 2000000 });
  assert.equal(discRb.status, 'parsed');
  assert.equal(discRb.kind, 'fixed');
  assert.equal(discRb.amount, 500000);

  const discAnnotated = parseDiscountTerm('Rp 500.000 (potongan awal)', { subtotal: 2000000 });
  assert.equal(discAnnotated.status, 'parsed');
  assert.equal(discAnnotated.amount, 500000);

  const discPctComma = parseDiscountTerm('2,5%', { subtotal: 1000000 });
  assert.equal(discPctComma.status, 'parsed');
  assert.equal(discPctComma.kind, 'percent');
  assert.equal(discPctComma.amount, 25000);

  const discUnclear = parseDiscountTerm('Sesuai volume PO', { subtotal: 1000000 });
  assert.equal(discUnclear.status, 'unclear');
  assert.equal(discUnclear.amount, null);
});

test('Phase 1.3: auto-pick minimizes landed NET cost including shipping and discounts', () => {
  // Scenario A: Splitting saves 20,000 on raw item prices,
  // but each vendor charges 100,000 shipping -> keeping a single vendor saves 80,000 landed.
  const caseA = createSampleBidCase();
  caseA.vendors = caseA.vendors.slice(0, 2);
  caseA.items = caseA.items.slice(0, 2);
  caseA.items[0].qtyOrder = 1;
  caseA.items[1].qtyOrder = 1;
  caseA.items[0].quotes = { 'v-1': { unitPrice: '100000' }, 'v-2': { unitPrice: '110000' } };
  caseA.items[1].quotes = { 'v-1': { unitPrice: '110000' }, 'v-2': { unitPrice: '100000' } };
  caseA.vendors[0].terms.discount = '';
  caseA.vendors[1].terms.discount = '';
  caseA.vendors[0].terms.transportationCosts = 'Rp 100.000';
  caseA.vendors[1].terms.transportationCosts = 'Rp 100.000';

  const resultA = computeOptimalLandedSplitAward(caseA);
  // Single vendor landed = 210,000 + 100,000 = 310,000; split landed = 200,000 + 200,000 = 400,000
  assert.equal(resultA.totalLandedNet, 310000);
  assert.equal(resultA.assignments[caseA.items[0].id], resultA.assignments[caseA.items[1].id]);

  // Scenario B: Splitting saves 300,000 on raw prices and only adds 50,000 shipping -> split wins.
  const caseB = createSampleBidCase();
  caseB.vendors = caseB.vendors.slice(0, 2);
  caseB.items = caseB.items.slice(0, 2);
  caseB.items[0].qtyOrder = 1;
  caseB.items[1].qtyOrder = 1;
  caseB.items[0].quotes = { 'v-1': { unitPrice: '100000' }, 'v-2': { unitPrice: '400000' } };
  caseB.items[1].quotes = { 'v-1': { unitPrice: '400000' }, 'v-2': { unitPrice: '100000' } };
  caseB.vendors[0].terms.discount = '';
  caseB.vendors[1].terms.discount = '';
  caseB.vendors[0].terms.transportationCosts = '50rb';
  caseB.vendors[1].terms.transportationCosts = '50rb';

  const resultB = computeOptimalLandedSplitAward(caseB);
  // Split landed = (100k + 50k) + (100k + 50k) = 300,000 vs single = 500k + 50k = 550,000
  assert.equal(resultB.totalLandedNet, 300000);
  assert.equal(resultB.assignments[caseB.items[0].id], 'v-1');
  assert.equal(resultB.assignments[caseB.items[1].id], 'v-2');

  // Scenario C: Full-award-only fixed discount makes single vendor cheaper than splitting
  const caseC = createSampleBidCase();
  caseC.vendors = caseC.vendors.slice(0, 2);
  caseC.items = caseC.items.slice(0, 2);
  caseC.items[0].qtyOrder = 1;
  caseC.items[1].qtyOrder = 1;
  caseC.items[0].quotes = { 'v-1': { unitPrice: '100000' }, 'v-2': { unitPrice: '120000' } };
  caseC.items[1].quotes = { 'v-1': { unitPrice: '130000' }, 'v-2': { unitPrice: '100000' } };
  caseC.vendors[0].terms.discount = '50rb';
  caseC.vendors[0].fixedDiscountRule = { condition: 'full_award_only' };
  caseC.vendors[1].terms.discount = '';
  caseC.vendors[0].terms.transportationCosts = 'Included';
  caseC.vendors[1].terms.transportationCosts = 'Included';

  const resultC = computeOptimalLandedSplitAward(caseC);
  // All to v-1 = 230k - 50k = 180k; split (v-1 item0 + v-2 item1) = 100k + 100k = 200k (no fixed disc)
  assert.equal(resultC.totalLandedNet, 180000);
  assert.equal(resultC.assignments[caseC.items[0].id], 'v-1');
  assert.equal(resultC.assignments[caseC.items[1].id], 'v-1');
});

test('Phase 1.4: OE compares strictly against awarded items and flags unawarded items', () => {
  const sample = createSampleBidCase();
  // Award only items 0 and 1 to v-2 (which is OVER OE on those two items:
  // OE for item 0+1 = 180,000 + 92,000 = 272,000;
  // v-2 subtotal for item 0+1 = 184,000 + 96,000 = 280,000, minus 2% = 274,400 > 272,000)
  sample.items.forEach((it, idx) => {
    it.awardedVendorId = idx < 2 ? 'v-2' : '';
  });

  const evalSummary = computeEvaluation(sample);
  assert.equal(evalSummary.awardedItemIds.length, 2);
  assert.equal(evalSummary.unawardedItemIds.length, 3);
  assert.equal(evalSummary.awardedOeNetRp, 272000);
  assert.equal(evalSummary.awardedNetTotal, 274400);
  assert.equal(evalSummary.exceedsOeBudget, true);
  assert.equal(evalSummary.oeVarianceRp, -2400);

  // When 0 items are awarded, OE budget must not report false savings or overrun
  sample.items.forEach((it) => {
    it.awardedVendorId = '';
  });
  const emptyEval = computeEvaluation(sample);
  assert.equal(emptyEval.awardedItemIds.length, 0);
  assert.equal(emptyEval.unawardedItemIds.length, 5);
  assert.equal(emptyEval.awardedOeNetRp, 0);
  assert.equal(emptyEval.exceedsOeBudget, false);
  assert.equal(emptyEval.oeVarianceRp, 0);
  assert.equal(emptyEval.oeVariancePct, null);
});

test('Phase 1.5: per-vendor fixed-discount rules (always, full_award_only, min_subtotal, prorated)', () => {
  // always
  assert.equal(
    parseDiscountAmount('100rb', 400000, { condition: 'always' }, { isFullAward: false }),
    100000
  );
  // full_award_only
  assert.equal(
    parseDiscountAmount('100rb', 400000, { condition: 'full_award_only' }, { isFullAward: false }),
    0
  );
  assert.equal(
    parseDiscountAmount('100rb', 400000, { condition: 'full_award_only' }, { isFullAward: true }),
    100000
  );
  // min_subtotal
  assert.equal(
    parseDiscountAmount('100rb', 400000, { condition: 'min_subtotal', minSubtotalIdr: 500000 }),
    0
  );
  assert.equal(
    parseDiscountAmount('100rb', 600000, { condition: 'min_subtotal', minSubtotalIdr: 500000 }),
    100000
  );
  // prorated (half of quoted subtotal awarded -> half of fixed discount)
  assert.equal(
    parseDiscountAmount(
      '100rb',
      500000,
      { condition: 'prorated' },
      { isFullAward: false, fullQuotedSubtotal: 1000000 }
    ),
    50000
  );
});

test('Phase 1.6: applyParsedQuotationToCase preserves original initialUnitPrice', () => {
  const sample = createSampleBidCase();
  // Item 0 for v-3 already has initialUnitPrice = '92000', unitPrice = '82000'
  // Item 1 for v-1 has no initialUnitPrice, unitPrice = '95000'
  delete sample.items[1].quotes['v-1'].initialUnitPrice;

  const afterV3 = applyParsedQuotationToCase(sample, 'v-3', {
    vendorName: 'PT Laboratorium Solusi Indonesia',
    itemQuotes: [{ itemId: sample.items[0].id, unitPrice: '79000' }],
    terms: { discount: '50rb' },
  });
  assert.equal(afterV3.items[0].quotes['v-3'].unitPrice, '79000');
  assert.equal(afterV3.items[0].quotes['v-3'].initialUnitPrice, '90000');

  const afterV1 = applyParsedQuotationToCase(afterV3, 'v-1', {
    itemQuotes: [{ itemId: sample.items[1].id, unitPrice: '88000' }],
    terms: {},
  });
  assert.equal(afterV1.items[1].quotes['v-1'].unitPrice, '88000');
  assert.equal(afterV1.items[1].quotes['v-1'].initialUnitPrice, '95000');

  // Empty cell sets both unitPrice and initialUnitPrice
  afterV1.items[4].quotes['v-1'] = { unitPrice: '' };
  const afterNew = applyParsedQuotationToCase(afterV1, 'v-1', {
    itemQuotes: [{ itemId: sample.items[4].id, unitPrice: '460000' }],
    terms: {},
  });
  assert.equal(afterNew.items[4].quotes['v-1'].unitPrice, '460000');
  assert.equal(afterNew.items[4].quotes['v-1'].initialUnitPrice, '460000');
});

test('Phase 1.7: getVendorSelectionWarnings reports NQ, blank, invalid prices, and unclear terms', () => {
  const sample = createSampleBidCase();
  sample.items[0].quotes['v-1'] = { unitPrice: 'bad text' };
  sample.items[1].quotes['v-1'] = { unitPrice: '' };
  sample.vendors[0].terms.transportationCosts = 'Loco Bekasi';
  sample.vendors[0].terms.discount = 'Nego di tempat';

  const evalSummary = computeEvaluation(sample);
  const warnV1 = getVendorSelectionWarnings(sample, evalSummary, 'v-1');
  assert.equal(warnV1.needsWarning, true);
  assert.ok(warnV1.reasons.some((r) => r.includes('NQ')));
  assert.ok(warnV1.reasons.some((r) => r.includes('missing')));
  assert.ok(warnV1.reasons.some((r) => r.includes('unreadable')));
  assert.ok(warnV1.reasons.some((r) => r.includes('Loco Bekasi')));
  assert.ok(warnV1.reasons.some((r) => r.includes('Nego di tempat')));

  const warnV3 = getVendorSelectionWarnings(sample, evalSummary, 'v-3');
  assert.equal(warnV3.needsWarning, false);
  assert.equal(warnV3.reasons.length, 0);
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


