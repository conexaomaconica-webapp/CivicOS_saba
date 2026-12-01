import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const requireFixture = createRequire(process.env.APPROVAL_TEST_MANIFEST || new URL('../../package.json', import.meta.url));
const { PGlite } = await import(pathToFileURL(requireFixture.resolve('@electric-sql/pglite')));
const db = new PGlite();
const fixture = name => readFileSync(new URL(name, import.meta.url), 'utf8').replace(/^\uFEFF/, '');
const id = n => '00000000-0000-0000-0000-' + String(n).padStart(12, '0');
const [a, b, master, scoped, ordinary, expired, revoked, inactive, membership, bizA, bizB, pending] =
  [101,102,1,2,3,4,5,6,7,201,202,203].map(id);
const sql = (query, values = []) => db.query(query, values);
const dossier = (biz, tenant, actor) => sql('SELECT public.get_admin_approval_dossier_360($1,$2,$3) AS dossier', [biz,tenant,actor]);
const publish = (biz, tenant, actor) => sql('SELECT public.admin_finalize_business_approval($1,$2,$3) AS result', [biz,tenant,actor]);
const oldRead = biz => sql('SELECT public.get_admin_approval_dossier_360($1) AS dossier',[biz]);
const oldPublish = biz => sql('SELECT public.admin_finalize_business_approval($1)',[biz]);
async function runAs(role, actor, verify) {
  await db.exec('SET ROLE ' + role);
  try {
    await sql("SELECT set_config('request.jwt.claim.sub',$1,false)",[actor ?? '']);
    await verify();
  } finally { await db.exec('RESET ROLE'); }
}
const denied = operation => assert.rejects(operation, { code: '42501' });
try {
  await db.exec(fixture('fixture.sql'));
  await db.exec(fixture('expandir.sql'));
  for (const [actor, role, status] of [[master,'master','active'],[scoped,'admin','active'],
    [ordinary,'member','active'],[expired,'admin','active'],[revoked,'admin','active'],
    [inactive,'master','inactive'],[membership,'admin','active']]) {
    await sql("INSERT INTO profiles VALUES ($1,$2,$3,NULL,'Pessoa fictícia')",[actor,role,status]);
  }
  await sql("INSERT INTO roles VALUES (1,$1,'tenant_admin','tenant_admin',false)",[a]);
  await sql("INSERT INTO user_roles VALUES ($1,1,$5,'active',NULL),($2,1,$5,'active',now()-interval '1 day'),($3,1,$5,'revoked',NULL),($4,1,$5,'active',NULL)",[scoped,expired,revoked,inactive,a]);
  await sql("INSERT INTO tenant_members VALUES ($1,$2,'tenant_admin',now()),($1,$3,'member',now())",[a,membership,ordinary]);
  for (const [business,tenant] of [[bizA,a],[bizB,b],[pending,a]]) {
    await sql("INSERT INTO businesses VALUES ($1,$2,$3,'Empresa fictícia','draft','pre_cadastro',now(),'acacia')",[business,tenant,ordinary]);
  }
  await sql("INSERT INTO admin_audit_logs(tenant_id,actor_id,entity_type,entity_id,action) VALUES ($1,$3,'businesses',$4,'LOCAL'),($2,$3,'businesses',$4,'OUTRO_TENANT')",[a,b,master,bizA]);
  await sql("INSERT INTO business_masonic_links(tenant_id,business_id,status) VALUES ($1,$2,'approved')",[a,bizA]);
  await sql("INSERT INTO business_masonic_links(tenant_id,business_id,status) VALUES ($1,$2,'approved')",[b,pending]);
  await sql("INSERT INTO contracts VALUES ($1,$2,$3,'signed')",[id(301),a,bizA]);
  await sql("INSERT INTO contract_snapshots(contract_id,rendered_text) VALUES ($1,'texto interno fictício')",[id(301)]);
  await sql("INSERT INTO subscriptions(tenant_id,business_id,status) VALUES ($1,$2,'active')",[a,bizA]);

  await runAs('anon',null,async () => {
    await denied(oldRead(bizA)); await denied(dossier(bizA,a,master)); await denied(oldPublish(bizA));
  });
  await runAs('authenticated',scoped,async () => {
    assert.equal((await oldRead(bizA)).rows[0].dossier.business.id,bizA);
    await denied(oldRead(bizB)); await denied(dossier(bizA,a,scoped));
    await denied(publish(bizA,a,scoped)); await denied(oldPublish(bizA));
  });
  for (const actor of [ordinary,expired,revoked,inactive]) {
    await runAs('authenticated',actor,async () => { await denied(oldRead(bizA)); });
  }
  console.log('PASS grants de ambas as assinaturas, wrapper autenticado, sessão comum, revogação, expiração e isolamento');

  await runAs('service_role',null,async () => {
    const result = (await dossier(bizA,a,scoped)).rows[0].dossier;
    assert.equal(result.business.id,bizA);
    assert.deepEqual(result.audit_logs.map(row=>row.action_type),['LOCAL']);
    assert.ok(!('rendered_text' in result.contract_snapshot));
    assert.ok(result.completeness.requirements.every(row=>row.satisfied));
    assert.equal(result.completeness.percent,100);
    assert.equal(result.completeness.is_ready_for_approval,true);
    assert.deepEqual((await dossier(bizA,a,membership)).rows[0].dossier.audit_logs,[]);
    assert.equal((await dossier(bizB,b,master)).rows[0].dossier.business.id,bizB);
    await denied(dossier(bizB,a,master));
    await denied(dossier(bizB,b,scoped));
    for (const actor of [ordinary,expired,revoked,inactive]) {
      await denied(dossier(bizA,a,actor)); await denied(publish(bizA,a,actor));
    }
    await assert.rejects(publish(pending,a,scoped), {code:'23514'});
    await denied(publish(bizB,a,master));
  });
  console.log('PASS escopo de empresa, auditoria por tenant, master ativo, critérios e ausência de escrita indevida');

  await db.exec("ALTER TABLE admin_audit_logs ADD CONSTRAINT fixture_reject_audit CHECK(action <> 'BUSINESS_PUBLISHED')");
  await runAs('service_role',null,async () => {
    await assert.rejects(publish(bizA,a,scoped), {code:'23514'});
  });
  assert.equal((await sql('SELECT publication_status FROM businesses WHERE id=$1',[bizA])).rows[0].publication_status,'draft');
  await db.exec('ALTER TABLE admin_audit_logs DROP CONSTRAINT fixture_reject_audit');
  await runAs('service_role',null,async () => {
    assert.equal((await publish(bizA,a,scoped)).rows[0].result.status,'published');
    assert.equal((await publish(bizA,a,scoped)).rows[0].result.status,'published');
  });
  assert.deepEqual((await sql("SELECT tenant_id,actor_id FROM admin_audit_logs WHERE action='BUSINESS_PUBLISHED'")).rows,
    [{tenant_id:a,actor_id:scoped}]);
  assert.deepEqual((await sql('SELECT publication_status,commercial_status FROM businesses WHERE id=$1',[bizA])).rows,
    [{publication_status:'published',commercial_status:'publicado'}]);
  console.log('PASS publicação e auditoria atômicas, rollback por falha de auditoria e reenvio sem duplicidade');

  await db.exec(fixture('contrair.sql'));
  await runAs('authenticated',scoped,async () => { await denied(oldRead(bizA)); await denied(oldPublish(bizA)); });
  await runAs('service_role',null,async () => {
    assert.equal((await dossier(bizA,a,scoped)).rows[0].dossier.business.id,bizA);
    await denied(oldRead(bizA)); await denied(oldPublish(bizA));
  });
  await db.exec(fixture('contingencia.sql'));
  await runAs('authenticated',scoped,async () => {
    assert.equal((await oldRead(bizA)).rows[0].dossier.business.id,bizA);
    await denied(oldRead(bizB)); await denied(oldPublish(bizA));
  });
  console.log('PASS contração e contingência sem recuperar a leitura entre tenants ou a escrita legada');
} finally { await db.close(); }
