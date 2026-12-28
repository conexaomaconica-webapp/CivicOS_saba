import fs from 'fs';
import path from 'path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

const TENANT = '00000000-0000-0000-0000-000000000000';
const migration = (name: string) =>
  fs.readFileSync(path.resolve(__dirname, '../../../supabase/migrations', name), 'utf8');

let db: PGlite;
let campaignId: string;
let pool1: string;
let pool2: string;

async function insertEntry(ref: string, quotas: number, status = 'awaiting_payment', poolId: string | null = null) {
  const res = await db.query<{ id: string; pool_id: string | null; expires_at: string | null }>(
    `INSERT INTO public.bolao_entries
      (tenant_id, campaign_id, reference_code, access_token_hash, full_name, cpf_digits, email, whatsapp_digits,
       quota_quantity, unit_price_cents, expected_total_cents, status, is_adult_confirmed, rules_accepted,
       privacy_acknowledged${poolId ? ', pool_id' : ''})
     VALUES ($1,$2,$3,'h','Nome Teste','00000000000','t@t.com','71999999999',$4,5000,$5,$6,true,true,true${poolId ? ',$7' : ''})
     RETURNING *`,
    [TENANT, campaignId, ref, quotas, quotas * 5000, status, ...(poolId ? [poolId] : [])],
  );
  return res.rows[0]!;
}

const allocations = async (entryId: string) =>
  (
    await db.query<{ number: number; quotas: number }>(
      `SELECT p.number, a.quotas FROM public.bolao_allocations a
       JOIN public.bolao_pools p ON p.id = a.pool_id WHERE a.entry_id = $1 ORDER BY p.number`,
      [entryId],
    )
  ).rows;

const transfer = (entry: string, from: string, to: string, qty: number, key: string, consent = 'aceite por WhatsApp') =>
  db.query(`SELECT public.bolao_transfer_quotas($1,$2,$3,$4,$5,$6,'Bolão 1 completo',NULL,'a@a.com',$7)`, [
    TENANT,
    entry,
    from,
    to,
    qty,
    consent,
    key,
  ]);

let oldConfirmed: string;
let oldPending: string;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT NULL::uuid';
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit int, allowed_mime_types text[]);
    CREATE TABLE public.tenants (id uuid PRIMARY KEY);
    CREATE TABLE public.profiles (id uuid PRIMARY KEY);
    CREATE TABLE public.roles (id uuid PRIMARY KEY, name text);
    CREATE TABLE public.user_roles (user_id uuid, role_id uuid);
    INSERT INTO public.tenants VALUES ('${TENANT}');
  `);
  await db.exec(migration('278_bolao_da_virada.sql'));
  campaignId = (await db.query<{ id: string }>('SELECT id FROM public.bolao_campaigns')).rows[0]!.id;
  oldConfirmed = (await insertEntry('OLD-1', 100, 'payment_confirmed')).id;
  oldPending = (await insertEntry('OLD-2', 5)).id;
  await db.exec(migration('291_bolao_closing_deadline_guard.sql'));
  await db.exec(migration('292_bolao_pools_allocations_transfers.sql'));
  const pools = (await db.query<{ id: string }>('SELECT id FROM public.bolao_pools ORDER BY number')).rows;
  pool1 = pools[0]!.id;
  pool2 = pools[1]!.id;
}, 60_000);

describe('Bolão 1 / Bolão 2 no banco', () => {
  it('vincula as compras existentes ao Bolão 1 sem alterar status nem campanha', async () => {
    expect(await allocations(oldConfirmed)).toEqual([{ number: 1, quotas: 100 }]);
    expect(await allocations(oldPending)).toEqual([{ number: 1, quotas: 5 }]);
    const c = await db.query<{ status: string }>('SELECT status FROM public.bolao_campaigns');
    expect(c.rows[0]!.status).toBe('draft');
  });

  it('não vende enquanto o Bolão 2 não tem capacidade', async () => {
    await expect(insertEntry('NEW-0', 1)).rejects.toThrow('BOLAO_POOL_UNAVAILABLE');
  });

  it('direciona ao Bolão 2 e respeita a capacidade', async () => {
    await db.query('UPDATE public.bolao_pools SET capacity = 10 WHERE id = $1', [pool2]);
    const entry = await insertEntry('NEW-1', 8);
    expect(entry.pool_id).toBe(pool2);
    expect(entry.expires_at).toBeNull();
    await expect(insertEntry('NEW-2', 3)).rejects.toThrow('BOLAO_POOL_FULL:2');
    await expect(insertEntry('NEW-3', 1, 'awaiting_payment', pool1)).rejects.toThrow('BOLAO_POOL_UNAVAILABLE');
  });

  it('não confirma pagamento acima da capacidade do Bolão 1', async () => {
    await expect(
      db.query(`UPDATE public.bolao_entries SET status = 'payment_confirmed' WHERE id = $1`, [oldPending]),
    ).rejects.toThrow('BOLAO_CONFIRM_FULL');
  });

  it('exige aceite e vaga no destino para transferir', async () => {
    await expect(transfer(oldPending, pool1, pool2, 5, 'k0')).rejects.toThrow('BOLAO_TRANSFER_CAPACITY');
    await expect(transfer(oldPending, pool1, pool2, 2, 'k0', ' ')).rejects.toThrow('BOLAO_TRANSFER_CONSENT_REQUIRED');
    expect(await allocations(oldPending)).toEqual([{ number: 1, quotas: 5 }]);
  });

  it('transfere parcialmente sem duplicar na repetição', async () => {
    await transfer(oldPending, pool1, pool2, 2, 'k1');
    await transfer(oldPending, pool1, pool2, 2, 'k1');
    expect(await allocations(oldPending)).toEqual([
      { number: 1, quotas: 3 },
      { number: 2, quotas: 2 },
    ]);
  });

  it('bloqueia transferência depois dos recibos emitidos', async () => {
    await db.query('UPDATE public.bolao_pools SET receipts_issued_at = now() WHERE id = $1', [pool1]);
    await expect(transfer(oldPending, pool2, pool1, 1, 'k2')).rejects.toThrow('BOLAO_TRANSFER_RECEIPTS_ISSUED');
  });

  it('libera a vaga de solicitação expirada sem comprovante e define o prazo do Pix', async () => {
    await db.exec(`UPDATE public.bolao_campaigns SET pix_expiration_minutes = 30`);
    await db.exec(`UPDATE public.bolao_entries SET expires_at = now() - interval '1 minute' WHERE reference_code = 'NEW-1'`);
    const entry = await insertEntry('NEW-4', 8);
    expect(entry.expires_at).not.toBeNull();
  });
});
