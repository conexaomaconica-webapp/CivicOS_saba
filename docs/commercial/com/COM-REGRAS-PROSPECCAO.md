# COM — Regras de prospecção, importação e visitas

## 1. Carteira e funil
Carteira compartilhada entre os três sócios (D01), dentro do escopo autorizado. Prospect é candidato a anunciante, não cria usuário ou empresa pública. Uma identidade empresarial canônica pode ter histórico de múltiplas oportunidades em ciclos distintos; evitar duas oportunidades ativas conflitantes no mesmo escopo sem justificativa.

Etapas: empresa identificada → primeiro contato → apresentação realizada → proposta enviada → em negociação → contrato enviado → aguardando pagamento → venda concluída. Resultados suplementares: perdida (motivo), suspensa, sem interesse, reaberta. A disponibilidade comercial é dimensão separada da etapa: livre, atribuída (planejamento), reservada, protegida, bloqueada por contratação/conflito, indisponível por anúncio ativo. Não confundir agendamento com proteção nem perda de proteção com exclusão de histórico.

## 2. Importação XLSX/CSV
- Aceitar múltiplos lotes e abas; detectar cabeçalhos e permitir mapeamento manual, prévia, validação e seleção de registros. Colunas: empresa (mínimo), empresário, identificação fiscal, telefone/WhatsApp, endereço, bairro, cidade, divisão administrativa, país, segmento, responsável, data/resultado de visita, observações e origem.
- Validar formatos, tamanho e quantidade por limites a definir após auditoria. Suportar codificação/separadores CSV, campos textuais com zeros iniciais, datas ambíguas em revisão; nunca executar macros/fórmulas. Defender contra arquivo malicioso, ZIP bomb, injeção CSV em exportações, travamento e dados excessivos. Tolerar linhas inválidas sem perda silenciosa.
- Identidade: país + tipo de documento + identificador normalizado quando válido, respeitando filiais e entidades existentes. Telefone/nome/cidade/endereço como sinais de correspondência, não mesclar automaticamente com base em sinal fraco. Comparar prospect, oportunidades e anunciantes autorizados. Duplicata forte reutiliza identidade; divergência encaminha revisão manual. Não expor dados de outras regiões.
- Registrar lote, linha, origem, autor, checksum/idempotency key e decisão de cada linha; reimportação não duplica nem sobrescreve história/atribuição/proteção. Prévia não grava registros comerciais. Confirmar importação com revalidação transacional, tratar concorrência; relatório de novos, associados, ignorados, pendentes e inválidos. Permitir reprocessar falhas de forma idempotente. Sem exclusão em massa por rollback se já houver atividade.
- Importação histórica não gera proteção automaticamente. Revisar responsável, data e comprovação da visita; desconhecido permanece não atribuído. Não inventar contatos ou datas.

## 3. Atribuição, atividades e agenda
Atribuir em lote ou individualmente, assumir oportunidade livre, planejar visita, solicitar atuação compartilhada, transferir com registro. Autoria da ação, responsável pela prospecção, responsável pelo fechamento e participantes são atributos distintos. Usuário atual é padrão; registro em nome de outro sócio permitido (D05) apenas a autorizados com trilha: ator, pessoa creditada, horário real da atividade, horário do registro, motivo, alterações e antes/depois. Corrigir histórico por evento de ajuste, sem apagar a trilha.

Tipos: visita presencial, ligação, WhatsApp e reunião online. Registrar resultado, apresentação, interesse, proposta, observações, evidência quando pertinente e retorno agendado; sem exigir upload de dados pessoais excessivos. Distinção entre empresário ausente, contato não qualificado, contato qualificado, evolução comprovada, desinteresse e negociação. Visitas vencidas/realizadas/não realizadas; agenda diária/semanal/mensal. Alertas sugeridos: 5 dias antes de vencimento (configurável, não aprovado como prazo fixo). Mapa/roteiro posterior, localização minimizada e confirmada pelo usuário. Indicadores por responsável/cidade/período; distinguir visitas de empresas únicas e conversão por coorte.

## 4. Máquina de disponibilidade
| Evento | Pré-condição | Efeito |
|---|---|---|
| Identificação/importação | Sem proteção anterior | Livre ou atribuída (sem exclusividade) |
| Reservar visita | Livre e autorizado | Reserva temporária de 7 dias (D02) |
| Visita sem contato qualificado | Reserva válida | Registrar tentativa, não iniciar 30 dias; liberação ao vencimento se sem evolução |
| Primeiro contato qualificado | Atribuição/participação válida | Proteção de 30 dias (D03) |
| Evolução comprovada | Proteção ativa | Novo prazo de 30 dias a partir de evolução validada; regras de prova e autoridade em COM-0 |
| Prorrogação excepcional | Negociação ativa, justificativa | Decisão autorizada/auditada; sem extensão arbitrária |
| Vencimento sem evolução | Sem bloqueio contratual válido | Disponível automaticamente (D04), histórico preservado |
| Compartilhar/transferir | Acordo/autorização | Preservar origem e registrar participantes; não gerar comissão automaticamente |
| Contratação | Validação na fonte oficial | Bloquear reatribuição automática indevida e sincronizar funil |
| Pagamento confirmado/ativação | Evento oficial conforme contrato | Atualizar venda/estado conforme fluxo existente, nunca via clique manual sem autoridade |

Um contato qualificado é apresentação efetiva de plataforma, planos ou proposta com data, pessoa e retorno registrado; convite genérico, observação ou mero vínculo pessoal não bastam. Definir eventos elegíveis de evolução, autoridade e evidência antes de implementação. Prazo deve ser calculado no servidor usando instante canônico; proposta técnica: 7/30 dias corridos, fuso do território para exibição; regra exata de corte deve ser explicitada no COM-0. Avaliar disponibilidade no momento de toda consulta/claim (mesmo se job atrasar); job idempotente para alertas e eventos de expiração. Concorrência: transação/lock e restrição única compatível com a identidade e escopo, verificação de estado no servidor; duas pessoas não assumem simultaneamente. Não liberar indevidamente contrato ativo, checkout/assinatura com vínculo válido, pagamento pendente em contratação válida, disputa ou direitos formalizados; prever timeout/revisão autorizado para não bloquear indefinidamente.

## 5. Transição de contatos anteriores (D06)
Importar e validar listas de Eduardo, Henrique e Douglas, indicar evidência histórica e responsável. Janela inicial de 30 dias a contar da aprovação formal registrada da política, não da data de upload ou implantação. Sem data e validação, registrar como histórico em revisão; não disparar proteção/comissão retroativa. Preservar acordos anteriores. Empresa apenas convidada ao lançamento não gera proteção. Disputas resolvidas por autorizados; atendimento ao cliente continua e repasse pode ficar bloqueado.

## 6. Casos de teste mínimos (para COM-2)
- XLSX/CSV inválido, coluna faltante, zeros iniciais, duas linhas fortes e falso positivo por nome; prévia não grava; reimportação e importações concorrentes sem duplicação.
- Empresa já anunciante e prospect existente; dedup sem sobrescrever história; acesso cruzado ocultado.
- Registro em nome de outro com ator distinto; usuário sem permissão rejeitado.
- Reserva sem visita até 7 dias, tentativa sem qualificação, proteção após contato de 30 dias, evolução elegível, observação genérica sem extensão, limites de data/fuso, job atrasado e repetido.
- Duas tentativas simultâneas de claim, conflito por identidade e transferência; garantia de um único titular efetivo.
- Expiração com checkout/contrato vigente, disputa e direitos preservados; liberação segura sem apagar registro.
- Contato anterior sem data de aprovação, validado com janela correta; sem comissão automática.
- Busca, paginação, filtros, agenda, registro móvel e acessibilidade por teclado.
