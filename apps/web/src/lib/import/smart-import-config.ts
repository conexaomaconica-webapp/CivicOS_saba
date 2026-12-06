export const SMART_IMPORT_MAX_FILES = 200;
export const SMART_IMPORT_MAX_TOTAL_BYTES = 250 * 1024 * 1024; // 250 MB

/**
 * Feature flag da Central de Importação Inteligente de Anunciantes.
 * Permanece desativada por padrão em produção e preview até habilitação explícita.
 */
export function isAdvertiserSmartImportEnabled(): boolean {
  return process.env.ADVERTISER_SMART_IMPORT_ENABLED?.trim().toLowerCase() === 'true';
}

/**
 * Feature flag específica para leitura/importação de planilhas cadastrais (Excel/CSV).
 * Permite desativar isoladamente a importação de planilhas sem afetar mídias/serviços/benefícios.
 */
export function isAdvertiserSmartImportExcelEnabled(): boolean {
  return (
    isAdvertiserSmartImportEnabled() &&
    process.env.ADVERTISER_SMART_IMPORT_EXCEL_ENABLED?.trim().toLowerCase() === 'true'
  );
}

function parseAllowlistCsv(raw: string | undefined): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

/**
 * Restrição efetiva no servidor para piloto controlado (por empresa e/ou admin autorizado).
 * Fail-closed: listas vazias bloqueiam o acesso por padrão, a menos que
 * ADVERTISER_SMART_IMPORT_SCOPE=all esteja explicitamente configurado.
 */
export function isSmartImportAllowedForPilot(params: {
  businessId?: string | null;
  userId?: string | null;
}): boolean {
  if (process.env.ADVERTISER_SMART_IMPORT_SCOPE?.trim().toLowerCase() === 'all') {
    return true;
  }

  const allowedBusinesses = parseAllowlistCsv(
    process.env.ADVERTISER_SMART_IMPORT_PILOT_BUSINESS_IDS,
  );
  const allowedUsers = parseAllowlistCsv(process.env.ADVERTISER_SMART_IMPORT_PILOT_USER_IDS);

  if (allowedBusinesses.size === 0 && allowedUsers.size === 0) {
    return false;
  }

  if (allowedBusinesses.size > 0) {
    const biz = (params.businessId || '').trim().toLowerCase();
    if (!biz || !allowedBusinesses.has(biz)) return false;
  }
  if (allowedUsers.size > 0) {
    const uid = (params.userId || '').trim().toLowerCase();
    if (!uid || !allowedUsers.has(uid)) return false;
  }
  return true;
}

export const SMART_IMPORT_TEMPLATE_ROOT = 'Empresa Anunciante';

export const SMART_IMPORT_TEMPLATE_FOLDERS: readonly string[] = [
  'Empresa Anunciante/',
  'Empresa Anunciante/Logomarca/',
  'Empresa Anunciante/Capa/',
  'Empresa Anunciante/Galeria/',
  'Empresa Anunciante/Serviços/',
  'Empresa Anunciante/Serviços/01 - Nome do serviço/',
  'Empresa Anunciante/Serviços/02 - Nome do serviço/',
  'Empresa Anunciante/Certificações/',
  'Empresa Anunciante/Benefícios/',
  'Empresa Anunciante/Benefícios/01 - Nome do benefício/',
  'Empresa Anunciante/Vídeos/',
  'Empresa Anunciante/Dados/',
];

export const SMART_IMPORT_README_CONTENT = `CENTRAL DE IMPORTAÇÃO INTELIGENTE DE ANUNCIANTES — CONEXÃO MAÇÔNICA
====================================================================

1. ESTRUTURA DE PASTAS
----------------------
Coloque os materiais da empresa dentro das subpastas correspondentes:

- Logomarca/         -> Logo da empresa (PNG com fundo transparente, JPG ou WebP, até 5 MB)
- Capa/              -> Imagens de capa/banner para desktop e mobile (JPG, PNG ou WebP, até 5 MB)
- Galeria/           -> Fotos da galeria da empresa (JPG, PNG ou WebP, até 5 MB)
- Serviços/          -> Crie uma subpasta para cada serviço (ex.: "01 - Nome do serviço/")
- Certificações/     -> Selos e certificações de mercado, Plano Acácia (JPG, PNG ou WebP, até 2 MB)
- Benefícios/        -> Crie uma subpasta para cada benefício (ex.: "01 - Nome do benefício/")
- Vídeos/            -> Reservado para link público HTTPS de vídeo institucional (etapa futura)
- Dados/             -> Reservado para dados cadastrais em planilha (etapa futura)

2. REGRAS DE ORGANIZAÇÃO
------------------------
- Nenhuma subpasta é obrigatória: você pode enviar apenas os materiais disponíveis.
- Pastas vazias são ignoradas automaticamente.
- Os nomes dos arquivos são livres: não é necessário renomear para "logo.png" ou "capa.png".
- A classificação ocorre pelo contexto da subpasta onde o arquivo está.
- Se houver duas ou mais imagens em Logomarca/, você poderá escolher qual será a principal.
- As capas consideram as proporções adequadas para desktop e mobile antes de substituir.
- Arquivos em pastas desconhecidas aparecerão em "Arquivos não classificados" para revisão manual.
- Nenhum conteúdo já cadastrado na plataforma é excluído automaticamente pela falta de arquivos na pasta.

3. EXEMPLO VÁLIDO
-----------------
Empresa Anunciante/
  Logomarca/
    marca_final_2026.png
  Capa/
    arte_aprovada.webp
  Galeria/
    IMG_001.jpg
    WhatsApp Image.jpeg
    fachada.png
  Serviços/
    01 - Consultoria/
      foto_servico.webp
  Certificações/
    certificado_empresa.jpg
`;

