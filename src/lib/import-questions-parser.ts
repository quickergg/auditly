export type ParsedQuestion = {
  prompt: string;
  choices: Record<string, string>;
  correctChoice: string | null;
};

export type ParseImportWarning = {
  source: string;
  reason: string;
  severity: "info" | "warning" | "critical";
};

export type ParseResult = {
  questions: ParsedQuestion[];
  warnings: ParseImportWarning[];
};

// ── CSV ──────────────────────────────────────────────────────────────────────

function parseCsvRow(line: string): string[] {
  const values: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
      else { inQuotes = !inQuotes; }
    } else if (ch === "," && !inQuotes) {
      values.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  values.push(current.trim());
  return values;
}

export function parseCsv(text: string): ParseResult {
  const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const questions: ParsedQuestion[] = [];
  const warnings: ParseImportWarning[] = [];

  const lines = text.split(/\r?\n/);
  lines.forEach((line, idx) => {
    if (!line.trim()) return;
    const cols = parseCsvRow(line);
    const prompt = cols[0] ?? "";
    const choiceCols = cols.slice(1).filter((c) => c.length > 0);
    const source = `Row ${idx + 1}`;

    if (!prompt) {
      warnings.push({ source, reason: "Empty prompt — row skipped.", severity: "critical" });
      return;
    }
    if (choiceCols.length < 2) {
      warnings.push({ source, reason: `Only ${choiceCols.length} choice(s) detected (minimum 2) — row skipped.`, severity: "critical" });
      return;
    }
    const choices: Record<string, string> = {};
    choiceCols.forEach((val, i) => {
      const letter = LETTERS[i];
      if (letter) choices[letter] = val;
    });
    questions.push({ prompt, choices, correctChoice: null });
  });

  return { questions, warnings };
}

// ── Text (PDF) ───────────────────────────────────────────────────────────────

const QUESTION_RE = /^(\d+)[.)]\s*(.*)/;
// Matches: A. | A) | (A) | a. | a) | (a)
const CHOICE_RE = /^(?:\(([A-Za-z])\)|([A-Za-z])[.)]\s*)(.*)/;

// Section headers, exam headers, and end markers that appear between questions
// and should not be appended to question or choice text.
const NOISE_LINE_RE = /^(?:PART\s+[IVXLCD]+\s*[–—-]|[–—-]{2,}|name\s*:|instructions?\s*:|program\s*,\s*year)/i;

function expandInlineChoices(line: string): string[] {
  // Split "A. foo B. bar C. baz" into ["A. foo", "B. bar", "C. baz"]
  // Uses \s+ (not 2+) to handle PDFs that collapse column spacing to a single space.
  const parts = line.split(/\s+(?=[A-Z][.)]\s)/);
  return parts.map((p) => p.trim()).filter((p) => p.length > 0);
}

type Candidate = {
  prompt: string;
  choices: Record<string, string>;
  sourceNum: number | null;
};

export function parseText(text: string): ParseResult {
  const questions: ParsedQuestion[] = [];
  const warnings: ParseImportWarning[] = [];
  const candidates: Candidate[] = [];

  // State machine slots
  let promptParts: string[] = [];
  let choices: Record<string, string> = {};
  let currentChoiceKey: string | null = null;
  let currentChoiceParts: string[] = [];
  let sourceNum: number | null = null;
  let hasStarted = false;
  const seenSourceNums = new Set<number>();

  function flushChoice() {
    if (currentChoiceKey !== null) {
      choices[currentChoiceKey] = currentChoiceParts.join(" ").trim();
      currentChoiceKey = null;
      currentChoiceParts = [];
    }
  }

  function flushQuestion() {
    flushChoice();
    const prompt = promptParts.join(" ").trim();
    if (prompt || Object.keys(choices).length > 0) {
      if (sourceNum !== null) {
        if (seenSourceNums.has(sourceNum)) {
          warnings.push({
            source: `Question ${sourceNum}`,
            reason: `Number ${sourceNum} appears more than once in the source — both kept, numbered sequentially.`,
            severity: "warning",
          });
        }
        seenSourceNums.add(sourceNum);
      }
      candidates.push({ prompt, choices, sourceNum });
    }
    promptParts = [];
    choices = {};
    currentChoiceKey = null;
    currentChoiceParts = [];
    sourceNum = null;
  }

  const rawLines = text.split(/\r?\n/);
  const lines: string[] = [];

  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed) { lines.push(""); continue; }
    // Expand inline choices if the line starts with a choice pattern
    if (CHOICE_RE.test(trimmed)) {
      lines.push(...expandInlineChoices(trimmed));
    } else {
      lines.push(trimmed);
    }
  }

  for (const line of lines) {
    const trimmed = line.trim();

    const qMatch = QUESTION_RE.exec(trimmed);
    if (qMatch) {
      if (hasStarted) flushQuestion();
      else promptParts = []; // discard pre-question preamble
      sourceNum = parseInt(qMatch[1], 10);
      hasStarted = true;
      const rest = qMatch[2].trim();
      if (rest) promptParts.push(rest);
      continue;
    }

    const cMatch = CHOICE_RE.exec(trimmed);
    if (cMatch) {
      flushChoice();
      const key = (cMatch[1] ?? cMatch[2]).toUpperCase();
      const rest = cMatch[3].trim();
      currentChoiceKey = key;
      currentChoiceParts = rest ? [rest] : [];
      continue;
    }

    // Blank line — skip without flushing
    if (!trimmed) continue;

    // Section headers / exam noise — skip without appending to any buffer
    if (NOISE_LINE_RE.test(trimmed)) continue;

    // Continuation — append to whichever buffer is open
    if (currentChoiceKey !== null) {
      currentChoiceParts.push(trimmed);
    } else {
      promptParts.push(trimmed);
    }
  }

  if (hasStarted) flushQuestion();

  // Post-parsing validation
  candidates.forEach((c, i) => {
    const source = c.sourceNum != null ? `Question ${c.sourceNum}` : `Question ${i + 1}`;
    if (!c.prompt) {
      warnings.push({ source, reason: "Empty prompt — question skipped.", severity: "critical" });
      return;
    }
    if (Object.keys(c.choices).length < 2) {
      warnings.push({
        source,
        reason: `Only ${Object.keys(c.choices).length} choice(s) detected (minimum 2) — question skipped.`,
        severity: "critical",
      });
      return;
    }
    questions.push({ prompt: c.prompt, choices: c.choices, correctChoice: null });
  });

  return { questions, warnings };
}
