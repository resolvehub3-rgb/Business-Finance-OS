export interface AiKeyFigure {
  label: string;
  value: string;
  note?: string;
}

export interface AiReportPoint {
  label: string;
  detail: string;
}

export interface AiReportSection {
  heading: string;
  explanation: string;
  points: AiReportPoint[];
}

export interface AiNextStep {
  action: string;
  reason: string;
}

export interface AiFinancialResponse {
  title: string;
  summary: string;
  dataStatus: 'verified_data' | 'no_posted_data' | 'limited_data';
  keyFigures: AiKeyFigure[];
  sections: AiReportSection[];
  nextSteps: AiNextStep[];
}

/**
 * Removes raw Markdown symbols (#, *, backticks, leading bullet markers, and emphasis underscores)
 * while preserving real financial punctuation such as decimals, currency codes, negative signs, and percentages.
 */
export function sanitizePlainText(input: string): string {
  if (!input) return '';
  return input
    .replace(/\r\n/g, '\n')
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[a-zA-Z]*\n?|```/g, ''))
    .replace(/`([^`]*)`/g, '$1')
    .replace(/^\s*#{1,6}\s*/gm, '')
    .replace(/^\s*[*•]+\s+/gm, '')
    .replace(/^\s*-\s+/gm, '')
    .replace(/\*{1,3}([^*\n]+)\*{1,3}/g, '$1')
    .replace(/_{2,3}([^_\n]+)_{2,3}/g, '$1')
    .replace(/[#*]+/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function sanitizeLine(input: unknown): string {
  return typeof input === 'string' ? sanitizePlainText(input).replace(/\n+/g, ' ').trim() : '';
}

function sanitizeParagraph(input: unknown): string {
  return typeof input === 'string' ? sanitizePlainText(input) : '';
}

export function sanitizeStructuredResponse(
  raw: Partial<AiFinancialResponse> | null | undefined,
  fallbackStatus: AiFinancialResponse['dataStatus'] = 'limited_data'
): AiFinancialResponse {
  const validStatus: AiFinancialResponse['dataStatus'] =
    raw?.dataStatus === 'verified_data' ||
    raw?.dataStatus === 'no_posted_data' ||
    raw?.dataStatus === 'limited_data'
      ? raw.dataStatus
      : fallbackStatus;

  const keyFigures: AiKeyFigure[] = Array.isArray(raw?.keyFigures)
    ? raw.keyFigures
        .map((f) => ({
          label: sanitizeLine(f?.label),
          value: sanitizeLine(f?.value),
          note: sanitizeLine(f?.note) || undefined,
        }))
        .filter((f) => f.label && f.value)
        .slice(0, 8)
    : [];

  const sections: AiReportSection[] = Array.isArray(raw?.sections)
    ? raw.sections
        .map((s) => ({
          heading: sanitizeLine(s?.heading),
          explanation: sanitizeParagraph(s?.explanation),
          points: Array.isArray(s?.points)
            ? s.points
                .map((p) => ({
                  label: sanitizeLine(p?.label),
                  detail: sanitizeParagraph(p?.detail),
                }))
                .filter((p) => p.label || p.detail)
                .slice(0, 10)
            : [],
        }))
        .filter((s) => s.heading || s.explanation || s.points.length > 0)
        .slice(0, 6)
    : [];

  const nextSteps: AiNextStep[] = Array.isArray(raw?.nextSteps)
    ? raw.nextSteps
        .map((n) => ({
          action: sanitizeLine(n?.action),
          reason: sanitizeParagraph(n?.reason),
        }))
        .filter((n) => n.action)
        .slice(0, 6)
    : [];

  return {
    title: sanitizeLine(raw?.title) || 'Financial Intelligence Brief',
    summary: sanitizeParagraph(raw?.summary),
    dataStatus: validStatus,
    keyFigures,
    sections,
    nextSteps,
  };
}

/**
 * Safely converts plain or markdown-like text into a clean structured brief
 * with zero raw # or * symbols.
 */
export function parseFallbackProseToStructured(
  rawText: string,
  fallbackStatus: AiFinancialResponse['dataStatus'] = 'limited_data'
): AiFinancialResponse {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const sections: AiReportSection[] = [];
  let title = 'Financial Intelligence Brief';
  let summary = '';
  let current: AiReportSection | null = null;

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    const isHeading = /^#{1,6}\s+/.test(rawLine) || (/^\*\*[^*]+\*\*:?$/.test(rawLine) && rawLine.length <= 90);
    const isBullet = /^([*•-]|\d+\.)\s+/.test(rawLine);
    const cleaned = sanitizePlainText(rawLine.replace(/^\d+\.\s+/, '')).replace(/:$/, '').trim();
    if (!cleaned) continue;

    if (isHeading) {
      if (!summary && i === 0 && sections.length === 0) {
        title = cleaned;
        continue;
      }
      current = { heading: cleaned, explanation: '', points: [] };
      sections.push(current);
      continue;
    }

    const colonIdx = cleaned.indexOf(': ');
    if (isBullet || (current && colonIdx > 0 && colonIdx <= 42)) {
      if (!current) {
        current = { heading: 'Key Observations', explanation: '', points: [] };
        sections.push(current);
      }
      const fullClean = sanitizePlainText(rawLine.replace(/^\d+\.\s+/, ''));
      const splitIdx = fullClean.indexOf(': ');
      if (splitIdx > 0 && splitIdx <= 48) {
        current.points.push({
          label: fullClean.slice(0, splitIdx).trim(),
          detail: fullClean.slice(splitIdx + 2).trim(),
        });
      } else {
        current.points.push({
          label: 'Note',
          detail: fullClean,
        });
      }
      continue;
    }

    if (!summary && !current) {
      summary = sanitizePlainText(rawLine);
    } else if (current) {
      current.explanation = current.explanation
        ? `${current.explanation} ${sanitizePlainText(rawLine)}`
        : sanitizePlainText(rawLine);
    } else {
      current = { heading: 'Analysis', explanation: sanitizePlainText(rawLine), points: [] };
      sections.push(current);
    }
  }

  return sanitizeStructuredResponse(
    {
      title,
      summary: summary || (sections.length === 0 ? sanitizePlainText(rawText) : ''),
      dataStatus: fallbackStatus,
      keyFigures: [],
      sections,
      nextSteps: [],
    },
    fallbackStatus
  );
}

/**
 * Formats a structured financial brief into clean, readable plain text for copy/export
 * with zero # or * markdown symbols.
 */
export function formatStructuredAsCleanText(brief: AiFinancialResponse): string {
  const parts: string[] = [];
  if (brief.title) {
    parts.push(brief.title);
    parts.push('');
  }
  if (brief.summary) {
    parts.push(brief.summary);
    parts.push('');
  }
  if (brief.keyFigures.length > 0) {
    parts.push('Key Figures');
    for (const fig of brief.keyFigures) {
      parts.push(fig.note ? `${fig.label}: ${fig.value} (${fig.note})` : `${fig.label}: ${fig.value}`);
    }
    parts.push('');
  }
  for (const section of brief.sections) {
    if (section.heading) parts.push(section.heading);
    if (section.explanation) parts.push(section.explanation);
    for (const pt of section.points) {
      parts.push(pt.label ? `${pt.label}: ${pt.detail}` : pt.detail);
    }
    parts.push('');
  }
  if (brief.nextSteps.length > 0) {
    parts.push('Recommended Next Steps');
    brief.nextSteps.forEach((step, idx) => {
      parts.push(step.reason ? `${idx + 1}. ${step.action} — ${step.reason}` : `${idx + 1}. ${step.action}`);
    });
  }
  return sanitizePlainText(parts.join('\n'));
}
