import { randomInt } from 'node:crypto';

export type Operator = '+' | '−' | '×' | '÷';
export type MathQuestion = { a: number; b: number; op: Operator; answer: number; text: string; spoken: string };

const WORDS: Record<Operator, string> = { '+': 'plus', '−': 'minus', '×': 'times', '÷': 'divided by' };

/**
 * Arithmetic captcha "a op b = ?" (client request, DECISIONS.md D28).
 * Answers are always whole numbers from 0 to 99:
 *  +  1–20 + 1–20      −  a 5–20, b 1..a (never negative)
 *  ×  2–9 × 2–9        ÷  (2–9 × 2–9) ÷ one factor (always exact)
 */
export function mathQuestion(op: Operator = (['+', '−', '×', '÷'] as const)[randomInt(4)]): MathQuestion {
  let a: number, b: number, answer: number;
  switch (op) {
    case '+':
      a = randomInt(1, 21);
      b = randomInt(1, 21);
      answer = a + b;
      break;
    case '−':
      a = randomInt(5, 21);
      b = randomInt(1, a + 1);
      answer = a - b;
      break;
    case '×':
      a = randomInt(2, 10);
      b = randomInt(2, 10);
      answer = a * b;
      break;
    case '÷':
      b = randomInt(2, 10);
      answer = randomInt(2, 10);
      a = b * answer;
      break;
  }
  return { a, b, op, answer, text: `${a} ${op} ${b} = ?`, spoken: `${a} ${WORDS[op]} ${b}` };
}

/** Normalises what the user typed: "  07 " → "7"; anything not a whole number → null. */
export function normaliseAnswer(input: string): string | null {
  const t = input.trim().replace(/\s+/g, '');
  return /^-?\d{1,4}$/.test(t) ? String(Number(t)) : null;
}
