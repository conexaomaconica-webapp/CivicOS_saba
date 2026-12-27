# COM-MVP-05.1 — Compatibilidade e fechamento do piloto CRM

Data: 27/12/2026. Base: snapshot COM-MVP-05.1-CODIGO.zip fornecido por Eduardo, migrations 001–289 disponíveis. O hash do HEAD original, o status do Git e as branches remotas não vieram no ZIP. A numeração 290 é candidata, não confirmada em branches externas. O patch do Antigravity contém somente uma linha em branco no guia 04.1; não há correção de código nele. Essa linha alheia foi preservada fora do patch.

## Achados comprovados no snapshot

| Achado | Evidência e correção |
|---|---|
| commercial_leads.segment inexiste | Consulta no painel COM-2F; migration candidata adiciona campo text nullable e importador persiste. |
| source e dedupe_key obrigatórios | DDL real 229: source aceita representative/signup_invite/landing_page/admin; chave não vazia e índice único parcial de leads ativos. Usar admin; reutilizar HMAC legado para documento/email; fallback HMAC por arquivo/aba/linha, não fundir por nome. |
| businesses.city não é fonte canônica | Migrations 007 e 160: endereços em business_locations. Leitura por relação fk_bus_loc_business(city); cnpj_cpf (136) e cnpj legados. Paginação e erros explícitos. |
| Importação sem autoria/vínculo territorial | Importação escolhe sede compartilhada única, rejeita território não autorizado. RPC grava created_by e deriva território e tenant do lote. |
| Lead e linha de lote gravados em chamadas separadas | Nova RPC SECURITY INVOKER, EXECUTE só service_role. Inserções atômicas; conflito de chave vira revisão, não fusão. Falhas de linhas/lote não são silenciosamente tratadas como sucesso. |
| Confirmação transformava pendentes/duplicadas em ignoradas | Mantém decisão não-new, apenas lead novo desmarcado é ignorado. Revisão de visita reservada a lead identificado; demais dados em normalized_payload. |
| Permissões inexistentes e Server Actions sem autorização adequada | Piloto restrito: master efetivo + vínculo hq_partner vigente + sede compartilhada ativa + módulo no banco e flags ON. Mesmo controle nas quatro páginas e ações COM-2A..2F. Não amplia grants legados; sócios não-master permanecem pendentes. |
| Status legados divergentes da UI | Mapear contacted/qualified para primeiro contato, proposal para proposta, expired para suspensa; não expandir constraint ou presumir etapas. |
| Carteira desconsiderava estado de proteção | Considera estado/prazo armazenados, sem criar proteção nova. Inclui segmento na consulta, busca e exportação; detalhes de endereço e contatos na ficha. |
| Datas históricas | Corrige leitura de visitDate/visitorName, recusa datas inválidas/ausentes e identificação não confirmada, sem data presumida. D06 não ativada. |

## Matriz de importação (25 campos)

| Campo de origem | Destino operacional | Observação |
|---|---|---|
| company_name | commercial_leads.company_name | Obrigatório; fallback legal/trade |
| legal_name | commercial_leads.legal_name | Nullable |
| trade_name | commercial_leads.trade_name | Nullable |
| contact_name | commercial_leads.contact_name | Nullable |
| tax_id | commercial_leads.tax_id_normalized | BR 11/14 dígitos; raw no histórico; não comprova validade fiscal |
| tax_id_type | commercial_leads.tax_id_type | Opcional |
| country_code | commercial_leads.country_code | Piloto BR |
| admin_division | commercial_leads.state | Opcional |
| city | commercial_leads.city | Opcional |
| neighborhood | commercial_leads.neighborhood | Nullable |
| address | commercial_leads.address | Nullable, não altera businesses |
| postal_code | commercial_leads.postal_code | Nullable, mantém zeros |
| phone | commercial_leads.contact_phone | Preferência telefone; fallback WhatsApp |
| whatsapp | commercial_leads.contact_whatsapp | Nullable separado |
| email | commercial_leads.contact_email | Normalizado |
| segment | commercial_leads.segment | Nullable |
| website | commercial_leads.website | Nullable, texto na ficha |
| social_links | commercial_leads.social_links | Nullable, texto na ficha |
| prospector_name | normalized_payload.prospectorName | Não vincula pessoa por nome automaticamente |
| visitor_name | normalized_payload.visitorName | Evidência, não gera direito |
| visit_date | normalized_payload.visitDate | Evidência, validação explícita |
| contact_outcome | normalized_payload.contactOutcome | Evidência |
| commercial_status | normalized_payload.commercialStatus | Não promove venda, importação inicia new |
| notes | commercial_leads.notes | Nullable |
| source_origin | normalized_payload.sourceOrigin, lote.source_origin | Origem declarada; source canônico admin |

Os 25 campos permanecem no normalized_payload. Nove campos comerciais opcionais acrescidos a commercial_leads. Cadastro público, businesses, contratos, pagamentos, comissões, reserva legada de 60 dias e políticas de 7/30 dias não são alterados.

## Testes

Executado neste ambiente:
- Leitura/comparação estática das migrations e código do recorte.
- 14 asserções de domínio em Node: HMAC compatível, fonte/status, campos preservados, filiais com chaves distintas, fallback estável, internacional bloqueado, mapeamento legado.
- Sintaxe de 13 arquivos TypeScript modificados/adicionados via stripTypeScriptTypes + VM Module. Não é typecheck nem teste TSX.
- Testes preparados: com-mvp-05-1-real-import-schema.test.ts aplica DDL de commercial_leads da migration 229 (constraints e índice), 282, 283 e candidata 290 no PGlite; FK targets não relacionados são fixtures; verifica ACL, atomicidade, duplicidade, cross-tenant, rollback não destrutivo e reaplicação.
- com-mvp-05-1-pilot-access.test.ts: mock do guard permite master/hq vigente, bloqueia representante, master sem vínculo, expirado, sede inativa e módulo desligado.

NÃO executado aqui: Vitest/PGlite, typecheck, build Next, teste visual, SQL de produção, checks GitHub, deploy. ZIP parcial não contém monorepo completo, lockfile/dependências instaladas nem código de todos os imports. Não tratar os testes preparados como aprovados.

## Restrições e pendências antes de expansão

- Piloto deliberadamente exige master e hq_partner ativo; não elevar Henrique/Douglas a Master. A matriz granular territorial precisa ser implementada/validada antes de liberá-los.
- Revisão de extensão legada faz update e chamada RPC separadamente; precisa de transação antes de aprovação por terceiros em uso amplo. Conta inicial não pode aprovar solicitação própria.
- is_commercial_territory_central_admin de 282 e territorial-service ainda referenciam permissões inexistentes; não ampliar grants/RLS legados neste patch. Revisar antes de liberar usuários não-Master e comprovar isolamento com contas reais.
- Reservas e atribuições baseiam-se no modelo representative_id legado; vínculo hq_partner sem representative_id permite piloto via Master, mas atribuição operacional por usuário/sócio, exclusividade e proteção individual concorrente exigem homologação antes de liberar os demais.
- Indicadores/paginação/exportação COM-2B/2F têm limites existentes; não usar como apuração financeira ou métricas completas da carteira nacional. Funil completo de oito etapas não pode ser inferido do status legado.
- Fila multi-arquivo, reprocessamento e UI para identificação explícita do visitante histórico continuam pendentes. Não validar visita histórica por atribuição presumida; D06 OFF.
- Lotes parcialmente falhos exigem inspeção de histórico antes de retry; RPC garante atomicidade por linha, não por lote inteiro. Deduplicação sem documentos/email conservadora, não garante unicidade global por nome.
- Rollback: desabilitar CRM flag e redeploy; se necessário retirar apenas RPC nova (rollback da candidata 290), preservando colunas/dados já importados. Não inativar todos os vínculos/políticas nem reativar versão incompatível.

Parecer: GO para aplicação do patch local e testes no repositório completo; NO-GO para SQL remoto, push, deploy ou reabrir CRM até testes, verificação de numeração e aprovação. Sem acesso de escrita à infraestrutura remota nesta entrega.
