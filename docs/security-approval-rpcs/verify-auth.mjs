import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const [envFile, container] = process.argv.slice(2);
assert.match(container, /^supabase_db_approval-rpcs-[a-z0-9_-]+$/i);
const local = Object.fromEntries(readFileSync(envFile, 'utf8').split(/\r?\n/).flatMap(line => {
  const entry = /^([A-Z_]+)="?([^"]*)"?$/.exec(line);
  return entry ? [[entry[1], entry[2]]] : [];
}));
const api = new URL(local.API_URL);
assert.equal(api.protocol, 'http:');
assert.ok(['127.0.0.1','localhost'].includes(api.hostname));
assert.ok(local.ANON_KEY && local.SERVICE_ROLE_KEY);
const file = name => readFileSync(new URL(name, import.meta.url), 'utf8').replace(/^\uFEFF/, '');
const sql = query => {
  const result = spawnSync('docker', ['exec','-i',container,'psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],
    { input: query, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
};
const request = (path, body, token = local.ANON_KEY, key = local.ANON_KEY) =>
  fetch(new URL(path, api), { method: 'POST', headers: {
    apikey: key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json',
  }, body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(10000) });
async function session(name) {
  const email = name + '@example.test';
  const password = randomBytes(24).toString('hex');
  const create = await request('/auth/v1/admin/users', { email, password, email_confirm: true },
    local.SERVICE_ROLE_KEY, local.SERVICE_ROLE_KEY);
  assert.ok(create.ok, 'create HTTP ' + create.status);
  const login = await request('/auth/v1/token?grant_type=password', { email, password });
  assert.ok(login.ok, 'login HTTP ' + login.status);
  const result = await login.json();
  assert.match(result.access_token, /^[^.\s]+\.[^.\s]+\.[^.\s]+$/);
  assert.match(result.user.id, /^[a-f0-9-]{36}$/);
  return result;
}
const [admin, ordinary] = await Promise.all([session('gestor-ficticio'), session('membro-ficticio')]);
const id = n => '00000000-0000-0000-0000-' + String(n).padStart(12, '0');
const [a,b,bizA,bizB] = [101,102,201,202].map(id);
const fixture = file('fixture.sql');
const start = fixture.indexOf('CREATE TABLE public.profiles');
assert.ok(start >= 0);
sql(fixture.slice(start));
sql(file('expandir.sql'));
sql("INSERT INTO profiles VALUES ('"+admin.user.id+"','admin','active',NULL,'Gestor fictício'),('"+
  ordinary.user.id+"','member','active',NULL,'Membro fictício');");
sql("INSERT INTO tenant_members VALUES ('"+a+"','"+admin.user.id+"','tenant_admin',now());");
for (const [tenant, business] of [[a,bizA],[b,bizB]]) {
  sql("INSERT INTO businesses VALUES ('"+business+"','"+tenant+"','"+ordinary.user.id+
    "','Empresa fictícia','draft','pre_cadastro',now(),'acacia');");
}
sql("NOTIFY pgrst,'reload schema';");
const rpc = (name, body, jwt) => request('/rest/v1/rpc/'+name, body, jwt);
const read = (business, jwt) => rpc('get_admin_approval_dossier_360', { p_business_id: business }, jwt);
const serviceRead = request.bind(null, '/rest/v1/rpc/get_admin_approval_dossier_360');
let ready = false;
for(let n=0;n<20;n++) {
  const response = await read(bizA, admin.access_token);
  if(response.ok) {
    assert.equal((await response.json()).business.id, bizA);
    ready = true;
    break;
  }
  await new Promise(resolve => setTimeout(resolve, 500));
}
assert.ok(ready, 'Wrapper não ficou disponível para o gestor do próprio tenant');
assert.equal((await read(bizB, admin.access_token)).status, 403);
assert.equal((await read(bizA, ordinary.access_token)).status, 403);
assert.ok([401,403,404].includes((await read(bizA)).status));
const args = { p_business_id: bizA, p_tenant_id: a, p_actor_id: admin.user.id };
assert.ok([403,404].includes((await rpc('get_admin_approval_dossier_360', args, admin.access_token)).status));
assert.ok([403,404].includes((await rpc('admin_finalize_business_approval', { p_business_id: bizA }, admin.access_token)).status));
assert.ok([403,404].includes((await rpc('admin_finalize_business_approval', args, admin.access_token)).status));
const server = await serviceRead(args,local.SERVICE_ROLE_KEY,local.SERVICE_ROLE_KEY);
assert.ok(server.ok);
assert.equal((await server.json()).business.tenant_id,a);
sql(file('contrair.sql'));
const revoked = await read(bizA, admin.access_token);
assert.ok([403,404].includes(revoked.status));
assert.ok((await serviceRead(args,local.SERVICE_ROLE_KEY,local.SERVICE_ROLE_KEY)).ok);
console.log('PASS Auth real, JWT emitido no runner, PostgREST, autorização por tenant e contração das RPCs');
