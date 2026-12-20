import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatStructuredAsCleanText,
  parseFallbackProseToStructured,
  sanitizePlainText,
  sanitizeStructuredResponse,
} from './aiFormat.ts';

test('sanitizePlainText strips # and * markdown syntax while keeping financial values intact', () => {
  const raw = '### **Revenue Summary**\n* **Total Revenue:** `GHS 45,200.50`\n- Net change: -4.2% (vs last period)';
  const cleaned = sanitizePlainText(raw);
  assert.equal(cleaned.includes('#'), false);
  assert.equal(cleaned.includes('*'), false);
  assert.equal(cleaned.includes('`'), false);
  assert.match(cleaned, /Revenue Summary/);
  assert.match(cleaned, /Total Revenue: GHS 45,200\.50/);
  assert.match(cleaned, /-4\.2%/);
});

test('parseFallbackProseToStructured extracts bold headings and labeled points without # or *', () => {
  const raw = [
    '# Cash Flow Review',
    'Your posted ledger currently contains GHS 12,000.00 in available cash.',
    '## Key Drivers',
    '* **Operating Expenses:** Rent and utilities account for GHS 3,400.00.',
    '* **Receivables:** Two invoices totaling GHS 1,500.00 are overdue.',
  ].join('\n');

  const parsed = parseFallbackProseToStructured(raw, 'verified_data');
  assert.equal(parsed.title, 'Cash Flow Review');
  assert.equal(parsed.sections.length, 1);
  assert.equal(parsed.sections[0].heading, 'Key Drivers');
  assert.equal(parsed.sections[0].points.length, 2);
  assert.equal(parsed.sections[0].points[0].label, 'Operating Expenses');
  assert.equal(parsed.sections[0].points[0].detail.includes('*'), false);
  assert.equal(parsed.title.includes('#'), false);
});

test('sanitizeStructuredResponse strips stray markdown inside every JSON field', () => {
  const dirty = sanitizeStructuredResponse({
    title: '## **Profitability Brief**',
    summary: 'Gross profit is *GHS 8,500.00* after direct costs.',
    dataStatus: 'verified_data',
    keyFigures: [{ label: '**Net Profit**', value: 'GHS 4,200.00', note: '*After operating costs*' }],
    sections: [
      {
        heading: '### What This Means',
        explanation: 'Your business kept **49%** of gross profit.',
        points: [{ label: '*Actionable Margin*', detail: 'Monitor #overhead closely.' }],
      },
    ],
    nextSteps: [{ action: '**Review bills**', reason: 'Keep #cash flow steady.' }],
  });

  const text = formatStructuredAsCleanText(dirty);
  assert.equal(text.includes('#'), false);
  assert.equal(text.includes('*'), false);
  assert.equal(dirty.title, 'Profitability Brief');
  assert.equal(dirty.keyFigures[0].label, 'Net Profit');
  assert.equal(dirty.sections[0].heading, 'What This Means');
  assert.equal(dirty.nextSteps[0].action, 'Review bills');
});
