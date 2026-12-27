import { hmacHex, leadDedupeKey } from './commercial-utils';
import type { NormalizedImportRow } from './commercial-import-domain';

/** Reuse the legacy HMAC for Brazilian document/email identifiers.
 * With no reliable identifier, key the exact source row: never merge by name alone.
 */
export function buildImportedLeadPayload(
  row: NormalizedImportRow,
  key: string,
  fileChecksum: string,
  sheetName: string,
) {
  if (!key) throw new Error('Chave de deduplicação comercial indisponível.');
  if (row.countryCode !== 'BR') throw new Error('Importação internacional ainda não habilitada.');
  const dedupeKey = leadDedupeKey({ document: row.taxIdNormalized, email: row.email }, key)
    || hmacHex(JSON.stringify(['commercial-import-row-v1', fileChecksum, sheetName, row.rowNumber]), key);
  return {
    source: 'admin',
    status: 'new',
    dedupe_key: dedupeKey,
    company_name: row.companyName,
    contact_name: row.contactName,
    contact_email: row.email,
    contact_phone: row.phone || row.whatsapp,
    city: row.city,
    state: row.adminDivision,
    country_code: row.countryCode,
    tax_id_type: row.taxIdType,
    tax_id_normalized: row.taxIdNormalized,
    notes: row.notes,
    segment: row.segment,
    legal_name: row.legalName,
    trade_name: row.tradeName,
    address: row.address,
    neighborhood: row.neighborhood,
    postal_code: row.postalCode,
    contact_whatsapp: row.whatsapp,
    website: row.website,
    social_links: row.socialLinks,
  };
}
