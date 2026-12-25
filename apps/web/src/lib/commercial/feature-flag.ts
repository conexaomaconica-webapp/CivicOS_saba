/**
 * Chave de ativação do Módulo Comercial Nacional (camada de aplicação).
 * Desativada por padrão. A ativação REAL exige também commercial_settings.module_enabled = true no banco
 * para o tenant (camada de dados): as duas chaves precisam estar ligadas.
 */
export function isCommercialModuleEnvEnabled(): boolean {
  return process.env.FEATURE_COMMERCIAL_MODULE_ENABLED === 'true';
}

/** Rotas da área do representante (login obrigatório; 404 quando o módulo está desativado). */
export function isRepresentativePath(pathname: string): boolean {
  return pathname === '/representante' || pathname.startsWith('/representante/');
}

/** Rotas da equipe comercial (fora de /admin: acesso por permissão comercial, nunca por papel de admin). */
export function isCommercialStaffPath(pathname: string): boolean {
  return pathname === '/comercial' || pathname.startsWith('/comercial/');
}

/** Qualquer rota do módulo comercial protegida por login e pela chave de aplicação. */
export function isCommercialAreaPath(pathname: string): boolean {
  return isRepresentativePath(pathname) || isCommercialStaffPath(pathname);
}

/** COM-1: Fundação territorial comercial (OFF por padrão). */
export function isComTerritorialFoundationEnvEnabled(): boolean {
  return isCommercialModuleEnvEnabled() && process.env.FEATURE_COM_TERRITORIAL_FOUNDATION_ENABLED === 'true';
}

/** COM-2: Carteira compartilhada, importação e proteção 7/30d (OFF por padrão). */
export function isComCrmPortfolioEnvEnabled(): boolean {
  return isComTerritorialFoundationEnvEnabled() && process.env.FEATURE_COM_CRM_PORTFOLIO_ENABLED === 'true';
}

/** COM-6: Simulador de política comercial em sandbox isolado (OFF por padrão). */
export function isComPolicySimulatorEnvEnabled(): boolean {
  return isCommercialModuleEnvEnabled() && process.env.FEATURE_COM_POLICY_SIMULATOR_ENABLED === 'true';
}

/** COM-9: Ativação de mercados internacionais fora do Brasil (sempre OFF por padrão). */
export function isComInternationalEnabled(): boolean {
  return isComTerritorialFoundationEnvEnabled() && process.env.FEATURE_COM_INTERNATIONAL_ENABLED === 'true';
}
