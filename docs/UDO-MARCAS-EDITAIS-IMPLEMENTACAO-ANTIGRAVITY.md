# Central de marcas institucionais e de editais

## Situação e objetivo

Instrução completa para implementar no repositório do portal/SaaS. O código do projeto não está disponível no ambiente em que este documento foi criado; esta entrega não é um patch instalado nem comprova funcionalidade implementada.

O usuário autorizou um módulo completo, reutilizável por outras quadrilhas, mesmo que algumas assinaturas não sejam usadas pela União de Ouro neste momento. Deve atender certificações, programas, financiadores e composições de marcas exigidas em instrumentos culturais. Deve integrar a página Patrocine e o portal sem limitar o uso a eles.

## Execução no repositório

Leia AGENTS.md, RTK.md, docs/STATUS.md e instruções aplicáveis. Examine branch, alterações locais, migrations, CMS, parceiros, mídia, captação, projetos, temporadas, permissões e resolução de organização por domínio. Preserve trabalho existente.

Escolha um identificador de etapa ainda livre após examinar docs/. Não reutilize UDO-PAT-001, associado ao módulo de parceiros. Execute a implementação, validação e documentação; não encerrar com apenas um plano. Respeite gates explícitos do repositório. Não aplicar migrations remotas nem publicar em produção por inferência.

## Resultado esperado

Uma central em que o administrador possa cadastrar marcas oficiais, registrar manuais, compor blocos segundo regras verificadas e escolher onde aparecem. Deve permitir:

- Certificação institucional sem financiamento.
- Assinatura de um projeto financiado por instrumento específico.
- Blocos sem rótulo e grupos com rótulos exigidos pelo instrumento.
- Logomarcas horizontais, verticais e assinaturas conjuntas indivisíveis.
- Versões e vigências diferentes, sem aplicar regras novas retroativamente a registros históricos.
- Manter marcas cadastradas e composições em rascunho sem exposição pública.

PNAB, Aldir Blanc e Cultura Viva não devem ser tratados como nomes intercambiáveis nem como um único perfil universal. Ponto/Pontão é uma condição de reconhecimento que deve ser modelada separadamente do programa e do financiamento. A assinatura do Ministério não pode ser ativada automaticamente por uma certificação.

## Administração

Rota sugerida: `/admin/portal/marcas-institucionais`, adaptável à navegação existente. Separar visualmente:

1. Marcas e arquivos.
2. Manuais e perfis de aplicação.
3. Certificações e instrumentos.
4. Composições.
5. Locais de exibição.
6. Prévia, revisão e publicação.

Disponibilizar busca, filtros por situação/projeto/programa, duplicação como rascunho e arquivamento. Não apagar definitivamente uma marca ou regra referenciada por publicação histórica.

## Cadastro de marcas

Campos: organização, nome, órgão/instituição, identificador opcional, tipo, variantes, texto alternativo, link oficial, observações e situação.

Arquivos por variante: horizontal, vertical, colorida, monocromática, negativa e assinatura conjunta quando fornecidas oficialmente. Guardar dimensões e proporção. Não inventar variantes nem recolorir automaticamente. Usar upload existente com validação de conteúdo e tamanho. SVG somente se o fluxo existente oferecer tratamento seguro; não inserir SVG enviado pelo usuário como HTML executável.

Uma assinatura conjunta fornecida em arquivo deve ser tratada como unidade; não reconstruir suas partes ou deslocá-las livremente. Imagens devem ser exibidas integralmente, sem corte, distorção, filtros ou molduras não autorizadas. Fundo branco ou outra superfície admitida pelo perfil; permitir a variante correta para fundos escuros.

Registrar titular e origem do arquivo. Um ativo global eventualmente compartilhado pela plataforma deve ser somente leitura para tenants, com permissão de uso controlada. Se não houver infraestrutura global adequada, manter cadastros isolados por organização nesta etapa.

## Manuais e perfis de aplicação

O perfil é um conjunto versionado de regras para um contexto. Campos:

| Grupo | Configuração |
|---|---|
| Identificação | Nome, programa, órgão, edição, instrumento quando específico |
| Proveniência | Manual oficial, URL e/ou arquivo, versão, data de consulta |
| Aplicabilidade | Certificação, financiamento, projeto, período e tipo de publicação |
| Marcas exigidas | Itens obrigatórios, combinações e variantes admitidas |
| Organização | Posição, ordem, grupos, títulos e itens sem título |
| Geometria | Largura/altura mínima, proporção, área de proteção e relações de tamanho |
| Aparência | Fundos e variantes autorizados |
| Dispositivos | Composições alternativas permitidas para desktop e celular |
| Processo | Exige revisão ou aprovação externa, protocolo e evidência |
| Estado | Modelo, pendente de conferência, revisado, arquivado |

Nem todas as prescrições visuais são verificáveis por código. Separar validações automáticas de itens de conferência humana. Um perfil não deve exibir selo de conformidade jurídica.

Não criar um motor genérico de scripts para regras. Implementar restrições declarativas, tipadas e validadas no servidor. Diferenciar regras obrigatórias de recomendações. Não oferecer ajuste livre de escala que permita quebrar limites do perfil.

Modelos de organização inicial podem ser criados para: Cultura Viva/certificação; Cultura Viva/fomento; PNAB; outros instrumentos Aldir Blanc; Fazcultura; Rouanet; edital personalizado. Todos começam sem marcas ativas e sem declaração de adequação. Perfis além da referência efetivamente conferida exigem o manual aplicável antes de publicação.

Referência consultada na elaboração: Manual Cultura Viva 2025, páginas 2 a 5 e 9. Fonte: https://www.gov.br/culturaviva/pt-br/biblioteca-cultura-viva/identidade-visual-pncv/aplicacao-da-marca-pncv-2025/novo_manual_final_cv.pdf/@@download/file . Não transformar este link em prova de que o mesmo manual rege todos os editais ou períodos.

## Certificação, projeto e instrumento

Cadastrar certificação com tipo, entidade reconhecida, emissor, data, número opcional, comprovação e link público opcional. Distinguir documentos publicáveis de documentos privados. Ausência de arquivo público não deve expor o documento privado.

Uma composição pode ser vinculada à organização, à temporada ou a um projeto. Se houver financiamento, registrar programa, instrumento, órgão responsável, vigência, manual/perfil e responsável pela conferência. Reutilizar os registros existentes de projetos e captação quando adequados.

Evitar afirmar que um financiador de projeto realiza ou patrocina todas as ações da organização. Assinaturas específicas de projeto devem ficar nas páginas relacionadas, salvo obrigação documental de exposição mais ampla.

## Editor de composições

Permitir grupos ordenados com títulos configuráveis, inclusive sem título. Tipos usuais: apoio, patrocínio, realização e posição institucional independente. Restrições do perfil têm precedência sobre ordenação livre.

Posições disponíveis conforme o perfil: destaque superior, início do bloco horizontal, início do bloco vertical e grupos subsequentes. Blocos obrigatórios permanecem estáticos; não incluir em carrossel, marquee, rotação aleatória ou filtros de patrocinadores comerciais.

Guardar geometria e regras em versão própria. A edição de cadastro de marca não deve alterar silenciosamente uma composição já publicada. Duplicar ou atualizar por revisão explícita; a prévia usa os mesmos componentes da página pública.

No celular, usar alternativa autorizada pelo perfil, preservando hierarquia, legibilidade e área de proteção. Não reduzir indefinidamente nem quebrar arbitrariamente assinaturas. Se não houver composição viável, bloquear a publicação e indicar a correção necessária. Uma regra horizontal sem alternativa não autoriza automaticamente empilhamento.

## Locais e controles de exibição

| Local | Controle independente |
|---|---|
| Home | Faixa institucional opcional e posição configurável |
| Rodapé | Bloco geral aplicável à organização |
| Patrocine | Composição selecionada e contexto explicativo |
| Página de projeto | Bloco específico do projeto/instrumento |
| Apoie/campanha/transparência | Somente quando houver contexto e publicação compatíveis |
| Institucional | Destaque da certificação com comprovação pública opcional |

Todos os locais começam desativados. Vincular composição a uma página não publica automaticamente nenhum dos dois. A opção da página Patrocine na home continua independente do bloco de marcas institucionais da home.

Escolha explícita por local: composição herdada, composição específica ou nenhuma. Sem repetição automática de composições; se houver necessidade de mais de uma, exigir ordenação explícita e conferência conjunta. Não retirar blocos de projeto ao desligar apenas a faixa geral da home.

## Rascunho, revisão e publicação

Fluxo: rascunho → conferência interna → aprovação externa quando exigida → publicação → arquivamento. Guardar aprovador, datas, protocolo, evidência e justificativas quando aplicáveis. Estado publicado não equivale a aprovação governamental.

Publicação exige: arquivos presentes e autorizados; perfil revisado; vínculos válidos; ausência de violações estruturais; confirmação dos itens humanos obrigatórios; autorização do usuário. Aprovação externa só pode ser registrada com evidência apropriada quando o instrumento a exigir.

Salvar rascunho não muda o público. Publicar cria snapshot consistente de regras, variantes, composição, contexto e locais. Usar controle de versão otimista contra sobrescrita concorrente. Revalidar no servidor e invalidar cache por organização/domínio. Nunca deixar o público parcialmente atualizado após erro.

Arquivar configuração atual preserva o histórico. Conteúdos de execução encerrada devem poder manter a versão adequada ao período; definir explicitamente qualquer migração de assinatura.

## Segurança e dados

Reutilizar autorização e auditoria existentes. Separar edição de conteúdo e publicação se o projeto já suportar esses papéis. O servidor resolve o tenant; parâmetros do cliente não concedem acesso.

RLS e referências compostas devem impedir composição com projeto, marca, mídia ou regra de outra organização. Proteger prévias, documentos e ações do admin. A API pública entrega somente snapshots publicados e documentos autorizados, sem observações internas ou protocolos privados.

Sanitizar URLs e textos. Não permitir execução de código nas regras nem em uploads. Garantir cache e invalidação isolados entre tenants. Registros de auditoria devem identificar alterações de perfil, aprovação e publicação.

## Integração com parceiros e Patrocine

Preservar o cadastro e as animações comerciais já implementadas. Oferecer um destino específico para marcas institucionais, sem modificar automaticamente suas categorias existentes. Migração de dados, se necessária, deve ser explícita, revisável e sem duplicação pública.

Na página Patrocine, adicionar seletor de composição institucional e controles de visibilidade; reutilizar o editor de conteúdo previsto na especificação dessa página. Não obrigar que uma certificação esteja classificada como apoio comercial para aparecer.

## Critérios de aceitação

1. Cadastrar Cultura Viva e assinatura conjunta sem publicá-las.
2. Compor certificação institucional sem acrescentar automaticamente MinC/Governo.
3. Preparar composição de fomento com itens obrigatórios e rótulos definidos no perfil.
4. Publicar composição na home e manter a chamada Patrocine desligada, e vice-versa.
5. Publicar composição específica em um projeto sem incluí-la em projetos alheios.
6. Preservar versão pública ao editar rascunho e ao substituir variante cadastral.
7. Bloquear publicação com marca obrigatória ausente ou geometria incompatível.
8. Mostrar marca horizontal inteira, estática e legível no desktop e no celular.
9. Rejeitar leitura/escrita/referência cruzada entre duas organizações.
10. Bloquear publicação sem permissão e rejeitar atualização concorrente obsoleta.
11. Não expor arquivo privado, observação interna ou aprovação externa não comprovada.
12. Desativar uma posição sem apagar o cadastro ou afetar locais independentes.

Implementar testes de domínio/integração para publicação, snapshots, regras, concorrência e isolamento. Fazer homologação visual, teclado, zoom e responsividade. Executar checks exigidos no repositório e informar resultados reais; não usar inspeção de código como prova de teste visual.

## Entrega exigida ao agente implementador

Código funcional integrado; migrations incrementais quando necessárias; documentação e atualização de status; comandos PowerShell adequados à branch real; comandos de aplicação e conferência local do Supabase; ZIP funcional efetivamente gerado se esse for o padrão de entrega vigente; relatório de validação e limitações.

Não reinstalar patches anteriores sem necessidade, não sobrescrever trabalho local e não afirmar que o módulo está instalado antes da implementação. Perfis de editais sem manual confirmado permanecem editáveis em rascunho, identificados como pendentes de conferência.
