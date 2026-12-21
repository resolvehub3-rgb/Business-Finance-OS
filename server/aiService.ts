import { GoogleGenAI } from '@google/genai';
import {
  formatStructuredAsCleanText,
  parseFallbackProseToStructured,
  sanitizeStructuredResponse,
  type AiFinancialResponse,
} from '../src/lib/aiFormat.ts';

let aiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return aiClient;
}

export function isAiConfigured(): boolean {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  return Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
}

export interface ScopedFinancialContext {
  businessName: string;
  baseCurrency: string;
  branchScopeLabel: string;
  periodLabel: string;
  revenue: number;
  cogs: number;
  grossProfit: number;
  operatingExpenses: number;
  netProfit: number;
  cashAndBankBalance: number;
  accountsReceivable: number;
  accountsPayable: number;
  overdueInvoiceCount: number;
  overdueInvoiceTotal: number;
  upcomingBillCount: number;
  upcomingBillTotal: number;
  postedJournalCount: number;
  expenseBreakdown: Array<{ category: string; amount: number }>;
  branchBreakdown: Array<{ branchName: string; revenue: number; expenses: number }>;
  incompleteDataNotes: string[];
}

export interface AiChatHistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

const FINANCIAL_BRIEF_SCHEMA = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: 'Short executive title answering the question. Plain text only, no # or * symbols.',
    },
    summary: {
      type: 'string',
      description:
        'Clear, plain-language executive summary (2 to 4 sentences) citing the business, branch scope, reporting period, and actual currency figures. Explain clearly what the numbers mean for the owner.',
    },
    dataStatus: {
      type: 'string',
      enum: ['verified_data', 'no_posted_data', 'limited_data'],
      description:
        'Use no_posted_data when postedJournalCount is 0, limited_data when key figures are missing or sparse, and verified_data when posted ledger entries support the answer.',
    },
    keyFigures: {
      type: 'array',
      description: 'Up to 6 relevant verified metrics from the ledger with currency codes. Leave concise and accurate.',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string', description: 'Metric name, e.g. Total Revenue' },
          value: { type: 'string', description: 'Exact formatted value with currency code, e.g. GHS 12,400.00' },
          note: { type: 'string', description: 'Short plain-English explanation of what this figure means.' },
        },
        required: ['label', 'value', 'note'],
      },
    },
    sections: {
      type: 'array',
      description: '2 to 4 clearly titled, easy-to-understand analytical sections explaining the numbers, comparisons, and implications.',
      items: {
        type: 'object',
        properties: {
          heading: { type: 'string', description: 'Clear topic heading in plain text (will be displayed bold and underlined).' },
          explanation: {
            type: 'string',
            description: 'Well-explained plain-English paragraph translating accounting metrics into clear business insight.',
          },
          points: {
            type: 'array',
            description: 'Specific observations or breakdowns supporting the section.',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string', description: 'Short point title (will be displayed bold).' },
                detail: { type: 'string', description: 'Clear explanation with exact verified figures and currency code.' },
              },
              required: ['label', 'detail'],
            },
          },
        },
        required: ['heading', 'explanation', 'points'],
      },
    },
    nextSteps: {
      type: 'array',
      description: '2 to 4 practical, concrete actions the business owner or accountant can take next inside Business Finance OS.',
      items: {
        type: 'object',
        properties: {
          action: { type: 'string', description: 'Short action title in plain text (will be displayed bold).' },
          reason: { type: 'string', description: 'Clear explanation of why this action matters.' },
        },
        required: ['action', 'reason'],
      },
    },
  },
  required: ['title', 'summary', 'dataStatus', 'keyFigures', 'sections', 'nextSteps'],
};

export async function runFinancialIntelligenceQuery(params: {
  question: string;
  context: ScopedFinancialContext;
  history?: AiChatHistoryItem[];
}): Promise<{
  answer: string;
  structured: AiFinancialResponse;
  model: string;
  inputTokens: number;
  outputTokens: number;
}> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('AI service is not configured. Add GEMINI_API_KEY in Settings > Secrets.');
  }

  const fallbackStatus: AiFinancialResponse['dataStatus'] =
    params.context.postedJournalCount === 0
      ? 'no_posted_data'
      : params.context.incompleteDataNotes.length > 0
      ? 'limited_data'
      : 'verified_data';

  const systemInstruction = [
    'You are the Chief Financial Advisor inside Business Finance OS by SamTeck Digital.',
    'Write like a sharp, trustworthy human CFO briefing a business owner or accountant: warm, direct, clear, well-explained, and practical.',
    'STRICT ACCURACY RULES:',
    '1. Base every number ONLY on the verified PostgreSQL ledger snapshot provided. NEVER invent numbers, customers, invoices, branches, percentages, or trends.',
    '2. If postedJournalCount is 0, set dataStatus to "no_posted_data". Explain plainly that no posted entries exist yet for this scope, clearly explain what the requested metrics measure, and give concrete step-by-step guidance on what to record first (for example: opening balances, invoices, supplier bills, or journal entries).',
    '3. Whenever mentioning a financial term (such as Gross Profit, Operating Expenses, Net Profit, Accounts Receivable, Accounts Payable, or Cash Balance), explain briefly in plain everyday English what it means for cash and business health.',
    '4. Always include the business baseCurrency code on every monetary amount (for example, GHS 15,200.00).',
    '5. Distinguish clearly between actual posted figures and practical observations or advice.',
    '6. Never claim that you posted journals, approved payments, changed balances, or edited records.',
    '7. Explicitly cite the business name, branch scope, and reporting period in the summary.',
    'STRICT FORMATTING RULES:',
    '8. Output valid JSON matching the requested schema.',
    '9. NEVER include hash signs (#), asterisks (*), backticks, or markdown syntax anywhere inside any text field. Do not write bullets or heading prefixes inside strings.',
    '10. Keep every heading, point label, and action title crisp and concise because the interface automatically displays them bold and underlined.',
  ].join('\n');

  const historyLines =
    params.history && params.history.length > 0
      ? [
          '',
          'RECENT CONVERSATION CONTEXT (for follow-up continuity only):',
          ...params.history.slice(-6).map((h) => `${h.role === 'user' ? 'User' : 'Advisor'}: ${h.content.slice(0, 400)}`),
        ]
      : [];

  const prompt = [
    'VERIFIED AUTHORITATIVE FINANCIAL CONTEXT (read-only from PostgreSQL ledger via RLS):',
    JSON.stringify(params.context, null, 2),
    ...historyLines,
    '',
    'USER QUESTION:',
    params.question,
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: systemInstruction,
    input: prompt,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: FINANCIAL_BRIEF_SCHEMA,
    },
    store: false,
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('The AI service returned an empty response.');
  }

  let structured: AiFinancialResponse;
  try {
    const parsed = JSON.parse(rawText) as Partial<AiFinancialResponse>;
    structured = sanitizeStructuredResponse(parsed, fallbackStatus);
  } catch {
    structured = parseFallbackProseToStructured(rawText, fallbackStatus);
  }

  const usageObj = (interaction as unknown as {
    usage?: { input_tokens?: number; output_tokens?: number; total_input_tokens?: number; total_output_tokens?: number };
  }).usage;

  const inputTokens = Number(usageObj?.input_tokens ?? usageObj?.total_input_tokens ?? 0);
  const outputTokens = Number(usageObj?.output_tokens ?? usageObj?.total_output_tokens ?? 0);

  const answer = formatStructuredAsCleanText(structured);
  return { answer, structured, model: 'gemini-helium', inputTokens, outputTokens };
}
