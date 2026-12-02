/**
 * Contract Template Renderer — CivicOS SABA / Conexão Maçônica
 * Fase 4: Microetapa 4.1 — Renderizador Canônico de Contratos de Adesão
 */

export interface AdvertiserContractVariables {
  razao_social: string;
  nome_fantasia: string;
  cnpj: string;
  endereco: string;

  responsavel_nome: string;
  responsavel_cpf: string;
  responsavel_email: string;
  responsavel_telefone: string;
  empresa_telefone: string;

  plano_nome: string;
  vigencia: string;
  prazo_vigencia?: string;
  data_inicio_vigencia: string;
  valor_total: string;
  forma_pagamento: string;
  parcelas: string;
  valor_parcela: string;

  selo_pedra_fundamental: string;
  data_emissao: string;
}

/**
 * Valida a presença de todos os campos obrigatórios antes da renderização.
 * Lança erro descritivo caso falte qualquer dado essencial para a higidez jurídica do contrato.
 */
export function assertContractVariablesComplete(
  variables: AdvertiserContractVariables
): void {
  const requiredFields: Array<keyof AdvertiserContractVariables> = [
    'razao_social',
    'nome_fantasia',
    'cnpj',
    'responsavel_nome',
    'responsavel_cpf',
    'responsavel_email',
    'plano_nome',
    'vigencia',
    'data_inicio_vigencia',
    'valor_total',
    'forma_pagamento',
    'parcelas',
    'valor_parcela',
    'data_emissao',
  ];

  const missing = requiredFields.filter(
    (field) => !String(variables[field] ?? '').trim()
  );

  if (missing.length > 0) {
    throw new Error(
      `Dados obrigatórios ausentes para geração do contrato: ${missing.join(', ')}`
    );
  }
}

/**
 * Renderiza um template em Markdown substituindo todas as variáveis {{variavel}}.
 * Fail-fast: Lança erro caso uma variável seja nula/indefinida ou caso permaneça
 * qualquer tag não resolvida no texto final.
 */
export function renderContractTemplate(
  template: string,
  variables: AdvertiserContractVariables
): string {
  if (!template || typeof template !== 'string') {
    throw new Error('Template contratual inválido ou não fornecido.');
  }

  // 1. Valida completude dos dados obrigatórios
  assertContractVariablesComplete(variables);

  // 2. Substitui as variáveis fornecidas
  const legacyAliases: Record<string, keyof AdvertiserContractVariables> = {
    empresa_anunciante: 'razao_social',
    documento_anunciante: 'cnpj',
    responsavel_legal: 'responsavel_nome',
    email_responsavel: 'responsavel_email',
    plano_valor: 'valor_total',
  };

  const rendered = template.replace(
    /\{\{([a-zA-Z0-9_]+)\}\}/g,
    (_, rawKey: string) => {
      if (
        rawKey === 'prazo_vigencia' ||
        rawKey === 'prazo_vigencia_extenso' ||
        rawKey === 'vigencia_extenso'
      ) {
        if (variables.prazo_vigencia && String(variables.prazo_vigencia).trim()) {
          return String(variables.prazo_vigencia);
        }
        const hasPedra = Boolean(
          (variables.selo_pedra_fundamental &&
            variables.selo_pedra_fundamental.includes('Pedra Fundamental')) ||
          (variables.plano_nome &&
            (variables.plano_nome.toLowerCase().includes('pedra fundamental') ||
              (variables.plano_nome.toLowerCase().includes('acácia') && variables.plano_nome.toLowerCase().includes('pedra')) ||
              (variables.plano_nome.toLowerCase().includes('acacia') && variables.plano_nome.toLowerCase().includes('pedra'))))
        );
        return formatPrazoVigenciaExtenso(variables.vigencia, hasPedra, variables.plano_nome);
      }

      const key = legacyAliases[rawKey] || (rawKey as keyof AdvertiserContractVariables);
      const value = variables[key];

      if (value === undefined || value === null) {
        throw new Error(`Variável contratual não preenchida: ${rawKey}`);
      }

      return String(value);
    }
  );

  // 3. Garante que nenhuma tag {{...}} tenha permanecido sem substituição
  const unresolvedMatches = rendered.match(/\{\{([a-zA-Z0-9_]+)\}\}/g);
  if (unresolvedMatches && unresolvedMatches.length > 0) {
    throw new Error(
      `Template contém variáveis não resolvidas no texto final: ${unresolvedMatches.join(', ')}`
    );
  }

  return rendered;
}

/**
 * Formata valores monetários em centavos para o padrão BRL (R$ 1.500,00).
 */
export function appendSignatureImageToContractText(
  renderedText: string,
  signatureImageData: string,
  fantasyName: string,
  contractorLegalName?: string | null,
  representativeName?: string | null,
  signerDeclaration?: { cpf?: string | null; divergesFromRegistration?: boolean } | null
): string {
  const text = String(renderedText || '').trim();
  const signature = String(signatureImageData || '').trim();
  const escapeHtml = (value: string) => value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
  // Abaixo da assinatura vão a razão social e o nome completo do responsável (nome fantasia só como reserva
  // quando a razão social não estiver cadastrada).
  const legalName = escapeHtml(String(contractorLegalName || fantasyName || '').trim());
  const representative = escapeHtml(String(representativeName || '').trim());
  const signerCpfDigits = String(signerDeclaration?.cpf || '').replace(/\D/g, '');
  const signerCpfLabel = signerCpfDigits.length === 11
    ? `${signerCpfDigits.slice(0, 3)}.${signerCpfDigits.slice(3, 6)}.${signerCpfDigits.slice(6, 9)}-${signerCpfDigits.slice(9)}`
    : '';

  if (!text) {
    throw new Error('Texto contratual renderizado e obrigatorio para anexar assinatura.');
  }

  if (!signature.startsWith('data:image/') || signature.length < 200) {
    throw new Error('Imagem de assinatura invalida para anexar ao contrato.');
  }

  const finalText = text.replace(/\n*<section data-contract-signature[\s\S]*$/m, '').trimEnd();

  return `${finalText}

<section data-contract-signature="representante-legal" style="margin-top:40px;text-align:center;page-break-inside:avoid">
  <img src="${signature}" alt="Assinatura eletronica do representante legal" style="display:block;max-width:320px;max-height:130px;margin:0 auto 6px;object-fit:contain" />
  <div style="width:360px;max-width:100%;margin:0 auto;border-top:1px solid #333;padding-top:6px;font-size:12px;font-weight:bold">
    <div>CONTRATANTE / RAZÃO SOCIAL: ${legalName || 'CONTRATANTE'}</div>${representative ? `
    <div>REPRESENTANTE LEGAL: ${representative}</div>` : ''}${signerCpfLabel ? `
    <div>CPF: ${signerCpfLabel}</div>` : ''}${signerDeclaration?.divergesFromRegistration ? `
    <div style="font-weight:normal;font-size:10px;margin-top:4px">Nome e/ou CPF informados pelo signatário no ato da assinatura, diferentes do cadastro prévio.</div>` : ''}
  </div>
</section>`;
}

/**
 * Remove apenas o bloco técnico de assinatura anexado ao snapshot para que
 * visualizadores de texto puro não exibam HTML nem o data URL da imagem.
 * O snapshot armazenado permanece imutável e a assinatura continua sendo
 * apresentada pelo campo signature_image_data.
 */
export function contractTextForPlainDisplay(renderedText: string | null | undefined): string {
  return String(renderedText || '')
    .replace(/\n*<section data-contract-signature[\s\S]*?<\/section>/g, '')
    .trimEnd();
}

export function formatCurrencyBRL(cents: number): string {
  const safeCents = Number.isFinite(cents) ? cents : 0;
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(safeCents / 100);
}

/**
 * Formata a vigência em texto claro (ex: 12 -> "12 meses", "annual" -> "12 meses", 24 -> "24 meses").
 */
export function formatVigencia(monthsOrCycle: number | string): string {
  if (typeof monthsOrCycle === 'number') {
    return `${monthsOrCycle} meses`;
  }

  const str = String(monthsOrCycle).trim().toLowerCase();
  if (str === 'annual' || str === '12' || str === 'anual') {
    return '12 meses';
  }
  if (str === 'biennial' || str === '24' || str === 'bienal') {
    return '24 meses';
  }

  const num = parseInt(str, 10);
  if (!isNaN(num) && num > 0) {
    return `${num} meses`;
  }

  return monthsOrCycle || '12 meses';
}

/** O plano é o Acácia? (código canônico "acacia"/"ouro"/"ouro_founder"/"acacia_pedra_fundamental" ou o nome do plano). */
export function isAcaciaPlan(planCode?: string | null, planName?: string | null): boolean {
  const code = String(planCode ?? '').trim().toLowerCase();
  const name = String(planName ?? '').trim().toLowerCase();
  return (
    code.startsWith('acacia') || code.startsWith('acácia') || code === 'ouro' || code === 'gold' || code === 'ouro_founder' || code.includes('pedra') ||
    name.includes('acacia') || name.includes('acácia') || name.includes('ouro') || name.includes('pedra fundamental')
  );
}

/**
 * Formata o prazo de vigência por extenso para utilização em cláusulas contratuais
 * (ex: "vigorará durante o período de um ano corrente da contratação").
 *
 * REGRA: "dois anos correntes" SOMENTE quando
 *   (a) o plano é o Acácia COM Pedra Fundamental; ou
 *   (b) o cliente escolheu pagar por 2 anos o plano escolhido (ciclo bienal / 24 meses), qualquer que seja o plano.
 * Em qualquer outro caso, "um ano corrente". O reconhecimento "Pedra Fundamental" da EMPRESA não estende o prazo de um plano que não é o Acácia
 * (Esquadro e Compasso ficam em um ano, salvo se o cliente escolheu o ciclo bienal).
 *
 * Compatibilidade: sem nenhuma informação do plano (nem código nem nome), vale o sinal "Pedra Fundamental" recebido.
 */
export function formatPrazoVigenciaExtenso(
  monthsOrCycle?: number | string | null,
  isPedraFundamental?: boolean,
  planName?: string | null,
  planCode?: string | null
): string {
  const numericMonths = typeof monthsOrCycle === 'number'
    ? monthsOrCycle
    : /^\d+$/.test(String(monthsOrCycle ?? '').trim())
      ? Number(String(monthsOrCycle).trim())
      : null;

  if (numericMonths && numericMonths > 0) {
    if (numericMonths === 12) return 'um ano corrente';
    if (numericMonths === 24) return 'dois anos correntes';
    return `${numericMonths} (${numericMonths === 1 ? 'um' : numericMonths}) meses correntes`;
  }

  const planStr = String(planName ?? '').toLowerCase();
  const hasPedra = Boolean(
    isPedraFundamental ||
    planStr.includes('pedra fundamental') ||
    (planStr.includes('acacia') && planStr.includes('pedra')) ||
    (planStr.includes('acácia') && planStr.includes('pedra'))
  );
  const planKnown = Boolean(planStr.trim() || String(planCode ?? '').trim());

  if (hasPedra && (!planKnown || isAcaciaPlan(planCode, planName))) {
    return 'dois anos correntes';
  }
  const str = String(monthsOrCycle ?? '').trim().toLowerCase();
  if (
    str === 'biennial' ||
    str === '24' ||
    str === 'bienal' ||
    str === '24 meses' ||
    str.includes('2 ano') ||
    str.includes('dois ano')
  ) {
    return 'dois anos correntes';
  }
  return 'um ano corrente';
}

/**
 * Retorna o texto controlado para o selo de Pedra Fundamental ou string vazia se não aplicável.
 */
export function formatSeloPedraFundamental(isPedraFundamental: boolean): string {
  if (!isPedraFundamental) {
    return '';
  }
  return '- **Reconhecimento Especial:** Empresa Fundadora — Pedra Fundamental';
}

/**
 * Formata a data de emissão para exibição no contrato (ex: "01/10/2026").
 */
export function formatDataEmissao(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

/**
 * Formata a data de início da vigência contratual.
 * Aceita string no formato ISO ("YYYY-MM-DD") ou um objeto Date.
 * Quando não fornecida, retorna "a contar da data de assinatura".
 */
export function formatDataInicioVigencia(startDate?: string | Date | null): string {
  if (!startDate) {
    return 'a contar da data de assinatura';
  }
  const d = typeof startDate === 'string' ? new Date(`${startDate}T12:00:00`) : startDate;
  if (isNaN(d.getTime())) {
    return 'a contar da data de assinatura';
  }
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

/**
 * Formata a forma de pagamento para exibição formal no contrato.
 */
export function formatPaymentMethodContrato(method?: string | null): string {
  const m = String(method || '').trim().toLowerCase();
  switch (m) {
    case 'avista':
      return 'À vista';
    case 'parcelado':
      return 'Parcelado';
    case 'permuta_100':
      return 'Permuta 100% (Contrapartida de Bens/Serviços)';
    case 'permuta_50':
      return 'Permuta 50% + Saldo Faturado';
    case 'parceria':
      return 'Parceria Institucional / Cortesia Fraterna';
    default:
      return method || 'À vista';
  }
}
