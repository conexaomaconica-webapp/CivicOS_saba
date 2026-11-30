import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
const file = name => readFileSync(new URL(name, import.meta.url), 'utf8').replace(/^\uFEFF/, '');
const A = '00000000-0000-0000-0000-000000000101';
const B = '00000000-0000-0000-0000-000000000102';
const cases = [
  ['master', 'ABG', 'ABG'], ['admin A', 'ABG', 'A'], ['admin B', 'ABG', 'B'],
  ['admin A+B', 'ABG', 'AB'], ['comum', '', ''], ['anônimo', '', ''],
  ['revogado sem outro vínculo', '', ''],
  ['expirado', 'ABG', ''], ['A revogado, B vigente', 'ABG', 'B'],
  ['A aprovado via membership', '', ''], ['A não aprovado', '', ''],
  ['associação regular aprovada', '', ''], ['master desativado', 'ABG', ''],
];
const [envFile, container] = process.argv.slice(2);
let sql, identity, read, write, close;
if (envFile) {
  assert.match(container, /^supabase_db_[a-z0-9_-]+$/i);
  const env = Object.fromEntries(readFileSync(envFile,'utf8').split(/\r?\n/)
    .flatMap(line => { const m = /^([A-Z_]+)="?([^"]*)"?$/.exec(line); return m ? [[m[1],m[2]]] : []; }));
  const root = new URL(env.API_URL);
  assert.equal(root.protocol,'http:');
  assert.ok(['localhost','127.0.0.1'].includes(root.hostname));
  assert.ok(env.ANON_KEY && env.SERVICE_ROLE_KEY);
  const request = (route, {method='GET', token=env.ANON_KEY, key=env.ANON_KEY, data}={}) =>
    fetch(new URL(route,root), { method, headers: { apikey:key, authorization:'Bearer '+token,
      'Content-Type':'application/json', Prefer:'return=representation' }, body:data && JSON.stringify(data),
      redirect:'error', signal:AbortSignal.timeout(10000) });
  sql = async input => {
    const run=spawnSync('docker',['exec','-i',container,'psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],
      { input,encoding:'utf8' });
    assert.equal(run.status,0,run.stderr);
  };
  identity = async index => {
    if (index===5) return { id:null, token:env.ANON_KEY };
    const email='audit-fixture-'+index+'@example.test', password=randomBytes(24).toString('hex');
    const created=await request('/auth/v1/admin/users',{method:'POST',key:env.SERVICE_ROLE_KEY,token:env.SERVICE_ROLE_KEY,
      data:{email,password,email_confirm:true}});
    assert.ok(created.ok,'Auth admin HTTP '+created.status);
    const login=await request('/auth/v1/token?grant_type=password',{method:'POST',data:{email,password}});
    assert.ok(login.ok,'Auth login HTTP '+login.status);
    const session=await login.json();
    assert.match(session.access_token,/^[^.\s]+\.[^.\s]+\.[^.\s]+$/);
    return { id:session.user.id, token:session.access_token };
  };
  read = async user => {
    const res=await request('/rest/v1/admin_audit_logs?select=tenant_id',{token:user.token});
    assert.ok(res.ok,'SELECT HTTP '+res.status);
    return res.json();
  };
  write = async (user, method) => {
    const data = method==='POST' ? {tenant_id:null,actor_id:user.id ?? '00000000-0000-0000-0000-000000000001'}
      : method==='PATCH' ? {actor_id:'00000000-0000-0000-0000-000000000001'} : undefined;
    const res=await request('/rest/v1/admin_audit_logs?tenant_id=is.null',{method,token:user.token,data});
    if (res.ok) return (await res.json()).length;
    const error = await res.json();
    if (error.code === '42501' && (res.status === 403 || (res.status === 401 && !user.id))) return 403;
    throw new Error(method + ' HTTP ' + res.status + ' PostgreSQL ' + error.code);
  };
  close=async()=>{};
} else {
  const requireWeb=createRequire(process.env.AUDIT_WEB_MANIFEST);
  const {PGlite}=await import(pathToFileURL(requireWeb.resolve('@electric-sql/pglite')));
  const db=new PGlite();
  sql=input=>db.exec(input);
  await sql("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE SCHEMA auth; "+
    "GRANT USAGE ON SCHEMA auth TO anon,authenticated; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ "+
    "SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;");
  identity=async n=>({id:n===5?null:'00000000-0000-0000-0000-'+String(n+1).padStart(12,'0')});
  async function as(user, action) {
    await db.exec(user.id?'SET ROLE authenticated':'SET ROLE anon');
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[user.id??'']);
    try { return await action(); } finally { await db.exec('RESET ROLE'); }
  }
  read=user=>as(user,async()=>(await db.query('SELECT tenant_id FROM admin_audit_logs')).rows);
  write=(user,method)=>as(user,async()=>{
    try {
      const query=method==='POST'?'INSERT INTO admin_audit_logs VALUES (NULL,$1)':
        method==='PATCH'?'UPDATE admin_audit_logs SET actor_id=$1 WHERE tenant_id IS NULL':
        'DELETE FROM admin_audit_logs WHERE tenant_id IS NULL';
      return (await db.query(query,method==='DELETE'?[]:[user.id??'00000000-0000-0000-0000-000000000001'])).affectedRows;
    } catch(error) { if(error.code==='42501') return 403; throw error; }
  });
  close=()=>db.close();
}
try {
  // A definição oficial do helper global ainda está pendente. A fixture usa a versão da 210.
  const extract=(source,name)=>{
    const start=source.indexOf('CREATE OR REPLACE FUNCTION public.'+name+'(');
    const end=source.indexOf('\n$$;',start);
    assert.ok(start>=0 && end>start,name);
    return source.slice(start,end+4);
  };
  const hardening=file('../../supabase/migrations/210_p0b_authorization_function_hardening.sql');
  // As três tabelas auxiliares existem antes da criação dos helpers.
  const fixture=file('fixture.sql');
  const split=fixture.indexOf('CREATE POLICY');
  await sql(fixture.slice(0,split));
  await sql(extract(hardening,'has_global_platform_role'));
  await sql(file('fixture-helper.sql'));
  const rbac=file('../../supabase/migrations/006_identity_authorization_rbac.sql');
  for(const name of ['master can manage all roles','tenant_admin can manage tenant roles',
    'master can manage all user_roles','tenant_admin can manage tenant user_roles','user can view own user_roles']) {
    const start=rbac.indexOf('CREATE POLICY "'+name+'"');
    assert.ok(start>=0,name);
    await sql(rbac.slice(start,rbac.indexOf(';',start)+1));
  }
  await sql(fixture.slice(split));
  await sql("CREATE TABLE public.businesses(tenant_id uuid,plan_tier text); GRANT UPDATE ON businesses TO PUBLIC; GRANT UPDATE(plan_tier) ON businesses TO authenticated");
  if(!envFile) {
    await sql(file('businesses-acl.sql'));
    console.log('PASS consulta ACL com grant PUBLIC, grant direto e coluna sem ACL');
  }
  const users=[];
  for(let i=0;i<cases.length;i++) {
    const user=await identity(i);
    if(user.id) {
      assert.match(user.id,/^[a-f0-9-]{36}$/);
      await sql("INSERT INTO profiles VALUES ('"+user.id+"','"+(i===0||i===12?'master':'member')+"','"+(i===12?'inactive':'active')+"',NULL)");
    }
    users.push(user);
  }
  for(const [i,n,state,expires] of [[1,1,'active',false],[2,2,'active',false],[3,1,'active',false],
    [3,2,'active',false],[6,1,'revoked',false],[7,1,'active',true],[8,1,'revoked',false],[8,2,'active',false]]) {
    await sql("INSERT INTO user_roles VALUES ('"+users[i].id+"',"+n+",'"+(n===1?A:B)+"','"+state+"',"+
      (expires?"now()-interval '1 day'":"NULL")+")");
  }
  await sql("INSERT INTO tenant_members VALUES ('"+A+"','"+users[9].id+"','admin',now()),('"+A+"','"+
    users[10].id+"','admin',NULL),('"+A+"','"+users[11].id+"','member',now()); NOTIFY pgrst,'reload schema';");
  if(envFile) {
    let ready=false;
    for(let i=0;i<20;i++) {
      try { await read(users[0]); ready=true; break; } catch { await new Promise(resolve=>setTimeout(resolve,500)); }
    }
    assert.ok(ready,'PostgREST não carregou a fixture');
  }
  for(const [phase,col,patch] of [['antes',1,null],['depois',2,'candidato.sql'],['contingência',0,'rollback-restritivo.sql']]) {
    if(patch) await sql(file(patch));
    if(phase==='depois') await sql('CREATE POLICY fixture_extra_read ON public.admin_audit_logs FOR SELECT TO PUBLIC USING (true)');
    for(const [index,row] of cases.entries()) {
      const expected=col ? row[col] : index===0?'ABG':'';
      const actual=(await read(users[index])).map(x=>x.tenant_id===A?'A':x.tenant_id===B?'B':'G');
      const distinct=[...new Set(actual)].sort().join('');
      assert.equal(distinct,expected,phase+' '+row[0]);
      console.log(phase+' | '+row[0]+' | '+(distinct||'nenhum'));
    }
    for(const index of [4,5]) {
      assert.equal(await write(users[index],'POST'),403);
      assert.equal(await write(users[index],'PATCH'),0);
      assert.equal(await write(users[index],'DELETE'),0);
    }
    assert.equal(await write(users[0],'POST'),1);
    console.log(phase+' | INSERT administrativo preservado; escrita comum/anônima bloqueada');
  }
} finally { await close(); }
