import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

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
