import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const CRITICAL_RULES = new Set([
  'no-eval',
  'no-implied-eval',
  'no-new-func',
  '@typescript-eslint/no-implied-eval',
  'react/no-danger',
  'react/no-danger-with-children',
]);

export function normalizePosixPath(p) {
  return String(p || '').replace(/\\/g, '/');
}

export function normalizeSourceLine(lineText) {
  return String(lineText ?? '').replace(/\r/g, '').trim();
}

export function computeViolationFingerprint(message, sourceLines) {
  const lineIdx = Math.max(0, (Number(message.line) || 1) - 1);
  const src = normalizeSourceLine(sourceLines[lineIdx]);
  const ruleId = message.ruleId || 'syntax';
  const severity = Number(message.severity) || 2;
  const raw = `${ruleId}|${severity}|${src}`;
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex').slice(0, 16);
}

export function buildFileFingerprintCounts(messages, sourceText) {
  const lines = String(sourceText || '').replace(/\r\n/g, '\n').split('\n');
  const counts = {};
  for (const msg of messages || []) {
    const fp = computeViolationFingerprint(msg, lines);
    counts[fp] = (counts[fp] || 0) + 1;
  }
  return counts;
}

export function computeBaselineIntegrity(baseline) {
  const sortedFiles = {};
  for (const key of Object.keys(baseline.files || {}).sort()) {
    const entry = baseline.files[key];
    const sortedFps = {};
    for (const fp of Object.keys(entry?.fingerprints || {}).sort()) {
      sortedFps[fp] = entry.fingerprints[fp];
    }
    sortedFiles[key] = { fingerprints: sortedFps };
  }
  const canonical = JSON.stringify({
    schemaVersion: baseline.schemaVersion,
    baseCommit: baseline.baseCommit,
    criticalRules: [...(baseline.criticalRules || [])].sort(),
    files: sortedFiles,
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function createBaseline({ baseCommit, filesFingerprints }) {
  const files = {};
  for (const [rawPath, fpMap] of Object.entries(filesFingerprints || {})) {
    const p = normalizePosixPath(rawPath);
    const clean = {};
    for (const [fp, count] of Object.entries(fpMap || {})) {
      if (Number.isInteger(count) && count > 0) clean[fp] = count;
    }
    if (Object.keys(clean).length > 0) {
      files[p] = { fingerprints: clean };
    }
  }
  const baseline = {
    schemaVersion: 1,
    baseCommit: String(baseCommit || ''),
    generatedAt: new Date().toISOString(),
    criticalRules: Array.from(CRITICAL_RULES).sort(),
    files,
    integritySha256: '',
  };
  baseline.integritySha256 = computeBaselineIntegrity(baseline);
  return baseline;
}

export function verifyBaselineIntegrity(baseline) {
  if (!baseline || typeof baseline !== 'object') {
    throw new Error('Baseline inválida: objeto ausente.');
  }
  if (baseline.schemaVersion !== 1) {
    throw new Error(`Baseline inválida: schemaVersion não suportada (${String(baseline.schemaVersion)}).`);
  }
  if (!baseline.baseCommit || typeof baseline.baseCommit !== 'string') {
    throw new Error('Baseline inválida: baseCommit ausente.');
  }
  if (!baseline.files || typeof baseline.files !== 'object' || Array.isArray(baseline.files)) {
    throw new Error('Baseline inválida: estrutura de files corrompida.');
  }
  for (const [filePath, entry] of Object.entries(baseline.files)) {
    if (!entry || typeof entry !== 'object' || !entry.fingerprints || typeof entry.fingerprints !== 'object') {
      throw new Error(`Baseline inválida: entrada corrompida para ${filePath}.`);
    }
    for (const [fp, count] of Object.entries(entry.fingerprints)) {
      if (!Number.isInteger(count) || count < 0 || !/^[0-9a-f]{16}$/.test(fp)) {
        throw new Error(`Baseline inválida: fingerprint/contagem adulterada em ${filePath} (${fp}).`);
      }
    }
  }
  const expected = computeBaselineIntegrity(baseline);
  if (baseline.integritySha256 !== expected) {
    throw new Error('Falha de integridade na baseline de lint (integritySha256 divergente — possível manipulação manual).');
  }
  return true;
}

export function loadAndVerifyBaseline(baselinePath) {
  if (!fs.existsSync(baselinePath)) {
    throw new Error(`Arquivo de baseline de lint não encontrado em ${baselinePath}.`);
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  } catch (err) {
    throw new Error(`Baseline de lint corrompida (JSON inválido): ${err.message}`);
  }
  verifyBaselineIntegrity(parsed);
  return parsed;
}

export function evaluateFileAgainstBaseline({ filePath, messages, sourceText, baseline, oldFilePath = null }) {
  const normPath = normalizePosixPath(filePath);
  const lookupPath = oldFilePath ? normalizePosixPath(oldFilePath) : normPath;
  const baselineEntry = baseline.files?.[lookupPath] || baseline.files?.[normPath];
  const allowedCounts = baselineEntry?.fingerprints || {};

  const lines = String(sourceText || '').replace(/\r\n/g, '\n').split('\n');
  const seenCounts = {};
  const newViolations = [];
  const criticalViolations = [];
  let preExistingMatched = 0;

  for (const msg of messages || []) {
    const ruleId = msg.ruleId || 'syntax';
    const fp = computeViolationFingerprint(msg, lines);
    if (CRITICAL_RULES.has(ruleId)) {
      criticalViolations.push({ ...msg, fingerprint: fp, reason: 'critical_rule' });
      continue;
    }
    seenCounts[fp] = (seenCounts[fp] || 0) + 1;
    const allowed = allowedCounts[fp] || 0;
    if (seenCounts[fp] <= allowed) {
      preExistingMatched += 1;
    } else {
      newViolations.push({ ...msg, fingerprint: fp, reason: allowed > 0 ? 'exceeds_baseline_count' : 'new_fingerprint' });
    }
  }

  let totalAllowed = 0;
  let fixedCount = 0;
  for (const [fp, allowed] of Object.entries(allowedCounts)) {
    totalAllowed += allowed;
    const seen = seenCounts[fp] || 0;
    if (seen < allowed) {
      fixedCount += allowed - seen;
    }
  }

  return {
    filePath: normPath,
    lookupPath,
    isNewFile: !baselineEntry,
    totalMessages: (messages || []).length,
    preExistingMatched,
    fixedCount,
    totalBaselineForFile: totalAllowed,
    newViolations,
    criticalViolations,
    blockingViolations: [...criticalViolations, ...newViolations],
    currentCounts: seenCounts,
  };
}

export function ratchetBaseline(baseline, evaluations, existingFilesSet = null) {
  verifyBaselineIntegrity(baseline);
  const nextFiles = {};
  for (const [filePath, entry] of Object.entries(baseline.files)) {
    if (existingFilesSet && !existingFilesSet.has(filePath)) {
      continue; // arquivo excluído
    }
    nextFiles[filePath] = { fingerprints: { ...entry.fingerprints } };
  }

  for (const ev of evaluations || []) {
    if (ev.blockingViolations.length > 0) {
      throw new Error(`Ratchet recusado para ${ev.filePath}: existem ${ev.blockingViolations.length} violações bloqueantes.`);
    }
    if (ev.lookupPath !== ev.filePath && nextFiles[ev.lookupPath]) {
      delete nextFiles[ev.lookupPath]; // renomeado
    }
    const baseCounts = baseline.files[ev.lookupPath]?.fingerprints || {};
    const shrunk = {};
    for (const [fp, baseCount] of Object.entries(baseCounts)) {
      const curr = ev.currentCounts[fp] || 0;
      const minCount = Math.min(baseCount, curr);
      if (minCount > 0) shrunk[fp] = minCount;
    }
    if (Object.keys(shrunk).length > 0) {
      nextFiles[ev.filePath] = { fingerprints: shrunk };
    } else {
      delete nextFiles[ev.filePath];
    }
  }

  return createBaseline({
    baseCommit: baseline.baseCommit,
    filesFingerprints: Object.fromEntries(Object.entries(nextFiles).map(([k, v]) => [k, v.fingerprints])),
  });
}

export function parseGitNameStatusZ(stdout, rootDir) {
  const tokens = String(stdout || '').split('\0').filter(Boolean);
  const files = [];
  const renameMap = new Map();
  let i = 0;
  while (i < tokens.length) {
    const status = tokens[i++];
    if (status.startsWith('R') || status.startsWith('C')) {
      const oldPath = normalizePosixPath(tokens[i++]);
      const newPath = normalizePosixPath(tokens[i++]);
      if (newPath) {
        files.push(newPath);
        if (status.startsWith('R') && oldPath) {
          renameMap.set(newPath, oldPath);
        }
      }
    } else {
      const p = normalizePosixPath(tokens[i++]);
      if (p && !status.startsWith('D')) {
        if (!rootDir || fs.existsSync(path.join(rootDir, p))) {
          files.push(p);
        }
      }
    }
  }
  return { files: Array.from(new Set(files)), renameMap };
}

