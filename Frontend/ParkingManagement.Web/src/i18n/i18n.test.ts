import { describe, expect, it } from 'vitest';
import { translate } from '.';
import { VI_ADMIN } from './vi/admin';

const sources = import.meta.glob<string>(['../areas/admin/**/*.{ts,tsx}', '!../areas/admin/**/*.test.*'], { query: '?raw', import: 'default', eager: true });

const literals = Object.values(sources).flatMap((code) =>
  [...code.matchAll(/\btr\(\s*'((?:\\.|[^'\\\n])*)'/g)].map((m) => m[1].replace(/\\(.)/g, (_, c: string) => (c === 'n' ? '\n' : c)))
);
const placeholders = (text: string) => (text.match(/\{\d+\}/g) ?? []).sort();

describe('i18n', () => {
  it('thay tham số; thiếu bản dịch thì giữ tiếng Anh', () => {
    expect(translate({ 'Lot {0} of {1}': 'Bãi {0}/{1}' }, 'Lot {0} of {1}', [2, 5])).toBe('Bãi 2/5');
    expect(translate({}, 'Save {0}', ['A'])).toBe('Save A');
    expect(translate(null, 'Type {name}', [])).toBe('Type {name}');
  });

  it('mọi chuỗi giao diện admin đều có bản tiếng Việt', () => {
    expect(literals.length).toBeGreaterThan(1000);
    expect([...new Set(literals)].filter((key) => !(key in VI_ADMIN))).toEqual([]);
  });

  it('bản dịch giữ đúng các tham số {n}', () => {
    expect(Object.entries(VI_ADMIN).filter(([en, vi]) => placeholders(en).join() !== placeholders(vi).join())).toEqual([]);
  });
});
