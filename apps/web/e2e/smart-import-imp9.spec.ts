import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const EVIDENCE_DIR = path.resolve(process.cwd(), '..', '..', 'docs', 'importacao', 'evidencias', 'imp-9');

test.use({ baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3109' });

test.describe('IMP-9 — Evidências Visuais Desktop e Mobile', () => {
  test('captura telas da Central de Importação Inteligente (desktop e mobile)', async ({ page }) => {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/visual-lab/smart-import', { waitUntil: 'networkidle' });

    await expect(page.getByText('Central de Importação Inteligente')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '01-desktop-revisao-materiais.png'), fullPage: true });

    await page.getByRole('button', { name: 'Comparar com cadastro atual' }).click();
    await expect(page.getByText('Comparativo: Cadastro atual vs Pasta selecionada')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '02-desktop-comparativo.png'), fullPage: true });

    await page.getByRole('button', { name: 'Ver resumo preparado' }).click();
    await expect(page.getByText('Resumo da importação preparada')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '03-desktop-resumo-confirmacao.png'), fullPage: true });

    await page.getByRole('button', { name: 'Fechar modal' }).click();
    await page.getByRole('button', { name: 'Abrir Seleção de Pasta' }).click();
    await expect(page.getByText('Selecionar pasta do anunciante')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '04-desktop-selecao-pasta.png'), fullPage: true });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Fechar modal' }).click();
    await page.getByRole('button', { name: 'Importação inteligente' }).click();
    await expect(page.getByText('Central de Importação Inteligente')).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '05-mobile-revisao-390x844.png'), fullPage: true });
  });
});

