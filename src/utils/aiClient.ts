import type { AppSettings, BidCase, EvaluationSummary, Vendor, VendorCommercialTerms } from '../types/bid';
import { formatIdr, parseQuoteUnitPrice } from './calculations';

export interface ParsedQuotationResponse {
  vendorName?: string;
  itemQuotes: Array<{ itemId: string; unitPrice: string }>;
  terms: VendorCommercialTerms;
  summary?: string;
}

export interface EmailDraftResponse {
  subject: string;
  body: string;
}

function extractJsonObject<T>(rawText: string): T {
  const cleaned = rawText.trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start >= 0 && end > start) {
    return JSON.parse(candidate.slice(start, end + 1)) as T;
  }
  return JSON.parse(candidate) as T;
}

async function callOllamaJson<T>(
  settings: AppSettings,
  systemPrompt: string,
  userPrompt: string
): Promise<T> {
  const baseUrl = settings.ollamaEndpoint.replace(/\/+$/, '');
  const response = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: settings.ollamaModel || 'llama3.1',
      stream: false,
      format: 'json',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `Ollama endpoint returned HTTP ${response.status}. Ensure Ollama is running with CORS enabled (${baseUrl}). ${errText}`
    );
  }

  const data = (await response.json()) as { message?: { content?: string }; response?: string };
  const content = data.message?.content || data.response || '';
  if (!content.trim()) {
    throw new Error('Ollama returned an empty response.');
  }
  return extractJsonObject<T>(content);
}

export async function testOllamaConnection(endpoint: string): Promise<{ ok: boolean; models: string[]; message: string }> {
  try {
    const baseUrl = endpoint.replace(/\/+$/, '');
    const res = await fetch(`${baseUrl}/api/tags`);
    if (!res.ok) {
      return { ok: false, models: [], message: `HTTP ${res.status} from ${baseUrl}/api/tags` };
    }
    const data = (await res.json()) as { models?: Array<{ name: string }> };
    const models = (data.models || []).map((m) => m.name);
    return {
      ok: true,
      models,
      message: models.length > 0 ? `Connected (${models.length} local model(s) found)` : 'Connected to Ollama',
    };
  } catch (err) {
    return {
      ok: false,
      models: [],
      message:
        err instanceof Error
          ? `Cannot reach Ollama: ${err.message}. Check URL and OLLAMA_ORIGINS="*".`
          : 'Cannot reach local Ollama endpoint.',
    };
  }
}

export async function checkGeminiStatus(): Promise<boolean> {
  try {
    const res = await fetch('/api/ai/status');
    if (!res.ok) return false;
    const data = (await res.json()) as { geminiConfigured?: boolean };
    return Boolean(data.geminiConfigured);
  } catch {
    return false;
  }
}

export async function parseQuotationWithAi(
  settings: AppSettings,
  payload: {
    text: string;
    fileBase64?: string;
    fileMimeType?: string;
    fileName?: string;
    items: Array<{ id: string; description: string; qty: number; unit: string }>;
  }
): Promise<ParsedQuotationResponse> {
  if (settings.aiProvider === 'ollama') {
    const itemListText = payload.items
      .map((it, idx) => `${idx + 1}. [id=${it.id}] ${it.description} (Qty: ${it.qty} ${it.unit})`)
      .join('\n');
    const prompt = `Extract vendor quotation data and map each line item to the exact PR item IDs below.
PR Line Items:
${itemListText}

Quotation Text:
${payload.text || '(No text provided; note local Ollama text mode works best with pasted email/CSV/text quotations.)'}

Return ONLY valid JSON with this exact shape:
{
  "vendorName": "string",
  "itemQuotes": [{ "itemId": "string", "unitPrice": "numeric string or NQ" }],
  "terms": {
    "note": "",
    "deliveryDate": "",
    "termOfPayment": "",
    "discount": "",
    "warranty": "",
    "validityOffers": "",
    "transportationCosts": ""
  },
  "summary": "short 1-sentence extraction note"
}`;
    return callOllamaJson<ParsedQuotationResponse>(
      settings,
      'You are an SCM procurement quotation parser. Always respond with valid JSON only.',
      prompt
    );
  }

  const res = await fetch('/api/ai/parse-quotation', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      model: settings.geminiModel,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Failed to parse quotation (HTTP ${res.status})`);
  }
  return data as ParsedQuotationResponse;
}

export async function draftNegotiationEmailWithAi(
  settings: AppSettings,
  bidCase: BidCase,
  evaluation: EvaluationSummary,
  targetVendor: Vendor,
  options: {
    language: 'id' | 'en';
    roundLabel: string;
    targetDiscountNote?: string;
  }
): Promise<EmailDraftResponse> {
  const vt = evaluation.vendorTotals[targetVendor.id];
  const itemLines = bidCase.items
    .map((item, idx) => {
      const parsed = parseQuoteUnitPrice(item.quotes[targetVendor.id]?.unitPrice);
      const vendorPriceStr =
        parsed.kind === 'nq'
          ? 'NQ'
          : parsed.kind === 'number'
            ? `IDR ${formatIdr(parsed.value)}`
            : 'Not quoted';
      const oeStr = item.oeUnitPrice > 0 ? `IDR ${formatIdr(item.oeUnitPrice)}` : 'N/A';
      const lowest = evaluation.lowestUnitPriceByItem[item.id];
      const lowestBenchmarkStr =
        lowest != null && parsed.kind === 'number' && parsed.value > lowest
          ? `Market benchmark lower by ${(((parsed.value - lowest) / parsed.value) * 100).toFixed(1)}%`
          : 'Competitive';
      return `${idx + 1}. ${item.description} (Qty ${item.qtyOrder} ${item.unit}) | Vendor Quote: ${vendorPriceStr} | OE Budget Unit: ${oeStr} | Benchmark Note: ${lowestBenchmarkStr}`;
    })
    .join('\n');

  const prompt = `Draft a commercial negotiation email in ${options.language === 'id' ? 'Bahasa Indonesia (formal corporate Indonesian)' : 'English (formal corporate English)'}.

STRICT CONFIDENTIALITY RULE: NEVER mention any competing vendor name, count of vendors, or exact rival company identity. Refer only to "our internal budget / OE" or "competitive market benchmark".

Context:
- PR Number: ${bidCase.prNumber || '-'}
- Subject: ${bidCase.subject || '-'}
- Vendor Name: ${targetVendor.name}
- Contact Person: ${targetVendor.contactPerson || 'Sales Team'}
- Negotiation Stage: ${options.roundLabel}
- Vendor Current NET: IDR ${formatIdr(vt?.net ?? 0)}
- Vendor Current TOTAL (incl. PPN ${bidCase.taxRatePercent}%): IDR ${formatIdr(vt?.total ?? 0)}
- Owner Estimated (OE) Budget NET: IDR ${formatIdr(evaluation.oeGrandTotalRp)}
- Delivery Lead Time Quoted: ${targetVendor.terms.deliveryDate || '-'}
- Payment Term Quoted: ${targetVendor.terms.termOfPayment || '-'}
- Additional Buyer Goal: ${options.targetDiscountNote || 'Request best and final offer (BAFO) aligned with internal budget and faster lead time if possible.'}

Line Item Comparison:
${itemLines}

Return ONLY JSON: { "subject": "...", "body": "..." }`;

  if (settings.aiProvider === 'ollama') {
    return callOllamaJson<EmailDraftResponse>(
      settings,
      'You are an experienced SCM buyer writing professional negotiation emails. Never disclose competing vendor names. Return JSON with subject and body.',
      prompt
    );
  }

  const res = await fetch('/api/ai/draft-negotiation', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, model: settings.geminiModel }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Failed to draft negotiation email (HTTP ${res.status})`);
  }
  return data as EmailDraftResponse;
}

export async function generateJustificationWithAi(
  settings: AppSettings,
  bidCase: BidCase,
  evaluation: EvaluationSummary,
  language: 'id' | 'en'
): Promise<string[]> {
  const vendorSummary = bidCase.vendors
    .map((v) => {
      const vt = evaluation.vendorTotals[v.id];
      return `- ${v.name}: NET IDR ${formatIdr(vt?.net ?? 0)}, TOTAL incl. PPN IDR ${formatIdr(vt?.total ?? 0)}, Complete: ${vt?.isComplete ? 'Yes' : `No (${vt?.nqCount ?? 0} NQ)`}, Delivery: ${v.terms.deliveryDate || '-'}, Payment: ${v.terms.termOfPayment || '-'}`;
    })
    .join('\n');

  const awardText =
    evaluation.awardEntries.length > 0
      ? evaluation.awardEntries
          .map((e) => `${e.vendorName} (TOTAL incl. PPN IDR ${formatIdr(e.total)})`)
          .join(', ')
      : 'None selected yet';

  const prompt = `Generate 3 to 5 concise, audit-ready Reason & Justification points in ${language === 'id' ? 'Bahasa Indonesia' : 'English'} for an official Purchase Order Bid Analysis form.

Procurement Details:
- PR Number: ${bidCase.prNumber || '-'}
- Subject: ${bidCase.subject || '-'}
- Total Vendors Invited: ${bidCase.vendors.length}
- Owner Estimated (OE) NET: IDR ${formatIdr(evaluation.oeGrandTotalRp)}
- Award Mode: ${bidCase.awardMode === 'split' ? 'Split Award across multiple vendors' : 'Single Overall Winner'}
- Selected Winner(s): ${awardText}
- Awarded NET vs OE: ${evaluation.exceedsOeBudget ? `Exceeds OE by IDR ${formatIdr(Math.abs(evaluation.oeVarianceRp))}` : `Within OE (savings IDR ${formatIdr(evaluation.oeVarianceRp)})`}

Vendor Comparison:
${vendorSummary}

Return ONLY JSON: { "points": ["point 1 without leading number", "point 2", "point 3"] }`;

  if (settings.aiProvider === 'ollama') {
    const out = await callOllamaJson<{ points?: string[] }>(
      settings,
      'You write audit-ready SCM Reason & Justification points. Return strict JSON with points array.',
      prompt
    );
    return Array.isArray(out.points) ? out.points : [];
  }

  const res = await fetch('/api/ai/generate-justification', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, model: settings.geminiModel }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Failed to generate justification (HTTP ${res.status})`);
  }
  return Array.isArray(data.points) ? data.points : [];
}

export async function polishAwardEmailWithAi(
  settings: AppSettings,
  draftType: 'award' | 'regret',
  baseDraft: EmailDraftResponse,
  language: 'id' | 'en'
): Promise<EmailDraftResponse> {
  const prompt = `Polish and refine this ${draftType === 'award' ? 'Purchase Order Award Notification' : 'Non-Winning Bidder Regret'} email in ${language === 'id' ? 'formal Bahasa Indonesia' : 'formal business English'}. Preserve ALL exact PR numbers, item names, quantities, prices, NET, PPN, Grand Total, Delivery Date, and Term of Payment accurately.

Original Subject: ${baseDraft.subject}
Original Body:
${baseDraft.body}

Return ONLY JSON: { "subject": "...", "body": "..." }`;

  if (settings.aiProvider === 'ollama') {
    return callOllamaJson<EmailDraftResponse>(
      settings,
      'You refine corporate SCM emails without altering any numeric figures or commercial terms. Return JSON with subject and body.',
      prompt
    );
  }

  const res = await fetch('/api/ai/draft-award', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, model: settings.geminiModel }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Failed to polish email (HTTP ${res.status})`);
  }
  return data as EmailDraftResponse;
}
