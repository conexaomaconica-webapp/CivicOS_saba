import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildFileFingerprintCounts,
  createBaseline,
  evaluateFileAgainstBaseline,
  loadAndVerifyBaseline,
  parseGitNameStatusZ,
  ratchetBaseline,
  verifyBaselineIntegrity,
} from '../../../scripts/lint-baseline.mjs';

const makeMsg = (line: number, ruleId = '@typescript-eslint/no-explicit-any', severity = 2) => ({
  line,
  column: 1,
  ruleId,
  severity,
  message: `Violation of ${ruleId}`,
});

describe('CI-3 — Controle Progressivo da Dívida Técnica de ESLint (Baseline)', () => {
  const baseSrc = [
    'export function legacyA(x: any) {',
    '  const y = x as any;',
    '  return y;',
    '}',
  ].join('\n');

  const baseMsgs = [makeMsg(1), makeMsg(2)];
  const baseBaseline = createBaseline({
    baseCommit: 'e4aaa9a1',
    filesFingerprints: {
      'apps/web/src/legacy.ts': buildFileFingerprintCounts(baseMsgs, baseSrc),
    },
  });

  it('1. identifica violações preexistentes sem bloquear o CI', () => {
    const ev = evaluateFileAgainstBaseline({
      filePath: 'apps/web/src/legacy.ts',
      messages: baseMsgs,
      sourceText: baseSrc,
      baseline: baseBaseline,
    });
    expect(ev.preExistingMatched).toBe(2);
    expect(ev.blockingViolations).toHaveLength(0);
    expect(ev.fixedCount).toBe(0);
  });

  it('2. rejeita qualquer nova violação adicionada em arquivo legado', () => {
    const nextSrc = `${baseSrc}\nconst z: any = 1;`;
    const nextMsgs = [...baseMsgs, makeMsg(5)];
    const ev = evaluateFileAgainstBaseline({
      filePath: 'apps/web/src/legacy.ts',
      messages: nextMsgs,
      sourceText: nextSrc,
      baseline: baseBaseline,
    });
    expect(ev.blockingViolations).toHaveLength(1);
    expect(ev.blockingViolations[0].line).toBe(5);
  });

  it('3. rejeita nova violação mesmo quando outra violação antiga é removida (sem troca 1-por-1)', () => {
    const swappedSrc = [
      'export function legacyA(x: unknown) {',
      '  const y = x as any;',
      '  const brandNew: any = 42;',
      '  return y;',
      '}',
    ].join('\n');
    // Line 1 fixed, Line 3 added -> total count still 2, MUST BLOCK!
    const swappedMsgs = [makeMsg(2), makeMsg(3)];
    const ev = evaluateFileAgainstBaseline({
      filePath: 'apps/web/src/legacy.ts',
      messages: swappedMsgs,
      sourceText: swappedSrc,
      baseline: baseBaseline,
    });
    expect(ev.fixedCount).toBe(1);
    expect(ev.blockingViolations).toHaveLength(1);
    expect(ev.blockingViolations[0].line).toBe(3);
  });

  it('4. trata deslocamento de linhas sem falsos positivos', () => {
    const shiftedSrc = ['// comentário adicionado', '// segunda linha', '', baseSrc].join('\n');
    const shiftedMsgs = [makeMsg(4), makeMsg(5)];
    const ev = evaluateFileAgainstBaseline({
      filePath: 'apps/web/src/legacy.ts',
      messages: shiftedMsgs,
      sourceText: shiftedSrc,
      baseline: baseBaseline,
    });
    expect(ev.preExistingMatched).toBe(2);
    expect(ev.blockingViolations).toHaveLength(0);
  });

  it('5. aplica tolerância zero para arquivos novos não presentes na baseline', () => {
    const newSrc = 'export const a: any = 1;';
    const ev = evaluateFileAgainstBaseline({
      filePath: 'apps/web/src/brand-new.ts',
      messages: [makeMsg(1)],
      sourceText: newSrc,
      baseline: baseBaseline,
    });
    expect(ev.isNewFile).toBe(true);
    expect(ev.blockingViolations).toHaveLength(1);
  });

  it('6. preserva vínculo da baseline quando arquivo é renomeado via git diff -M', () => {
    const raw = 'R100\0apps/web/src/legacy.ts\0apps/web/src/legacy-renamed.ts\0';
    const { files, renameMap } = parseGitNameStatusZ(raw);
    expect(files).toEqual(['apps/web/src/legacy-renamed.ts']);
    expect(renameMap.get('apps/web/src/legacy-renamed.ts')).toBe('apps/web/src/legacy.ts');

    const ev = evaluateFileAgainstBaseline({
      filePath: 'apps/web/src/legacy-renamed.ts',
      oldFilePath: renameMap.get('apps/web/src/legacy-renamed.ts') ?? null,
      messages: baseMsgs,
      sourceText: baseSrc,
      baseline: baseBaseline,
    });
    expect(ev.preExistingMatched).toBe(2);
    expect(ev.blockingViolations).toHaveLength(0);
  });

  it('7. remove arquivos excluídos durante o ratchet progressivo da baseline', () => {
    const next = ratchetBaseline(baseBaseline, [], new Set());
    expect(Object.keys(next.files)).toHaveLength(0);
    expect(() => verifyBaselineIntegrity(next)).not.toThrow();
  });

  it('8. rejeita manipulação indevida ou adulteração da baseline', () => {
    const tampered = structuredClone(baseBaseline);
    const firstFp = Object.keys(tampered.files['apps/web/src/legacy.ts'].fingerprints)[0];
    tampered.files['apps/web/src/legacy.ts'].fingerprints[firstFp] = 999;
    expect(() => verifyBaselineIntegrity(tampered)).toThrow(/integritySha256/i);
  });

  it('9. reduz a baseline progressivamente e impede reintrodução posterior', () => {
    const partiallyFixedSrc = [
      'export function legacyA(x: unknown) {',
      '  const y = x as any;',
      '  return y;',
      '}',
    ].join('\n');
    const ev = evaluateFileAgainstBaseline({
      filePath: 'apps/web/src/legacy.ts',
      messages: [makeMsg(2)],
      sourceText: partiallyFixedSrc,
      baseline: baseBaseline,
    });
    expect(ev.fixedCount).toBe(1);
    expect(ev.blockingViolations).toHaveLength(0);

    const shrunk = ratchetBaseline(baseBaseline, [ev], new Set(['apps/web/src/legacy.ts']));
    // Se reintroduzirem a violação antiga agora, deve bloquear!
    const reintroEv = evaluateFileAgainstBaseline({
      filePath: 'apps/web/src/legacy.ts',
      messages: baseMsgs,
      sourceText: baseSrc,
      baseline: shrunk,
    });
    expect(reintroEv.blockingViolations).toHaveLength(1);
  });

  it('10. produz fingerprints idênticos entre Windows (CRLF/backslash) e Linux (LF/slash)', () => {
    const crlfSrc = baseSrc.replace(/\n/g, '\r\n');
    const winCounts = buildFileFingerprintCounts(baseMsgs, crlfSrc);
    const linuxCounts = buildFileFingerprintCounts(baseMsgs, baseSrc);
    expect(winCounts).toEqual(linuxCounts);

    const evWinPath = evaluateFileAgainstBaseline({
      filePath: 'apps\\web\\src\\legacy.ts',
      messages: baseMsgs,
      sourceText: crlfSrc,
      baseline: baseBaseline,
    });
    expect(evWinPath.blockingViolations).toHaveLength(0);
  });

  it('11. preserva regras críticas de segurança/integridade mesmo se presentes na baseline', () => {
    const evalSrc = 'eval("1+1");';
    const evalMsg = [makeMsg(1, 'no-eval', 2)];
    const maliciousBaseline = createBaseline({
      baseCommit: 'e4aaa9a1',
      filesFingerprints: {
        'apps/web/src/danger.ts': buildFileFingerprintCounts(evalMsg, evalSrc),
      },
    });
    const ev = evaluateFileAgainstBaseline({
      filePath: 'apps/web/src/danger.ts',
      messages: evalMsg,
      sourceText: evalSrc,
      baseline: maliciousBaseline,
    });
    expect(ev.criticalViolations).toHaveLength(1);
    expect(ev.blockingViolations).toHaveLength(1);
  });

  it('12. falha de forma segura quando a baseline estiver ausente ou corrompida', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lint-baseline-test-'));
    try {
      expect(() => loadAndVerifyBaseline(path.join(tmpDir, 'missing.json'))).toThrow(/não encontrado/i);

      const badJsonPath = path.join(tmpDir, 'bad.json');
      fs.writeFileSync(badJsonPath, '{ invalid json', 'utf8');
      expect(() => loadAndVerifyBaseline(badJsonPath)).toThrow(/corrompida/i);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

