# Autorização das RPCs de aprovação

O candidato parte de b4cc419 e mantém o escopo em duas RPCs. Os SQLs estão fora de supabase/migrations para revisão e numeração posterior.

- expandir.sql cria assinaturas de três parâmetros restritas à service_role. A Server Action do Dossiê obtém o ator e o tenant pelo contexto administrativo verificado. As funções recebem esse contexto do servidor e confirmam no banco o perfil ativo, o vínculo administrativo vigente e o tenant da empresa.
- Durante a expansão, o leitor de um parâmetro obtém o ator do JWT e usa a mesma verificação. A escrita antiga fica revogada nessa fase. O Web atual usa uma Server Action diferente para aprovar e publicar. Nenhuma chamada produtiva da assinatura antiga de escrita foi encontrada no repositório. Confirmar consumidores externos antes de autorizar o corte.
- A política proposta permite master ativo global ou vínculo administrativo local válido. Conferir profiles, papéis e aprovações oficiais. Perfis legados que dependem apenas de uma role textual de plataforma exigem revisão antes do rollout. A leitura dos logs no Dossiê exige papel local de auditoria vigente ou master ativo, limita aos logs da empresa e do próprio tenant e exclui logs globais desse DTO.
- A assinatura nova de publicação preserva a validação de vínculo, contrato e pagamento usando as fontes vigentes. A atualização e a auditoria ficam na mesma transação. O Web não passa a usar a nova assinatura de escrita nesta entrega. Existe um caminho administrativo separado que publica por Server Action. Sua segurança merece revisão própria antes de qualquer migração do fluxo.
- Após publicar e verificar o leitor Web, contrair.sql revoga a assinatura antiga de leitura. Em contingência, contingencia.sql reabre somente o wrapper de leitura já protegido. A função antiga de escrita permanece restrita. Nunca restaurar as definições de 092.

## Evidência
- verify.mjs usa PostgreSQL descartável (PGlite) e as roles anon, authenticated e service_role. Valida escopo, grants, revogação, expiração, isolamento dos logs, atomicidade e contingência.
- verify-auth.mjs e o workflow executam a etapa adicional via Supabase Auth e PostgREST, apenas em loopback. A branch tem proteção de deploy Vercel na raiz e em apps/web.
- auditoria-oficial.sql é exclusivamente leitura. Conferir o catálogo antes de numerar/aplicar. A fixture do teste não substitui a verificação das dependências e dos consumidores oficiais.
