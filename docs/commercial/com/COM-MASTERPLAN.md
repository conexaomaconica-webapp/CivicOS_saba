# Conexão Maçônica — Gestão Comercial | Masterplan

**Versão:** 1.0 • 25/12/2026  
**Status:** diretrizes operacionais validadas por Eduardo; COM-0 autorizado para auditoria; implementação funcional sujeita a gates. Política financeira em minuta, exclusivamente simulação até aprovação dos sócios.

## 1. Objetivo e contexto
Centralizar o ciclo de prospecção, negociação, contratação, carteira, renovação, desenvolvimento territorial e acompanhamento financeiro da Conexão Maçônica, aproveitando o módulo de representantes já iniciado e integrando o Portal do Anunciante e /expansao. A primeira entrega operacional resolve a necessidade imediata dos três sócios de importar listas, organizar visitas e evitar disputas por empresas. Não aguardar o financeiro nem a operação fora do Brasil para disponibilizar essa entrega após homologação.

## 2. Baseline de decisões (validadas nesta conversa)
| ID | Diretriz | Estado |
|---|---|---|
| D01 | Carteira de empresas compartilhada entre Eduardo, Henrique e Douglas | Validada |
| D02 | Reserva para realizar visita: 7 dias | Validada |
| D03 | Proteção após primeiro contato qualificado: 30 dias | Validada |
| D04 | Liberação automática por vencimento sem evolução | Validada |
| D05 | Registrar visita de outro sócio com auditoria | Validada |
| D06 | Contatos anteriores: janela de 30 dias após aprovação, mediante validação | Validada; marco temporal a confirmar |
| D07 | Preparar arquitetura internacional desde já | Validada |
| D08 | Exclusividade territorial opcional e condicionada a metas | Validada |
| D09 | Preparar remuneração por expansão e decidir posteriormente | Validada; nenhuma remuneração ativada |
| D10 | Desenvolver política financeira/comercial em simulação até aprovação | Validada |

A validação acima não equivale a aprovação societária dos percentuais, direitos retroativos ou titularidade territorial. O início da janela D06 requer data de aprovação registrada e validação individual dos contatos. Não inventar data de aprovação dos sócios.

## 3. Áreas do produto
- Gestão Comercial: dashboard, importação, carteira, funil, atividades, agenda, proteção, propostas, negociações, renovação.
- Expansão Territorial: funil de expansão, candidaturas, contatos estratégicos, territórios e implantação.
- Rede Comercial: gestores opcionais por nível, representantes, vínculos, equipes, convites, metas, materiais.
- Portal Comercial web responsivo: acesso por usuário/vínculo/território; reutilizar o módulo existente. Não criar aplicativo separado nesta primeira entrega.
- Integração com Portal do Anunciante: aproveitar onboarding, titularidade, contrato, checkout, recebimentos e ativação já existentes.
- Políticas Comerciais: versões, simulações, beneficiários, snapshots, critérios de cálculo e aprovação.
- Financeiro e societário: recebimentos, comissões, ajustes, despesas, reserva, remuneração operacional, fechamento e distribuição, em gates próprios.

## 4. Princípios de arquitetura
Uma fonte canônica para identidade, empresas, contratos, pagamentos e vínculos; lead não é anunciante. Separar tenant, território e papel, sem pressupor que países sejam tenants. Modelagem preliminar somente no COM-0; nomes de tabelas/rotas/flags não são contratos de código. Reaproveitar identidade oficial da Conexão, superfícies neutras, ícones profissionais, sem emojis na UI. Interface mobile-first, acessibilidade, estados vazios, erros e permissões explícitas.

Entidades conceituais a confrontar com o repositório: territory e territory_membership; commercial_actor e assignment; prospect/business_identity, opportunity, activity, reservation/protection, import_batch/import_row, proposal, expansion_case/candidate, policy/version/rule, allocation_snapshot, commission_event, payout, ledger, closing. Não criar automaticamente essas tabelas. Vínculos polimórficos devem conservar integridade referencial e isolamento.

## 5. Prioridades
P0: COM-0 a COM-3; importar, deduplicar, distribuir e registrar visitas; proteção 7/30 dias e reabertura; registrar negociações de expansão atuais. P1: integração com contratação e Portal Comercial; novas políticas em sandbox de simulação. P2: apuração/repasses e gestão financeira somente após aprovação. Preparar internacionalização desde a fundação, ativar países individualmente após gate específico.

## 6. Fontes e rastreabilidade
- Decisões D01–D10 desta conversa de 25/12/2026.
- Conexao_Maconica_Politica_Comercial_Revisada.pdf, pp. 1–7, minuta; suas propostas não aprovadas não viram regras efetivas.
- Histórico reportado (não auditado): docs/commercial/GATE-1C-HOMOLOGACAO.md e GATE-1C1-PLANO-ATRIBUICAO-AUTOMATICA.md; implementação local do 1C.1 com verificações pendentes no último relato. Portal do Anunciante PORTAL-0..10, /expansao e Smart Import são dependências a investigar.
- Documentação e evidências reais do repositório prevalecem para fatos técnicos; conflitos de negócio devem ser levados a Eduardo.

## 7. Leitura obrigatória
COM-0-AUDITORIA.md; COM-REGRAS-PROSPECCAO.md; COM-EXPANSAO-TERRITORIAL.md; COM-POLITICA-COMERCIAL.md; COM-PERMISSOES.md; COM-INTEGRACOES.md; COM-ROADMAP-GATES.md. Entrypoint: COM-0-PROMPT-AGENTE.md.
