import { describe, expect, it } from 'vitest';
import { mathQuestion, normaliseAnswer, type Operator } from './math.js';

describe('arithmetic captcha', () => {
  it('always has a whole, non-negative answer that matches the sum', () => {
    for (const op of ['+', '−', '×', '÷'] as Operator[]) {
      for (let i = 0; i < 500; i++) {
        const q = mathQuestion(op);
        const expected = { '+': q.a + q.b, '−': q.a - q.b, '×': q.a * q.b, '÷': q.a / q.b }[op];
        expect(q.answer).toBe(expected);
        expect(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 100).toBe(true);
        expect(q.text).toBe(`${q.a} ${op} ${q.b} = ?`);
      }
    }
  });

  it('reads the sum in words for the audio alternative', () => {
    expect(mathQuestion('÷').spoken).toMatch(/^\d+ divided by \d+$/);
    expect(mathQuestion('×').spoken).toMatch(/^\d+ times \d+$/);
  });

  it('normalises typed answers', () => {
    expect(normaliseAnswer(' 07 ')).toBe('7');
    expect(normaliseAnswer('21')).toBe('21');
    expect(normaliseAnswer('seven')).toBeNull();
    expect(normaliseAnswer('')).toBeNull();
  });
});
