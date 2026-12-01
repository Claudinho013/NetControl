# Network Discovery

## Uso

Abra **Workspace → Discovery**, informe um CIDR IPv4 autorizado e clique em **Start discovery**. O exemplo local é `127.0.0.1/32`. A página atualiza o histórico a cada dois segundos e mostra as últimas 30 varreduras. Selecione uma delas para conferir o progresso, os endereços observados e a presença atual de cada IP no inventário.

**Import** cadastra um host que respondeu. **Import all new** pede confirmação e cadastra todos os novos hosts que responderam na varredura selecionada, inclusive quando há um filtro visual ativo. Ambos criam dispositivos do tipo `other` com monitoramento desativado. **Cancel scan** preserva as observações já gravadas. Uma sondagem em andamento pode terminar após o cancelamento, mas o resultado tardio é descartado.

## Autorização e limites

A API e o worker leem `ICMP_ALLOWED_NETWORKS` como uma lista JSON de CIDRs. O padrão permite loopback. Para manter a descoberta exclusivamente local, a configuração IPv4 pode ser `ICMP_ALLOWED_NETWORKS='["127.0.0.1/32"]'`. Configure apenas prefixos sob sua autorização e reinicie os processos após alterar a configuração. O prefixo solicitado precisa estar inteiramente dentro de uma única rede permitida. A API exige endereço de rede alinhado, prefixo explícito e no máximo 64 endereços totais. Em redes com prefixo menor que /31, os endereços de rede e broadcast são excluídos da lista de hosts.

| Perfil | Histórico e resultados | Iniciar, cancelar e importar |
| --- | --- | --- |
| Administrator | Sim | Sim |
| Operator | Sim | Sim |
| Viewer | Sim | Não |

As rotas exigem a sessão autenticada. As mutações passam pelo controle de origem e pelo cabeçalho CSRF da aplicação. O backend verifica a autorização de cada destino antes de emitir ICMP. A proteção contra duplicidade serializa as importações do Discovery e confere o inventário na transação. O CRUD geral permite dispositivos com o mesmo IP.

## Arquitetura e recuperação

A rota FastAPI `/api/v1/discovery` grava o histórico em PostgreSQL e agenda a execução em uma tarefa do processo da API. Use uma única instância da API com um único processo Uvicorn. Um lock transacional serializa os pedidos de início. O worker de monitoramento pode rodar em paralelo. Discovery, worker e verificações manuais compartilham as admissões em PostgreSQL, até duas sondagens simultâneas, 12 admissões por minuto e intervalo mínimo de dez segundos por destino.

Cada resultado e seu contador são gravados juntos. Uma admissão saturada é repetida por até aproximadamente dois minutos por host. Ao esgotar essa espera, o host recebe `unknown`. O motor usa ping com prazo limitado. A falta de resposta pode indicar filtragem de ICMP. MAC depende da tabela de vizinhos local e hostname depende da resolução do sistema. Ambos são opcionais. A descoberta cobre IPv4 por ICMP.

Ao iniciar, a API marca varreduras órfãs como `interrupted`. Se o banco estiver indisponível, o próximo acesso autenticado ao Discovery tenta novamente. Uma falha durante a tarefa leva a `failed`; se o banco impedir a gravação, a API tenta registrar a falha no próximo acesso. As observações confirmadas ficam disponíveis e o operador pode iniciar outra varredura. A fila não é durável e não há retomada automática das sondagens restantes.

## Verificação

Execute `bash scripts/validate-stage15.sh` na raiz com as dependências do projeto, Chromium do Playwright, ping sem privilégios e um servidor PostgreSQL de testes acessível. A suíte cria bancos temporários com nomes exclusivos, aplica as migrations e remove os bancos ao terminar. O usuário de testes precisa conseguir criar e remover esses bancos. O Alembic compara os modelos com um banco temporário migrado até `15a000000001`.

O backend exercita HTTP, PostgreSQL, subprocesso do worker e ICMP real em loopback. Os testes unitários também simulam falhas e metadados. O Playwright usa respostas de API simuladas para reproduzir estados, perfis e interações no Chromium. As capturas de página e cabeçalho ficam em `frontend/test-results/discovery-layout-at-<largura>/`. O validador imprime os resultados por ferramenta e o diretório de logs.
