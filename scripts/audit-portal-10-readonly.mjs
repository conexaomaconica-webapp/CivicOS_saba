#!/usr/bin/env node
/**
 * PORTAL-10I — Auditoria Somente Leitura de Titularidade, Vínculos e Pagamentos
 * Não executa nenhuma escrita no banco de dados. Gera apenas diagnóstico quantitativo
 * e proposta de regularização sem expor dados pessoais sensíveis.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(path.resolve(process.cwd(), 'apps/web/package.json'));
const { createClient } = require('@supabase/supabase-js');

function loadEnvIfNeeded() {
  const candidates = [
    path.resolve(process.cwd(), 'apps/web/.env.local'),
    path.resolve(process.cwd(), '.env.local'),
    'F:/projetos/saas-platform/apps/web/.env.local',
    'F:/projetos/saas-platform/.env.local',
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
      }
    }
  }
}

loadEnvIfNeeded();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  console.log('AUDIT_STATUS: SKIPPED_NO_CREDENTIALS (NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY ausentes no ambiente)');
  process.exit(0);
}

const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const ADMIN_ROLES = new Set(['admin', 'superadmin', 'platform_admin', 'master', 'socio_admin']);

async function main() {
  const [
    { data: businesses, error: bErr },
    { data: profiles },
    { data: links },
    { data: payments },
    { data: invoices },
    { data: members },
  ] = await Promise.all([
    supabase.from('businesses').select('id, tenant_id, owner_id, plan_tier, commercial_status, publication_status, is_active'),
    supabase.from('profiles').select('id, tenant_id, role'),
    supabase.from('business_masonic_links').select('business_id, status'),
    supabase.from('payments').select('business_id, status, payment_method'),
    supabase.from('invoices').select('business_id, status'),
    supabase.from('business_members').select('business_id, user_id, status'),
  ]);

  if (bErr) {
    console.error('AUDIT_ERROR:', bErr.message);
    process.exit(1);
  }

  const profileMap = new Map((profiles || []).map((p) => [p.id, p]));
  const linkMap = new Map();
  for (const l of links || []) linkMap.set(l.business_id, l.status);

  const paidBizIds = new Set();
  for (const p of payments || []) {
    if (['paid', 'confirmed', 'received', 'approved'].includes(String(p.status || '').toLowerCase())) {
      paidBizIds.add(p.business_id);
    }
  }
  for (const i of invoices || []) {
    if (String(i.status || '').toLowerCase() === 'paid') {
      paidBizIds.add(i.business_id);
    }
  }

  const memberCountByBiz = new Map();
  for (const m of members || []) {
    if (m.status !== 'revoked') {
      memberCountByBiz.set(m.business_id, (memberCountByBiz.get(m.business_id) || 0) + 1);
    }
  }

  const summary = {
    total_businesses: (businesses || []).length,
    without_owner_id: 0,
    owner_is_platform_admin: 0,
    paid_with_inconsistent_commercial_status: 0,
    masonic_approved_non_verified_string: 0,
    without_recognized_plan: 0,
    multiple_active_members: 0,
    owner_tenant_mismatch: 0,
    proposed_regularizations: [],
  };

  for (const b of businesses || []) {
    const ownerProf = b.owner_id ? profileMap.get(b.owner_id) : null;
    if (!b.owner_id) {
      summary.without_owner_id++;
      summary.proposed_regularizations.push({ business_id: b.id, issue: 'unlinked_owner', action: 'Verificar business_responsibles e enviar convite no Prontuário 360' });
    } else if (ownerProf && ADMIN_ROLES.has(String(ownerProf.role || '').toLowerCase())) {
      summary.owner_is_platform_admin++;
      summary.proposed_regularizations.push({ business_id: b.id, issue: 'owner_is_admin', action: 'Desvincular titularidade administrativa após confirmar responsável real' });
    }
    if (ownerProf && ownerProf.tenant_id && b.tenant_id && ownerProf.tenant_id !== b.tenant_id) {
      summary.owner_tenant_mismatch++;
    }
    if (paidBizIds.has(b.id) && !['pagamento_confirmado', 'publicado'].includes(String(b.commercial_status || '').toLowerCase())) {
      summary.paid_with_inconsistent_commercial_status++;
    }
    const lStatus = String(linkMap.get(b.id) || '').toLowerCase();
    if (lStatus === 'approved' || lStatus === 'active') {
      summary.masonic_approved_non_verified_string++;
    }
    if (!b.plan_tier) {
      summary.without_recognized_plan++;
    }
    if ((memberCountByBiz.get(b.id) || 0) > 1) {
      summary.multiple_active_members++;
    }
  }

  console.log('AUDIT_SUMMARY:', JSON.stringify({ ...summary, proposed_regularizations_count: summary.proposed_regularizations.length, proposed_regularizations: summary.proposed_regularizations.slice(0, 20) }, null, 2));
}

main();
