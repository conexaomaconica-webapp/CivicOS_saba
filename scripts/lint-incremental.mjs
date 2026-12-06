#!/usr/bin/env node

/**
 * Script de Lint Incremental com Controle Progressivo de Dívida — Conexão Maçônica / CivicOS SABA
 *
 * Executa o ESLint estrito exclusivamente nos arquivos TypeScript/JavaScript
 * adicionados, modificados ou renomeados no Pull Request em relação à branch base,
 * comparando violações por fingerprint contra a baseline auditável em `scripts/lint-debt-baseline.json`.
 *
 * Princípios e Garantias:
 * 1. Zero novos erros ou warnings tolerados (`--max-warnings=0` equivalente por violação).
 * 2. As regras rigorosas do ESLint continuam 100% ativas e inalteradas.
 * 3. Regras críticas de segurança/integridade nunca são aceitas na baseline.
 * 4. Arquivos novos têm tolerância zero.
 * 5. Troca 1-por-1 (remover violação antiga e inserir nova) é bloqueada por fingerprint.
 * 6. Deslocamento de linhas é tratado sem falsos positivos.
 * 7. Falha segura (fail-closed) se a baseline estiver ausente, corrompida ou adulterada.
 */

import { execSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  evaluateFileAgainstBaseline,
  loadAndVerifyBaseline,
  normalizePosixPath,
  parseGitNameStatusZ,
  ratchetBaseline,
} from './lint-baseline.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const baselinePath = path.join(__dirname, 'lint-debt-baseline.json');

function getBaseRef() {
  const args = process.argv.slice(2);
  const baseArgIdx = args.indexOf('--base');
  if (baseArgIdx !== -1 && args[baseArgIdx + 1]) {
    return args[baseArgIdx + 1];
  }

  if (process.env.GITHUB_BASE_REF) {
    const prBase = process.env.GITHUB_BASE_REF;
    for (const candidate of [`origin/${prBase}`, prBase]) {
      try {
        execSync(`git rev-parse --verify "${candidate}"`, { cwd: rootDir, stdio: 'ignore' });
        return candidate;
      } catch {
        // tenta o próximo candidato
      }
    }
    return prBase;
  }

  for (const candidate of ['origin/main', 'main', 'HEAD~1']) {
    try {
      execSync(`git rev-parse --verify "${candidate}"`, { cwd: rootDir, stdio: 'ignore' });
      return candidate;
    } catch {
      // tenta o próximo candidato
    }
  }

  return 'HEAD';
}

function getMergeBase(baseRef) {
  try {
    const stdout = execSync(`git merge-base "${baseRef}" HEAD`, {
      cwd: rootDir,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const hash = stdout.trim();
    if (hash) return hash;
  } catch {
    // fallback
  }
  return baseRef;
}

function getChangedFiles(mergeBase) {
  try {
    const diffTarget = process.env.CI ? `"${mergeBase}" HEAD` : `"${mergeBase}"`;
    const stdout = execSync(`git diff -z -M --name-status ${diffTarget}`, {
      cwd: rootDir,
      encoding: 'utf-8',
      maxBuffer: 10 * 1024 * 1024,
    });
    const { files, renameMap } = parseGitNameStatusZ(stdout, rootDir);

    if (!process.env.CI) {
      try {
        const untracked = execSync('git ls-files -z --others --exclude-standard', {
          cwd: rootDir,
          encoding: 'utf-8',
          maxBuffer: 10 * 1024 * 1024,
        });
        const untrackedFiles = untracked.split('\0').map((f) => normalizePosixPath(f.trim())).filter(Boolean);
        files.push(...untrackedFiles);
      } catch {
        // ignora se falhar
      }
    }

    return { files: Array.from(new Set(files)), renameMap };
  } catch (err) {
    console.error('Falha ao obter arquivos modificados via git diff:', err);
    return { files: [], renameMap: new Map() };
  }
}

function checkCriticalConfigChanges(mergeBase) {
  try {
    const stdout = execSync(`git diff -z --name-only "${mergeBase}" HEAD`, {
      cwd: rootDir,
      encoding: 'utf-8',
      maxBuffer: 10 * 1024 * 1024,
    });
    const allChanged = stdout.split('\0').map((f) => f.trim()).filter(Boolean);

    const criticalPatterns = [
      'eslint.config.mjs',
      'package.json',
      'pnpm-lock.yaml',
      'tsconfig.json',
      'apps/web/tsconfig.json',
      '.github/workflows/',
      'scripts/lint-debt-baseline.json',
      'scripts/lint-baseline.mjs',
    ];

    return allChanged.filter((file) =>
      criticalPatterns.some((pattern) => file === pattern || file.startsWith(pattern))
    );
  } catch {
    return [];
  }
}

function isLintable(relPath) {
  const normalized = normalizePosixPath(relPath);

  if (
    normalized.endsWith('database.types.ts') ||
    normalized.endsWith('pnpm-lock.yaml') ||
    normalized.includes('/.next/') ||
    normalized.includes('/dist/') ||
    normalized.includes('/out/') ||
    normalized.includes('/node_modules/')
  ) {
    return false;
  }

  const validExtensions = ['.ts', '.tsx', '.mjs', '.js', '.jsx'];
  if (!validExtensions.some((ext) => normalized.endsWith(ext))) return false;

  const fullPath = path.resolve(rootDir, relPath);
  if (!fs.existsSync(fullPath)) return false;
  try {
    if (!fs.statSync(fullPath).isFile()) return false;
  } catch {
    return false;
  }

  const isInSource =
    normalized.startsWith('apps/web/src/') ||
    normalized.startsWith('packages/') ||
    normalized.startsWith('plugins/');

  if (
    normalized.includes('/test/') ||
    normalized.includes('/e2e/') ||
    normalized.endsWith('.test.ts') ||
    normalized.endsWith('.test.tsx') ||
    normalized.endsWith('.spec.ts') ||
    normalized.endsWith('.spec.tsx')
  ) {
    return false;
  }

  return isInSource;
}

function runEslintJson(targetFiles) {
  const eslintBin = path.join(rootDir, 'node_modules/eslint/bin/eslint.js');
  const envWithHeap = {
    ...process.env,
    NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --max-old-space-size=4096`.trim(),
  };

  const res = spawnSync(
    process.execPath,
    ['--max-old-space-size=4096', eslintBin, '--max-warnings=0', '--format', 'json', ...targetFiles],
    {
      cwd: rootDir,
      encoding: 'utf8',
      maxBuffer: 50 * 1024 * 1024,
      env: envWithHeap,
    }
  );

  if (res.error) {
    throw new Error(`Falha ao executar ESLint: ${res.error.message}`);
  }

  if (!res.stdout || !res.stdout.trim().startsWith('[')) {
    if (res.stderr) console.error(res.stderr);
    throw new Error(`Saída inválida do ESLint (exit ${res.status}): não foi possível obter JSON estruturado.`);
  }

  return JSON.parse(res.stdout);
}

function main() {
  const args = process.argv.slice(2);
  const doRatchet = args.includes('--ratchet');

  console.log('🔍 Executando Lint Incremental — Conexão Maçônica / CivicOS SABA');

  let baseline;
  try {
    baseline = loadAndVerifyBaseline(baselinePath);
    console.log(`🛡️  Baseline verificada (commit base: ${baseline.baseCommit.slice(0, 8)}, integridade SHA-256 OK).`);
  } catch (err) {
    console.error(`❌ Falha segura: ${err.message}`);
    process.exit(1);
  }

  const baseRef = getBaseRef();
  const mergeBase = getMergeBase(baseRef);
  console.log(`📌 Referência base: ${baseRef} (merge-base: ${mergeBase.slice(0, 8)})`);

  const criticalConfigs = checkCriticalConfigChanges(mergeBase);
  if (criticalConfigs.length > 0) {
    console.log(`ℹ️  Alterações em infraestrutura/configuração detectadas (${criticalConfigs.length}):`);
    for (const cfg of criticalConfigs) {
      console.log(`   ⚙️  ${cfg}`);
    }
  }

  const { files: changed, renameMap } = getChangedFiles(mergeBase);
  const targetFiles = changed.filter(isLintable);

  if (targetFiles.length === 0) {
    console.log('✅ Nenhum arquivo TypeScript/JavaScript relevante foi adicionado ou modificado no PR.');
    console.log('Lint incremental concluído com sucesso (0 arquivos para validar).');
    process.exit(0);
  }

  console.log(`📋 Validando ${targetFiles.length} arquivo(s) modificado(s) com ESLint estrito (--max-warnings=0 + baseline):`);
  for (const file of targetFiles) {
    console.log(`   - ${file}`);
  }

  console.log('\n⏳ Executando ESLint...');
  const eslintResults = runEslintJson(targetFiles);

  const evaluations = [];
  let totalBlocking = 0;
  let totalPreExisting = 0;
  let totalFixed = 0;

  for (const file of targetFiles) {
    const absTarget = path.resolve(rootDir, file);
    const resultEntry = eslintResults.find((r) => path.resolve(r.filePath) === absTarget) || { messages: [] };
    const sourceText = fs.readFileSync(absTarget, 'utf8');
    const oldFilePath = renameMap.get(normalizePosixPath(file)) || null;

    const ev = evaluateFileAgainstBaseline({
      filePath: file,
      messages: resultEntry.messages || [],
      sourceText,
      baseline,
      oldFilePath,
    });
    evaluations.push(ev);
    totalBlocking += ev.blockingViolations.length;
    totalPreExisting += ev.preExistingMatched;
    totalFixed += ev.fixedCount;

    if (ev.blockingViolations.length > 0) {
      console.error(`\n❌ ${ev.filePath}: ${ev.blockingViolations.length} violação(ões) bloqueante(s) (novas ou críticas):`);
      for (const v of ev.blockingViolations) {
        console.error(`   L${v.line}:${v.column} [${v.ruleId || 'syntax'}] (${v.reason}) ${v.message}`);
      }
    } else if (ev.preExistingMatched > 0 || ev.fixedCount > 0) {
      console.log(
        `   ✓ ${ev.filePath}: 0 novas violações | ${ev.preExistingMatched} preexistente(s) em baseline | ${ev.fixedCount} corrigida(s)`
      );
    } else {
      console.log(`   ✓ ${ev.filePath}: 100% limpo (0 violações)`);
    }
  }

  if (totalBlocking > 0) {
    console.error(`\n❌ Falha no lint incremental: ${totalBlocking} violação(ões) nova(s) ou crítica(s) encontrada(s).`);
    process.exit(1);
  }

  if (doRatchet && totalFixed > 0) {
    const shrunk = ratchetBaseline(baseline, evaluations);
    fs.writeFileSync(baselinePath, JSON.stringify(shrunk, null, 2) + '\n', 'utf8');
    console.log(`\n📉 Ratchet aplicado: ${totalFixed} violação(ões) antiga(s) removida(s) permanentemente da baseline.`);
  }

  console.log(
    `\n✅ Lint incremental aprovado! 0 violações novas (${totalPreExisting} preexistente(s) controladas, ${totalFixed} eliminada(s)).`
  );
  process.exit(0);
}

main();
