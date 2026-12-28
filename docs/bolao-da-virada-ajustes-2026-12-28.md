# Bolão — ajustes de 28/12/2026 (encerramento, retorno e Bolão 2)

Base: `BOLAO-AJUSTES-CONSOLIDADOS-E-ENCERRAMENTO.md`.

## Causas encontradas

- A página mandava guardar um código de acesso, mas não tinha campo para usá-lo.
- Nada ficava salvo no navegador: quem voltava caía no formulário de nova compra.
- A busca por CPF exibia um código interno que a consulta por código recusava.
- Não havia separação entre bolões: não era possível vender além das 100 cotas.

## O que mudou

- "Continuar minha participação", link privado (`#acesso=`), campo de código e "Adquirir mais cotas".
- Popup e aviso de encerramento, com prévia no admin; preferência de som persistida.
- Bolão 1 / Bolão 2: capacidade, destino das novas compras, grupo de WhatsApp e marca de recibos emitidos por bolão.
- Transferência total ou parcial pelo admin, com aceite registrado, atômica e sem repetição.
- Prazo individual do Pix configurável (vazio = só o encerramento geral).
- Aviso público de Bolão 1 finalizado e novas cotas no Bolão 2.

## Migrations (incrementais)

- `291_bolao_closing_deadline_guard.sql`: recusa solicitação após o prazo.
- `292_bolao_pools_allocations_transfers.sql`: bolões, alocações, transferências, vagas e prazo do Pix.
  Vincula as solicitações existentes ao Bolão 1; não altera status, valores nem o estado da campanha.

Ocupam vaga: confirmadas, recibos disponíveis, em conferência, divergentes e aguardando pagamento não expirado.

Aplicar no projeto de produção (`rwvztwsjcjljphqttiws`), 291 e depois 292. Sem elas a página segue como bolão único.

## Para abrir o Bolão 2

1. Admin → cartão do Bolão 2: capacidade validada pela lotérica e link do WhatsApp.
2. Configuração da campanha: novo prazo de encerramento e, se desejado, prazo do Pix.
3. Mudar o estado da campanha para "Aberta".

## Pendências

- Diagnóstico das 5 cotas pendentes e de duplicidades: não realizado (sem acesso de leitura ao banco).
- Aceite da transferência é registrado pelo admin; não há tela de aceite para o participante.
- CPF + 4 dígitos do WhatsApp ainda abre a solicitação e o comprovante (contraria o item 3 da especificação).
- Criar Bolão 3 pela interface e registrar/distribuir recibos por bolão.
- Sem verificação visual em navegador.
