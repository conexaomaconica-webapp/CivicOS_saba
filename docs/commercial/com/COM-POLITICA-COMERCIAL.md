# COM — Política comercial e financeira | MINUTA DE SIMULAÇÃO

**Fonte:** Conexao_Maconica_Politica_Comercial_Revisada.pdf, pp. 1–7.  
**Diretriz D10:** nenhuma regra financeira nova terá efeito real até aprovação expressa dos sócios. Preservar regras e compromissos vigentes do sistema. Este documento não aprova alteração societária, comissão, contrato ou lançamento.

## 1. Parâmetros propostos (não aprovados)
Fundo financeiro/comercial 15% do recebimento elegível; comissão ordinária máxima 10 pontos percentuais; reserva mínima 5%; parcela não usada na comissão permanece na reserva (reserva = fundo − comissão). Exceções devem ser autorizadas e não reduzir reserva inadvertidamente.

| Cenário | Beneficiários (%) | Reserva ilustrativa (%) |
|---|---|---:|
| A Venda direta individual | vendedor 10 | 5 |
| B Contato qualificado + fechamento | prospecção 5, fechamento 5 | 5 |
| C Venda compartilhada | dois participantes 5 + 5 | 5 |
| D Indicação convertida | indicador 2, vendedor 8 | 5 |
| E Venda espontânea sem atuação | 0 | 15 |
| Representante independente | vendedor 10 | 5 |
| Gestor venda própria | gestor 10 | 5 |
| Representante vinculado | vendedor 7, gestor 3 | 5 |
| Gestor venda indicada | gestor 8, indicador 2 | 5 |
| Representante regional com indicação | vendedor 5, gestor 3, indicador 2 | 5 |
| Indicação isolada excepcional | indicador 2 | 13 |
| Renovação direta acompanhada | 5 | 10 |
| Renovação local compartilhada | 2,5 + 2,5 | 10 |
| Renovação regional | representante 3, gestor 2 | 10 |
| Renovação espontânea | 0 | 15 |
| Upgrade com atuação | 10 sobre adicional recebido | 5 sobre adicional |

Indicação antiga não gera comissão de renovação automática; direitos contratados devem ser preservados. Cenários não cumulativos por padrão; identificar participantes distintos, impedir dupla contagem e resolver conflito antes de repasse. Definir critério para coincidir papéis e exceções antes da publicação. Proteção não é direito financeiro automático, autorização de venda não implica comissão. Tratar perda de proteção conforme acordos e política vigente.

## 2. Base e apuração propostas
Base sugerida: valor efetivamente pago/liquidado após descontos, antes de taxas e impostos, tratados separadamente como despesas. PIX/boleto confirmados pela fonte oficial; parcelas proporcionais ao recebido; cartões e antecipações segundo condições pactuadas, sem contar duas vezes. Valores não recebidos não geram apuração; reembolsos/chargebacks/estornos por eventos compensatórios vinculados ao recebimento original, sem apagar histórico. Apuração mensal e repasse até dia 10 seguinte são parâmetros em minuta; definir calendário, fuso, feriados e regras legais/contratuais antes de ativar.

## 3. Motor versionado
Separar política rascunho/simulação/aprovada/programada/ativa/encerrada com vigência, escopo, revisão, aprovadores, registro de aprovação e trilha auditável. Somente autoridade específica publica após aprovação societária; impedir sobreposição ambígua de versões. Em contratação elegível, snapshot imutável da versão das regras, base, percentuais, beneficiários, operação, território, moeda, data de referência. Apurar sobre eventos confirmados contra snapshot, não recalcular com política nova. Renovações/upgrades têm operação e snapshot próprios, respeitando direitos anteriores. Ajustes auditados, não edição de histórico.
Usar inteiros em unidades monetárias mínimas ou numeric exato, percentuais em pontos-base/decimal exato, regra explícita de arredondamento e distribuição de centavos por moeda. Validar limites/consistência; usar identificadores únicos de pagamento/evento/recebimento e beneficiário/alocação; transações e idempotência; estorno parcial não excede original. Simulação em namespace/store separado, sem webhook/pagamento/ledger/comissão real, UI com marcação clara e flags server-side. Não executar triggers financeiros reais a partir de dados simulados.

## 4. Fluxo financeiro futuro
Comissão prevista → apurada → em conferência → liberada → paga; divergência contestada/bloqueada, cancelada ou ajuste compensatório. Aprovação financeira por perfil separado, comprovante, conciliação, lote de pagamento e antirrepetição. Sem split/transferência automática até gate e autorização próprios. Fechamento mensal auditável por moeda e território; decomposição receitas, comissões, reserva, despesas, remuneração operacional e resultado distribuível. Fechamento aprovado não editável diretamente; reabertura/ajuste mediante fluxo controlado.

Participações nos resultados informadas no acordo original: Eduardo 20%, Henrique 40%, Douglas 40%. Separadamente, remuneração de Eduardo de 20% pelo cadastro de empresas: base e incidência em renovação/upgrade pendentes. Exemplos hipotéticos: em R$1.000 recebidos com 20% cadastro, 10% comercial, 5% reserva e 10% despesas, resultado R$550 antes de rateio (R$110/R$220/R$220). Não interpretar participação nos resultados como percentual societário legal comprovado; não alterar acordo.

Expansão: 2% por 12 meses somente cenário de simulação, eventualmente adicional fora do fundo (total comprometido 17% em venda com 10% comissão + 5% reserva), ou alternativa a negociar. Nenhuma remuneração automática por atribuição de território, nem retirada da reserva sem aprovação.

## 5. Decisões bloqueadoras de ativação
- Aprovação documental dos cenários, fundo e reserva; política de exceções e sustentabilidade. Base/forma de cálculo, liquidação, taxas, impostos, arredondamento, reversão e pagamento.
- Ratificar 20% operacional, incidência em renovação/upgrade, documentação contábil e eventual remuneração tecnológica.
- Definir remuneração por expansão, beneficiários, duração, fonte, metas, acumulação, exceções.
- Definir autoridade de aprovação/segregação de funções, tratamento dos vínculos atuais e da carteira histórica, validação jurídica e contábil.
- Reavaliar após 90 dias com dados reais, quando a política tiver sido aprovada e ativada.

## 6. Testes futuros
Cada regra da tabela com base R$1.000; parcelas parciais, centavos, descontos, multi-moeda, arredondamento total, duplicação de eventos, reprocessamento, antecipação, estorno parcial e total, política alterada com snapshot anterior, cenário espontâneo, múltiplos papéis, conflito, aprovação, acesso indevido, simulação sem efeito real. Conciliação e invariantes entre recebido, alocado, estornado e pago; testes de produção só por gate próprio.
