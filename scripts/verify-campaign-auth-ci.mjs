import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const [envFile, container] = process.argv.slice(2);
assert.match(container ?? '', /^supabase_db_[a-z0-9_-]+$/i);
const env = Object.fromEntries(
  readFileSync(envFile, 'utf8').split(/\r?\n/)
    .flatMap(line => {
      const matched = /^([A-Z_]+)="?([^"]*)"?$/.exec(line);
      return matched ? [[matched[1], matched[2]]] : [];
    }),
);
const api = new URL(env.API_URL);
assert.equal(api.protocol, 'http:');
assert.ok(['localhost', '127.0.0.1'].includes(api.hostname));
assert.ok(env.ANON_KEY && env.SERVICE_ROLE_KEY);

async function request(path, { key = env.ANON_KEY, token = key, body } = {}) {
  return fetch(new URL(path, api), {
    method: body ? 'POST' : 'GET',
    headers: { apikey: key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
    redirect: 'error',
  });
}

function sql(input) {
  const result = spawnSync('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], {
    input, encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
}

const ids = {
  TENANT_A: '11111111-1111-1111-1111-111111111111',
  TENANT_B: '22222222-2222-2222-2222-222222222222',
  BIZ_PENDING_ID: '33333333-3333-3333-3333-333333333331',
};
const users = [];
const profileRoles = ['admin', 'socio_admin', 'member'];
for (const [role, tenant] of [['admin', ids.TENANT_A], ['admin', ids.TENANT_B], ['member', ids.TENANT_A]]) {
  const email = `gate-${users.length}@example.test`;
  const password = randomBytes(24).toString('hex');
  const created = await request('/auth/v1/admin/users', {
    key: env.SERVICE_ROLE_KEY,
    body: { email, password, email_confirm: true, app_metadata: { fixture_tenant: tenant } },
  });
  assert.ok(created.ok, 'Auth admin create HTTP ' + created.status);
  const signed = await request('/auth/v1/token?grant_type=password', { body: { email, password } });
  assert.ok(signed.ok, 'Auth password grant HTTP ' + signed.status);
  const session = await signed.json();
  assert.match(session.user.id, /^[0-9a-f-]{36}$/);
  users.push(session);
}
ids.ADMIN_ID = users[0].user.id;

const fixtureSource = readFileSync('apps/web/src/lib/commercial/__tests__/campaign-pedra-closure.test.ts', 'utf8');
const fixture = fixtureSource.match(/await db\.exec\(`([\s\S]+?)`\);/)?.[1];
assert.ok(fixture);
sql(fixture
  .replace(/^\s*CREATE ROLE (anon|authenticated|service_role);$/gm, '')
  .replace(/^\s*CREATE TABLE auth\.users.*$/gm, '')
  .replace(/^\s*INSERT INTO auth\.users.*$/gm, '')
  .replace(/CREATE OR REPLACE FUNCTION public\.has_platform_admin_access\(\)[\s\S]+?\$\$;/, '')
  .replace(/\$\{([A-Z_]+)\}/g, (_, key) => {
    assert.ok(ids[key], key);
    return ids[key];
  }));
function canonicalRoutine(file, name) {
  const content = readFileSync('supabase/migrations/' + file + '.sql', 'utf8');
  const definition = content.match(new RegExp('CREATE OR REPLACE FUNCTION public\\.' + name + '\\([\\s\\S]+?\\$\\$;'))?.[0];
  assert.ok(definition, name);
  return definition;
}
sql(`
  CREATE TABLE public.profiles (
    id uuid PRIMARY KEY REFERENCES auth.users, tenant_id uuid NOT NULL REFERENCES public.tenants,
    role text NOT NULL, status text NOT NULL DEFAULT 'active',
    name text NOT NULL DEFAULT 'Equipe fictícia', email text NOT NULL
  );
  ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
  GRANT SELECT ON public.profiles TO authenticated;
  CREATE POLICY fixture_own_profile ON public.profiles FOR SELECT TO authenticated USING (id=auth.uid());
  ALTER TABLE public.tenants ADD COLUMN public_access_status text NOT NULL DEFAULT 'enabled';
  CREATE TABLE public.tenant_domains (
    domain text PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES public.tenants,
    is_verified boolean NOT NULL DEFAULT true, ssl_status text NOT NULL DEFAULT 'active',
    is_primary boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
  );
  INSERT INTO public.tenant_domains(domain,tenant_id)
  VALUES ('127.0.0.1','${ids.TENANT_A}'),('localhost','${ids.TENANT_B}');
  INSERT INTO public.profiles(id,tenant_id,role,email)
  VALUES ${users.map((user, i) => `('${user.user.id}','${i === 1 ? ids.TENANT_B : ids.TENANT_A}','${profileRoles[i]}','gate-${i}@example.test')`).join(',')};
`);
sql(canonicalRoutine('073_fix_plan_resolution_and_reseed_entitlements', 'has_platform_admin_access'));
sql(canonicalRoutine('041_public_read_contracts', '_normalize_public_host'));
sql(canonicalRoutine('157_consolidate_canonical_tenant_and_enforce_content_scope', '_resolve_verified_tenant_domain'));
sql(`
  REVOKE ALL ON FUNCTION public.has_platform_admin_access() FROM PUBLIC, anon;
  GRANT EXECUTE ON FUNCTION public.has_platform_admin_access() TO authenticated, service_role;
  REVOKE ALL ON FUNCTION public._resolve_verified_tenant_domain(text) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION public._resolve_verified_tenant_domain(text) TO anon, authenticated, service_role;
`);

if (process.env.CAMPAIGN_CI_WEB === 'true') {
  sql(`
    ALTER TABLE public.profiles ALTER COLUMN tenant_id DROP NOT NULL,
      ADD COLUMN updated_at timestamptz, ADD COLUMN city text, ADD COLUMN state text,
      ADD COLUMN terms_accepted_at timestamptz, ADD COLUMN privacy_accepted_at timestamptz;
    CREATE TABLE public.tenant_members (
      tenant_id uuid REFERENCES public.tenants, user_id uuid REFERENCES auth.users, role text NOT NULL,
      PRIMARY KEY (tenant_id,user_id)
    );
    ALTER TABLE public.businesses ALTER COLUMN id SET DEFAULT gen_random_uuid(),
      ADD COLUMN name text, ADD COLUMN legal_name text, ADD COLUMN category text,
      ADD COLUMN phone text, ADD COLUMN is_active boolean;
    CREATE UNIQUE INDEX fixture_business_cnpj ON public.businesses (tenant_id,cnpj);
    CREATE TABLE public.categories (
      id uuid PRIMARY KEY, name text NOT NULL, is_active boolean NOT NULL, display_order int NOT NULL
    );
    INSERT INTO public.categories VALUES ('77777777-7777-7777-7777-777777777777','Categoria fictícia',true,1);
    CREATE TABLE public.plan_payment_rules (plan_code text PRIMARY KEY, title text, amount_cents int);
    INSERT INTO public.plan_payment_rules VALUES ('acacia','Plano Acácia',150000);
    CREATE TABLE public.business_categories (
      tenant_id uuid, business_id uuid REFERENCES public.businesses,
      category_id uuid REFERENCES public.categories, is_primary boolean,
      PRIMARY KEY (business_id,category_id)
    );
    ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
    CREATE POLICY fixture_admin_business_read ON public.businesses FOR SELECT TO authenticated
      USING (public.has_platform_admin_access());
    GRANT SELECT ON public.tenants, public.categories, public.plan_payment_rules, public.businesses TO authenticated;
    GRANT SELECT,INSERT,UPDATE,DELETE ON public.businesses,public.business_categories,public.profiles,
      public.tenant_members,public.admin_audit_logs,public.business_recognitions,public.business_commercial_terms TO service_role;
  `);
  sql(readFileSync('supabase/migrations/204_secure_user_tenant_membership_provisioning.sql', 'utf8'));
  sql(`CREATE TRIGGER fixture_auth_profile AFTER INSERT ON auth.users
       FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();`);
}

const apply = (name) => sql(readFileSync('supabase/migrations/' + name + '.sql', 'utf8'));
apply('257_commercial_campaigns_pedra_closure');
sql(`
DO $$ BEGIN
  IF to_regprocedure('public.pedra_campaign_cutover_ready()') IS NOT NULL OR NOT has_function_privilege(
    'service_role', 'public.consume_commercial_campaign_slot(uuid,text,uuid,text,text,uuid)', 'EXECUTE'
  ) THEN RAISE EXCEPTION 'Estado legado inesperado'; END IF;
END $$;
`);
apply('260_pedra_campaign_transactional_signup');
sql(`
DO $$ BEGIN
  IF public.pedra_campaign_cutover_ready() THEN RAISE EXCEPTION 'Expansão adiantou a contração'; END IF;
END $$;
`);
apply('261_pedra_campaign_contract_legacy_access');
sql(`
DO $$ BEGIN
  IF NOT public.pedra_campaign_cutover_ready() OR has_function_privilege(
    'service_role', 'public.consume_commercial_campaign_slot(uuid,text,uuid,text,text,uuid)', 'EXECUTE'
  ) THEN RAISE EXCEPTION 'Revogação legada incompleta'; END IF;
  IF NOT (SELECT bool_and(relrowsecurity) FROM pg_class WHERE oid IN
    ('public.commercial_campaigns'::regclass,'public.commercial_campaign_exceptions'::regclass))
  THEN RAISE EXCEPTION 'RLS ausente'; END IF;
END $$;
`);
console.log('PASS schema legado, expansão, contração, RLS e grants');

let ready = false;
for (let attempt = 0; attempt < 24; attempt++) {
  const result = await request('/rest/v1/rpc/pedra_campaign_cutover_ready', { key: env.SERVICE_ROLE_KEY, body: {} });
  if (result.ok && await result.json() === true) {
    ready = true;
    break;
  }
  await new Promise(resolve => setTimeout(resolve, 500));
}
assert.ok(ready, 'PostgREST não reconheceu a contração');

for (const [index, user] of users.entries()) {
  const access = await request('/rest/v1/rpc/has_platform_admin_access', { token: user.access_token, body: {} });
  assert.ok(access.ok);
  assert.equal(await access.json(), index < 2);
}
for (const [host, id] of [['127.0.0.1', ids.TENANT_A], ['localhost', ids.TENANT_B], ['desconhecido.example.test', null]]) {
  const response = await request('/rest/v1/rpc/_resolve_verified_tenant_domain', {
    token: users[0].access_token, body: { p_host: host },
  });
  assert.ok(response.ok);
  assert.equal(await response.json(), id);
}
console.log('PASS funções canônicas de autorização e resolução do domínio, com sessão Auth real');

async function fixtureCampaigns() {
  const response = await request('/rest/v1/commercial_campaigns?select=id,tenant_id,status&code=eq.PEDRA_FUNDAMENTAL', {
    key: env.SERVICE_ROLE_KEY,
  });
  assert.ok(response.ok, 'Leitura da campanha sintética HTTP ' + response.status);
  return response.json();
}

const existingCampaigns = await fixtureCampaigns();
assert.equal(existingCampaigns.length, 2);
const campaignA = existingCampaigns.find(row => row.tenant_id === ids.TENANT_A);
const campaignB = existingCampaigns.find(row => row.tenant_id === ids.TENANT_B);
assert.ok(campaignA && campaignB);
const statusChange = {
  p_tenant_id: ids.TENANT_A,
  p_campaign_id: campaignA.id,
  p_actor_id: ids.ADMIN_ID,
  p_expected: campaignA.status,
  p_status: 'paused',
  p_confirmed: true,
  p_reason: 'Mudança de estado da campanha fictícia para teste',
};

for (const token of [env.ANON_KEY, ...users.map(user => user.access_token)]) {
  const attempts = await Promise.all([
    request('/rest/v1/commercial_campaign_exceptions?select=id', { token }),
    request('/rest/v1/rpc/pedra_campaign_cutover_ready', { token, body: {} }),
    request('/rest/v1/rpc/set_pedra_campaign_status', { token, body: statusChange }),
  ]);
  for (const response of attempts) assert.ok([401, 403, 404].includes(response.status), 'Permissão inesperada HTTP ' + response.status);
}

const mutation = (body) => request('/rest/v1/rpc/set_pedra_campaign_status', { key: env.SERVICE_ROLE_KEY, body });
const otherTenant = await mutation({ ...statusChange, p_campaign_id: campaignB.id });
assert.equal(otherTenant.ok, false, 'O RPC aceitou ID de campanha de outro tenant');
assert.deepEqual(
  (await fixtureCampaigns()).map(row => [row.id, row.status]).sort(),
  existingCampaigns.map(row => [row.id, row.status]).sort(),
);

const authorized = await mutation(statusChange);
assert.ok(authorized.ok, 'Mutação da fixture autorizada HTTP ' + authorized.status);
const after = await fixtureCampaigns();
assert.equal(after.find(row => row.id === campaignA.id)?.status, 'paused');
assert.equal(after.find(row => row.id === campaignB.id)?.status, campaignB.status);
const firstBusiness = '33333333-3333-3333-3333-333333333341';
const secondBusiness = '33333333-3333-3333-3333-333333333342';
sql(`
  INSERT INTO public.businesses (id,tenant_id,owner_id,cnpj)
  VALUES ('${firstBusiness}','${ids.TENANT_A}','${ids.ADMIN_ID}','12345678000111'),
         ('${secondBusiness}','${ids.TENANT_A}','${ids.ADMIN_ID}','12345678000122');
`);
const finalize = (business) => request('/rest/v1/rpc/finalize_pedra_campaign_signup', {
  key: env.SERVICE_ROLE_KEY,
  body: { p_tenant_id: ids.TENANT_A, p_business_id: business, p_actor_id: ids.ADMIN_ID, p_condition: 'avista_1200' },
});
assert.equal((await finalize(firstBusiness)).ok, false, 'Adesão comum entrou em campanha pausada');
sql(`
  INSERT INTO public.commercial_campaign_exceptions(tenant_id,campaign_id,target_email,justification,authorized_by)
  SELECT tenant_id, id, 'gate-0@example.test', 'Autorização fictícia de homologação', '${ids.ADMIN_ID}'
  FROM public.commercial_campaigns WHERE tenant_id='${ids.TENANT_A}' AND code='PEDRA_FUNDAMENTAL';
`);
const first = await finalize(firstBusiness);
assert.ok(first.ok, 'Exceção sintética recusada HTTP ' + first.status);
assert.equal((await finalize(secondBusiness)).ok, false, 'A mesma exceção foi reutilizada por outra empresa');
console.log('PASS campanha pausada, exceção válida e bloqueio de reutilização');
console.log('PASS Auth local, JWT real, negação PostgREST para usuários e isolamento do RPC entre tenants fictícios');

if (process.env.CAMPAIGN_CI_WEB === 'true') {
  const { runCampaignWebChecks } = await import('./verify-campaign-web-ci.mjs');
  await runCampaignWebChecks({ api, env, users, request, tenantId: ids.TENANT_A });
}
