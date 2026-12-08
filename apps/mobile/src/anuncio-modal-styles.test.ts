import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const stylesCss = readFileSync(resolve(__dirname, 'styles.css'), 'utf8');

function extractRuleBlock(selector: string): string {
  const start = stylesCss.indexOf(`${selector} {`);
  expect(start, `Missing CSS rule for ${selector}`).toBeGreaterThanOrEqual(0);
  const openBrace = stylesCss.indexOf('{', start);
  const closeBrace = stylesCss.indexOf('}', openBrace);
  expect(closeBrace, `Unclosed CSS rule for ${selector}`).toBeGreaterThan(openBrace);
  return stylesCss.slice(openBrace + 1, closeBrace);
}

describe('AnuncioModal iOS flex-shrink CSS protection', () => {
  it('prevents modal header and scrollable body children from collapsing vertically in iOS WebKit', () => {
    const headerRule = extractRuleBlock('.anuncio-header');
    expect(headerRule).toContain('flex-shrink: 0');

    const bodyRule = extractRuleBlock('.anuncio-body');
    expect(bodyRule).toContain('min-height: 0');
    expect(bodyRule).toContain('-webkit-overflow-scrolling: touch');

    const bodyChildrenRule = extractRuleBlock('.anuncio-body > *');
    expect(bodyChildrenRule).toContain('flex-shrink: 0');

    const flyerWrapperRule = extractRuleBlock('.anuncio-flyer-wrapper');
    expect(flyerWrapperRule).toContain('flex-shrink: 0');
    expect(flyerWrapperRule).toContain('min-height: 180px');

    const flyerImgRule = extractRuleBlock('.anuncio-flyer-img');
    expect(flyerImgRule).toContain('min-height: 180px');
    expect(flyerImgRule).toContain('height: auto');
  });
});
