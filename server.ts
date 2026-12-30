import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  bulkImportForUid,
  deleteBidCaseForUid,
  deleteVendorDirectoryForUid,
  getOrCreateUser,
  getUserSettingsForUid,
  listBidCasesForUid,
  listVendorDirectoryForUid,
  upsertBidCaseForUid,
  upsertUserSettingsForUid,
  upsertVendorDirectoryForUid,
} from './src/db/queries.ts';
import type { AppSettings, BidCase, VendorDirectoryEntry } from './src/types/bid.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_MODELS = new Set(['gemini-4-hydrogen', 'gemini-3.5-flash-lite']);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'Server Gemini API key is not configured. Configure GEMINI_API_KEY in Settings > Secrets, or switch to a Local Ollama endpoint in App Settings.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function resolveModel(requested?: string): string {
  if (requested && ALLOWED_MODELS.has(requested)) {
    return requested;
  }
  return 'gemini-4-hydrogen';
}

function getErrorMessage(err: unknown): { status: number; message: string } {
  if (err instanceof Error) {
    const msg = err.message || 'AI request failed';
    if (msg.includes('not configured')) {
      return { status: 503, message: msg };
    }
    if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
      return {
        status: 403,
        message: 'Gemini API key was rejected. Please verify GEMINI_API_KEY in Settings > Secrets.',
      };
    }
    if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
      return {
        status: 429,
        message: 'Gemini API rate limit reached. Please retry shortly or switch to Local Ollama in Settings.',
      };
    }
    return { status: 500, message: msg };
  }
  return { status: 500, message: 'Unexpected AI provider error.' };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/ai/status', (_req, res) => {
    const configured = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    res.json({ geminiConfigured: configured });
  });

  app.post('/api/ai/parse-quotation', async (req, res) => {
    try {
      const { text, fileBase64, fileMimeType, fileName, items, model } = req.body as {
        text?: string;
        fileBase64?: string;
        fileMimeType?: string;
        fileName?: string;
        items: Array<{ id: string; description: string; qty: number; unit: string }>;
        model?: string;
      };

      if (!text?.trim() && !fileBase64) {
        return res.status(400).json({ error: 'Please paste quotation text or attach a quotation file.' });
      }

      const ai = getGeminiClient();
      const itemListText = (items || [])
        .map((it, idx) => `${idx + 1}. [id=${it.id}] ${it.description} (Qty: ${it.qty} ${it.unit})`)
        .join('\n');

      const prompt = `You are a Senior Supply Chain Management (SCM) procurement analyst.
Extract vendor quotation data and map each line item to the exact PR item IDs below.

PR Line Items:
${itemListText}

Rules:
- For every PR item ID, return the quoted unit price in IDR as a plain number string (e.g. "125000") OR "NQ" if the vendor did not quote / marked No Quote / unavailable / omitted the item.
- Strip currency symbols (Rp, IDR), thousand separators, and decimals unless needed.
- If the vendor gives a total price instead of unit price, divide by Qty Order to get the unit price.
- Extract commercial terms cleanly: vendorName (if found), note, deliveryDate, termOfPayment, discount, warranty, validityOffers, transportationCosts. Use "" for fields not mentioned.
${text?.trim() ? `\nQuotation Text:\n${text.trim()}` : ''}`;

      const inputBlocks: Array<Record<string, unknown>> = [];
      if (fileBase64 && fileMimeType) {
        if (fileMimeType.startsWith('image/')) {
          inputBlocks.push({
            type: 'image',
            mime_type: fileMimeType,
            data: fileBase64,
          });
        } else if (fileMimeType === 'application/pdf') {
          inputBlocks.push({
            type: 'document',
            mime_type: 'application/pdf',
            data: fileBase64,
          });
        } else {
          const decoded = Buffer.from(fileBase64, 'base64').toString('utf-8');
          inputBlocks.push({
            type: 'text',
            text: `Attached file (${fileName || 'quotation'}):\n${decoded}`,
          });
        }
      }
      inputBlocks.push({ type: 'text', text: prompt });

      const interaction = await ai.interactions.create({
        model: resolveModel(model),
        input: inputBlocks as Parameters<typeof ai.interactions.create>[0]['input'],
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              vendorName: { type: 'string' },
              itemQuotes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    itemId: { type: 'string' },
                    unitPrice: { type: 'string' },
                  },
                  required: ['itemId', 'unitPrice'],
                },
              },
              terms: {
                type: 'object',
                properties: {
                  note: { type: 'string' },
                  deliveryDate: { type: 'string' },
                  termOfPayment: { type: 'string' },
                  discount: { type: 'string' },
                  warranty: { type: 'string' },
                  validityOffers: { type: 'string' },
                  transportationCosts: { type: 'string' },
                },
                required: [
                  'note',
                  'deliveryDate',
                  'termOfPayment',
                  'discount',
                  'warranty',
                  'validityOffers',
                  'transportationCosts',
                ],
              },
              summary: { type: 'string' },
            },
            required: ['itemQuotes', 'terms'],
          },
        },
      });

      const raw = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(raw);
      return res.json(parsed);
    } catch (err) {
      const { status, message } = getErrorMessage(err);
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/draft-negotiation', async (req, res) => {
    try {
      const { prompt, model } = req.body as { prompt: string; model?: string };
      if (!prompt?.trim()) {
        return res.status(400).json({ error: 'Missing negotiation context.' });
      }
      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: resolveModel(model),
        input: prompt,
        system_instruction:
          'You are an experienced corporate Supply Chain Management (SCM) buyer drafting firm, polite, professional commercial negotiation emails. NEVER disclose competing vendor names. Always return strict JSON with subject and body.',
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              subject: { type: 'string' },
              body: { type: 'string' },
            },
            required: ['subject', 'body'],
          },
        },
      });
      const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
      return res.json(parsed);
    } catch (err) {
      const { status, message } = getErrorMessage(err);
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/generate-justification', async (req, res) => {
    try {
      const { prompt, model } = req.body as { prompt: string; model?: string };
      if (!prompt?.trim()) {
        return res.status(400).json({ error: 'Missing bid evaluation context.' });
      }
      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: resolveModel(model),
        input: prompt,
        system_instruction:
          'You are a corporate SCM procurement specialist writing concise, audit-ready Reason & Justification bullet points for an official Purchase Order Bid Analysis form. Return strict JSON with an array of 3 to 5 crisp justification strings without leading numbering.',
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              points: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: ['points'],
          },
        },
      });
      const parsed = JSON.parse(interaction.output_text?.trim() || '{"points":[]}');
      return res.json(parsed);
    } catch (err) {
      const { status, message } = getErrorMessage(err);
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/draft-award', async (req, res) => {
    try {
      const { prompt, model } = req.body as { prompt: string; model?: string };
      if (!prompt?.trim()) {
        return res.status(400).json({ error: 'Missing email context.' });
      }
      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: resolveModel(model),
        input: prompt,
        system_instruction:
          'You are a corporate SCM buyer drafting formal Purchase Order Award Notifications or polite Regret Emails to vendors. Return strict JSON with subject and body.',
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              subject: { type: 'string' },
              body: { type: 'string' },
            },
            required: ['subject', 'body'],
          },
        },
      });
      const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
      return res.json(parsed);
    } catch (err) {
      const { status, message } = getErrorMessage(err);
      return res.status(status).json({ error: message });
    }
  });

  // Protected Cloud SQL API routes (Firebase ID token verified on every request)
  app.get('/api/db/bootstrap', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const displayName = typeof req.user!.name === 'string' ? req.user!.name : '';
      await getOrCreateUser(uid, email, displayName);
      const [cases, vendors, settings] = await Promise.all([
        listBidCasesForUid(uid),
        listVendorDirectoryForUid(uid),
        getUserSettingsForUid(uid),
      ]);
      return res.json({ cases, vendors, settings });
    } catch (error: unknown) {
      console.error('Failed to load user workspace data:', error);
      const message =
        error instanceof Error ? error.message : 'Database request failed. Please try again later.';
      return res.status(500).json({ error: message });
    }
  });

  app.post('/api/db/import', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const displayName = typeof req.user!.name === 'string' ? req.user!.name : '';
      const body = req.body as {
        cases?: BidCase[];
        vendors?: VendorDirectoryEntry[];
        settings?: AppSettings;
      };

      const cases = Array.isArray(body.cases)
        ? body.cases.filter((c) => c && typeof c.id === 'string' && c.id.trim().length > 0).slice(0, 100)
        : [];
      const vendors = Array.isArray(body.vendors)
        ? body.vendors
            .filter(
              (v) =>
                v &&
                typeof v.id === 'string' &&
                v.id.trim().length > 0 &&
                typeof v.vendorName === 'string' &&
                v.vendorName.trim().length > 0,
            )
            .slice(0, 500)
        : [];

      await bulkImportForUid(uid, email, displayName, cases, vendors, body.settings);
      const [syncedCases, syncedVendors, syncedSettings] = await Promise.all([
        listBidCasesForUid(uid),
        listVendorDirectoryForUid(uid),
        getUserSettingsForUid(uid),
      ]);
      return res.json({ cases: syncedCases, vendors: syncedVendors, settings: syncedSettings });
    } catch (error: unknown) {
      console.error('Failed to import local records:', error);
      const message =
        error instanceof Error ? error.message : 'Database request failed. Please try again later.';
      return res.status(500).json({ error: message });
    }
  });

  app.put('/api/db/cases/:caseKey', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const displayName = typeof req.user!.name === 'string' ? req.user!.name : '';
      const caseKey = String(req.params.caseKey || '').trim();
      const { bidCase } = req.body as { bidCase?: BidCase };

      if (!caseKey || caseKey.length > 128) {
        return res.status(400).json({ error: 'Invalid case identifier.' });
      }
      if (!bidCase || typeof bidCase !== 'object' || !Array.isArray(bidCase.items) || !Array.isArray(bidCase.vendors)) {
        return res.status(400).json({ error: 'Invalid bid case payload.' });
      }

      const saved = await upsertBidCaseForUid(uid, email, displayName, {
        ...bidCase,
        id: caseKey,
      });
      return res.json({ bidCase: saved });
    } catch (error: unknown) {
      console.error('Failed to save bid case:', error);
      const message =
        error instanceof Error ? error.message : 'Database request failed. Please try again later.';
      return res.status(500).json({ error: message });
    }
  });

  app.delete('/api/db/cases/:caseKey', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const caseKey = String(req.params.caseKey || '').trim();
      if (!caseKey || caseKey.length > 128) {
        return res.status(400).json({ error: 'Invalid case identifier.' });
      }
      await deleteBidCaseForUid(uid, caseKey);
      return res.json({ deleted: true });
    } catch (error: unknown) {
      console.error('Failed to delete bid case:', error);
      const message =
        error instanceof Error ? error.message : 'Database request failed. Please try again later.';
      return res.status(500).json({ error: message });
    }
  });

  app.put('/api/db/vendors/:vendorKey', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const displayName = typeof req.user!.name === 'string' ? req.user!.name : '';
      const vendorKey = String(req.params.vendorKey || '').trim();
      const { entry } = req.body as { entry?: VendorDirectoryEntry };

      if (!vendorKey || vendorKey.length > 128) {
        return res.status(400).json({ error: 'Invalid vendor identifier.' });
      }
      if (!entry || typeof entry.vendorName !== 'string' || !entry.vendorName.trim()) {
        return res.status(400).json({ error: 'Vendor name is required.' });
      }

      const saved = await upsertVendorDirectoryForUid(uid, email, displayName, {
        id: vendorKey,
        vendorName: entry.vendorName,
        pic: typeof entry.pic === 'string' ? entry.pic : '',
        vendorMail: typeof entry.vendorMail === 'string' ? entry.vendorMail : '',
        updatedAt: entry.updatedAt || new Date().toISOString(),
      });
      return res.json({ entry: saved });
    } catch (error: unknown) {
      console.error('Failed to save vendor entry:', error);
      const message =
        error instanceof Error ? error.message : 'Database request failed. Please try again later.';
      return res.status(500).json({ error: message });
    }
  });

  app.delete('/api/db/vendors/:vendorKey', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const vendorKey = String(req.params.vendorKey || '').trim();
      if (!vendorKey || vendorKey.length > 128) {
        return res.status(400).json({ error: 'Invalid vendor identifier.' });
      }
      await deleteVendorDirectoryForUid(uid, vendorKey);
      return res.json({ deleted: true });
    } catch (error: unknown) {
      console.error('Failed to delete vendor entry:', error);
      const message =
        error instanceof Error ? error.message : 'Database request failed. Please try again later.';
      return res.status(500).json({ error: message });
    }
  });

  app.put('/api/db/settings', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const displayName = typeof req.user!.name === 'string' ? req.user!.name : '';
      const { settings } = req.body as { settings?: AppSettings };

      if (!settings || typeof settings !== 'object') {
        return res.status(400).json({ error: 'Invalid settings payload.' });
      }

      const saved = await upsertUserSettingsForUid(uid, email, displayName, settings);
      return res.json({ settings: saved });
    } catch (error: unknown) {
      console.error('Failed to save settings:', error);
      const message =
        error instanceof Error ? error.message : 'Database request failed. Please try again later.';
      return res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PO Bid Analysis & Negotiation Suite listening on http://localhost:${PORT}`);
  });
}

startServer();
