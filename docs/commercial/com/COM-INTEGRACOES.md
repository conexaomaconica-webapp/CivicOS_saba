# COM — Integrações e fontes canônicas

## 1. Dependências a auditar, não recriar
| Dependência | Responsabilidade esperada | Estado |
|---|---|---|
| Gate 1C/1C.1 | Representantes, vínculos e atribuição automática | histórico de implementação/testes locais; verificar branch e publicação |
| Portal do Anunciante PORTAL-0..10 | Identidade/titularidade, empresa, análise, contrato, checkout, ativação | verificar código e fluxo reais |
| /anunciar e planos | Catálogo e entrada para contratação | integrar sem duplicar |
| /expansao | Captação de potenciais gestores/candidaturas | rastrear origem e revisar antes da ativação |
| Smart Import | Importação de assets/materiais | reusar componentes só se apropriado; não confundir com importador comercial |
| Gateway (Asaas no histórico) | Cobrança, confirmação e conciliação | verificar gateway e fontes atuais, sem testar produção |
| Notificações | Alertas e segmentação | reusar infraestrutura e preferências do projeto |
| Auth, RLS e tenant | Identidade e segurança | fonte canônica; verificar escopo real |

## 2. Contrato de integração conceitual
CRM negocia e gera proposta e referência de contratação. Referência individual (token opaco/seguro, expiração, escopo, validação no servidor) associa oportunidade e participantes à jornada oficial, sem prometer comissão. Não expor identificadores fiscais ou pessoais na URL. Validar titularidade e vínculo; código não concede direitos por si só; tratar reuso, concorrência, link expirado, solicitação espontânea e conflitos. Anunciante inicia/cumpre cadastro, verificação, análise, assinatura e checkout oficiais. CRM reflete estados reais; não cria checkout ou contrato em paralelo. Contrato/pagamento pendentes não transformam lead automaticamente em anunciante ativo. Venda concluída depende do estado de contratação/recebimento oficialmente definido; ativação separada se necessário. Registros já existentes devem continuar válidos.

Tabela conceitual de eventos (nomes finais após auditoria):
| Fonte autorizada | Evento | Consumidor |
|---|---|---|
| CRM | proposta aceita, referência validada | onboarding existente |
| onboarding | cadastro submetido, análise aprovada/reprovada | CRM |
| contrato | enviado, assinado, expirado/cancelado | CRM |
| financeiro/gateway | pagamento pendente, liquidado, ajuste/estorno | CRM e futuramente apuração |
| ativação | ativo/inativo/vencimento | carteira/renovações |
| expansão | candidatura, vínculo aprovado/revogado | CRM territorial e rede |
| jobs comerciais | vencimento reserva/proteção, retorno | disponibilidade/notificações |

Consumir eventos persistidos/autorizados com correlação tenant, opportunity, advertiser/business, contract, receivable/payment, event ID e timestamps. Validar origem/assinatura de eventos conforme padrão existente, não confiar em retorno de navegador nem webhook não verificado. Idempotência por fonte e event ID, evitar repetição por polling/webhook; fora de ordem não regride status indevidamente. Processar transacionalmente e reconsultar fonte na divergência. Prever retry limitado, quarentena, conciliação e trilha de ajustes. Se sistema usar outra arquitetura, justificar adaptação; não criar bus duplicado.

## 3. Controle operacional
Feature flags separadas para CRM, expansão/painel, simulação e cálculo real, respeitando mecanismo existente; novas funções off por padrão até homologação. Desligamento não elimina histórico nem silencia obrigação contratada. Não vazar flag server como autorização. Usar agenda/alertas segmentados apenas para destinatários elegíveis; mapear eventos, dedup por destinatário e evento, opt-out/canal quando aplicável. Sem envio a usuários comuns. Renovação: antecedências sugeridas de 90/60/30/15/7 dias, parametrizáveis e não aprovadas como regras fixas; preservar dados contratuais e criar oportunidade de renovação por regra única.

## 4. Aceite
Fluxo end-to-end local/sandbox sem alterar dados reais. Uma oportunidade → um vínculo de contratação válido; rejeitar token inválido ou outro escopo; comportamento consistente com contratos existentes. Pagamentos duplicados/fora de ordem, checkout pendente, falha, inadimplência e estorno; CRM sem confirmação manual indevida; simulação isolada. Confirmação canônica e rastreabilidade. Testar disabilitação de features, compatibilidade com web/apps e regressões do Portal; nenhum deploy nesta auditoria.
