/** Compliance snapshot: disclaimer, GMP label and tax label must match docs/COMPLIANCE.md and the spec. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import en from '../../apps/mobile/src/i18n/en.json' with { type: 'json' };
import hi from '../../apps/mobile/src/i18n/hi.json' with { type: 'json' };

const compliance = readFileSync('docs/COMPLIANCE.md', 'utf8').replace(/\s+/g, ' ');
const spec = readFileSync('docs/SPEC.md', 'utf8').replace(/\s+/g, ' ');

describe('compliance copy', () => {
  it('English disclaimer is verbatim from docs/COMPLIANCE.md', () => {
    expect(compliance).toContain(`"${en['compliance.disclaimer']}"`);
  });
  it('GMP label is verbatim from the spec', () => {
    expect(spec).toContain(`"${en['compliance.gmpLabel']}"`);
  });
  it('tax label is verbatim from the domain truth', () => {
    expect(readFileSync('docs/DOMAIN.md', 'utf8')).toContain(`"${en['compliance.taxEstimate']}"`);
  });
  it('score labels are exactly the allowed set', () => {
    expect([en['score.label.top_scored'], en['score.label.strong_on'], en['score.label.watch'], en['score.label.low_score']])
      .toEqual(['Top-scored', 'Strong on {quality}', 'Watch', 'Low score']);
  });
  it('Hindi has every key, with the same placeholders', () => {
    expect(Object.keys(hi).sort()).toEqual(Object.keys(en).sort());
    for (const k of Object.keys(en) as (keyof typeof en)[]) {
      const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
      expect(ph(hi[k])).toEqual(ph(en[k]));
      expect(hi[k].trim().length).toBeGreaterThan(0);
    }
  });
});
