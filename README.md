# NetControl

## Network & Security Management Platform

Plataforma de gerenciamento, monitoramento e
segurança de redes, desenvolvida para centralizar
a administração de infraestruturas de TI.

## Objetivo

Integrar desenvolvimento de software, redes de
computadores, segurança da informação e automação
em uma única plataforma.

## Funcionalidades planejadas

- Dashboard de monitoramento
- Descoberta de dispositivos de rede
- Monitoramento via ICMP e SNMP
- Monitoramento de disponibilidade e latência
- Inventário de ativos de TI
- Gerenciamento de endereços IP (IPAM)
- Visualização da topologia de rede
- Monitoramento de eventos de segurança
- Alertas e notificações
- Automação de tarefas
- Gerenciamento de incidentes
- Relatórios gerenciais
- Controle de acesso e auditoria

## Tecnologias planejadas

### Frontend
- React
- TypeScript
- Tailwind CSS
- Recharts
- React Flow

### Backend
- Python
- FastAPI
- SQLAlchemy

### Banco de dados
- PostgreSQL
- Redis

### Infraestrutura
- Linux (Ubuntu)
- Docker
- Docker Compose
- Git e GitHub

### Redes e segurança
- Nmap
- Wireshark
- ICMP
- SNMP
- SSH

## Estrutura do projeto

    NetControl/
    ├── backend/
    ├── frontend/
    ├── database/
    ├── docker/
    ├── docs/
    ├── scripts/
    ├── tests/
    ├── .env.example
    ├── .gitignore
    ├── docker-compose.yml
    └── README.md

## Segurança

A plataforma deverá ser utilizada exclusivamente
em redes próprias ou devidamente autorizadas.

## Status

Projeto em fase inicial de desenvolvimento.

## API local de dispositivos

A partir de `backend`, execute `.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000`.
O Swagger está em `http://127.0.0.1:8000/docs` e o inventário em `/api/v1/devices`.
Mantenha o serviço em loopback nesta etapa. Autenticação e autorização serão implementadas
antes de expor a API em rede.

### Testes de integração do CRUD

Na raiz do projeto, com o Docker local em execução e a imagem `postgres:17` disponível, execute:

```bash
backend/.venv/bin/python -m unittest discover -s tests -p 'test_device_crud.py' -v
```

A suíte cria um PostgreSQL descartável com armazenamento em memória, senha aleatória
e porta exclusiva em loopback. Aplica as migrations e inicia uma instância própria do Uvicorn.
O teste de recuperação bloqueia e restabelece conexões somente nesse banco.
Ao término, a suíte encerra a API de teste e o container criado pela execução.

### Monitoramento ICMP manual

Em Linux com iputils em `/usr/bin/ping`, aplique a migration a partir de
`backend` com `.venv/bin/alembic upgrade head`. Inicie o Uvicorn como usuário comum,
em `127.0.0.1`, com **um worker**. O padrão autoriza apenas `127.0.0.1/32` e
`::1/128`. Para autorizar outra sub-rede própria do laboratório, defina, antes
de iniciar a API, uma lista JSON de CIDRs com os prefixos efetivos da rede:

```bash
export ICMP_ALLOWED_NETWORKS='["127.0.0.1/32","::1/128","192.168.50.0/24"]'
```

Use apenas redes autorizadas pelo administrador. Uma lista vazia desabilita todos
os destinos. O processo precisa conseguir executar ping IPv4/IPv6 com sua conta
normal. Isso depende do iputils e das permissões ICMP do Linux. A aplicação
não muda permissões. A API ainda não autentica operadores: processos com acesso
ao loopback podem cadastrar dispositivos ou solicitar checks dentro da lista.
Mantenha a porta local, sem proxy externo ou túnel.

Exemplo para o laboratório (substitua `UUID_RETORNADO` pelo campo `id` do POST):

```bash
API=http://127.0.0.1:8000/api/v1/devices
curl -sS -X POST "$API" -H 'Content-Type: application/json' \
  -d '{"name":"Loopback IPv4","ip_address":"127.0.0.1","device_type":"server"}'
DEVICE_ID=UUID_RETORNADO
curl -sS -X POST "$API/$DEVICE_ID/check"
curl -sS "$API/$DEVICE_ID/checks?offset=0&limit=20"
curl -sS "$API/$DEVICE_ID/checks/latest"
```

Cada solicitação aceita envia até quatro Echo Requests ao IP cadastrado, com
espera individual de 1 s, prazo do ping de 7 s e limite externo de 8 s.
Uma resposta já define `online`. Uma execução válida sem resposta define
`offline`: filtros de firewall, perda ou limitação de ICMP também podem causar
esse resultado. Falha de execução gera `unknown` e uma mensagem controlada.
Somente respostas positivas avançam `last_seen_at`.

A perda é o percentual dos pacotes enviados que ficaram sem resposta. Os tempos
em ms medem ida e volta (RTT). `latency_mdev_ms` é o desvio padrão populacional
dos RTTs reportado pelo iputils; indica dispersão em torno da média. Métricas
indisponíveis retornam `null`. Decimais são serializados como strings.

O POST retorna 201 quando grava um resultado, inclusive `offline` ou `unknown`.
Destino proibido retorna 403; dispositivo inexistente ou última verificação
inexistente, 404; monitoramento desabilitado ou cadastro alterado durante o ping,
409; banco indisponível, 503. A listagem vazia retorna 200 com `items: []`.
A paginação usa offset 0 e limite 20 por padrão, máximo 100. O histórico usa
ordem decrescente de instante e UUID. Excluir o dispositivo exclui seu histórico
na mesma transação (`ON DELETE CASCADE`).

Os limites de ICMP são compartilhados entre API e worker pelo PostgreSQL: até duas
verificações em andamento, doze inícios por minuto e um início por IP a cada dez
segundos. Excesso retorna 429 ao cliente manual. Mantenha o acesso da API em loopback.

### Worker periódico independente

Por padrão, o worker está desabilitado. A API continua oferecendo o check manual.
A partir de `backend`, com o mesmo ambiente e a mesma configuração do banco usados
pela API, aplique as migrations e inicie o processo como usuário comum:

```bash
.venv/bin/alembic upgrade head
MONITORING_ENABLED=true .venv/bin/python -m app.workers.monitoring_worker
```

A saída de erro contém um objeto JSON por linha. Acompanhe no terminal ou
redirecione com `2>worker.log` e acompanhe com `tail -f worker.log`. Pare com
Ctrl+C ou SIGTERM. O processo para de receber trabalho, aguarda o lote aceito
e libera os recursos. Reiniciar a API é independente de iniciar ou parar o worker.
Ao atualizar uma instalação anterior, reinicie a API com a nova versão antes
de habilitar o worker, para que todos os processos usem o mesmo controle.

| Variável | Padrão | Valores |
|---|---:|---|
| MONITORING_ENABLED | false | true / false |
| MONITORING_INTERVAL_SECONDS | 60 | 30–86400 s |
| MONITORING_CONCURRENCY | 2 | 1–2; use a mesma configuração em todos os processos |
| MONITORING_POLL_SECONDS | 3 | 1–300 s entre lotes |
| MONITORING_BACKOFF_INITIAL_SECONDS | 2 | 1–300 s |
| MONITORING_BACKOFF_MAX_SECONDS | 60 | 1–3600 s, pelo menos a espera inicial |

O intervalo é uma frequência desejada. O worker consulta apenas dispositivos
habilitados sem resultado recente, manual ou automático. Busca no máximo um
lote por rodada e percorre os UUIDs com um cursor. Para cadastros com o mesmo
IP prioriza o histórico mais antigo, começando por quem nunca foi verificado.
Cada execução grava um resultado atual; períodos perdidos não geram uma fila
de reposição. Probes manuais também consomem capacidade. O limite de 12 inícios
por minuto, por exemplo, impede verificar 30 equipamentos a cada minuto.
Resultados `offline` e `unknown` também contam para a próxima rodada.

Uma transação curta serializa a admissão. Dois tipos de advisory lock de
**sessão** protegem o endereço e a vaga global até o fim da operação. Durante
o ping há uma conexão reservada por verificação ativa, sem transação aberta.
A tabela `icmp_admissions` reutiliza no máximo 12 registros com os inícios
recentes; isso preserva os limites de frequência mesmo se ambos os processos
reiniciarem. Se uma sessão desaparecer, o PostgreSQL libera os locks. Uma
vaga interrompida tem ainda uma guarda persistente de dez segundos, superior
ao prazo externo do ping. API e worker precisam apontar ao mesmo banco e
usar conexões com afinidade de sessão (pooling por transação é incompatível).

Na indisponibilidade do banco, a espera dobra até o teto configurado. O worker
retoma a consulta após a recuperação. O log identifica transições, quantidade
pendente, dispositivo, resultado, duração e recusas. Consulte os resultados
pelos mesmos GETs de histórico e última verificação descritos acima.
As redes autorizadas continuam configuradas por `ICMP_ALLOWED_NETWORKS`, com
padrão exclusivo de loopback. O worker não descobre destinos nem autentica
operadores. Mantenha os mesmos CIDRs na API e no worker.

### Testes do monitoramento e do CRUD

Na raiz, com o PostgreSQL local já disponível e uma conta de laboratório com
permissão para criar bancos temporários, execute:

```bash
PYTHONPATH=backend NETCONTROL_TEST_DATABASE_MODE=temporary \
  backend/.venv/bin/python -m unittest discover -s tests -v
```

Nesse modo a suíte cria bancos com nomes aleatórios, aplica as migrations e
descarta exclusivamente os bancos que criou. A simulação de indisponibilidade
atinge somente o banco de teste. O tráfego ICMP real usa apenas os loopbacks IPv4
e IPv6. Perda e erros de execução são simulados.

### Estatísticas para o dashboard

As consultas abaixo são de leitura e aparecem na tag **Statistics** do Swagger.
Usam o inventário e os checks já gravados por verificações manuais ou pelo worker.
A consulta de indicadores não dispara tráfego ICMP.

| GET em `/api/v1` | Resposta |
|---|---|
| `/statistics/overview` | Inventário atual, resumo histórico, janela e instante de geração. |
| `/devices/{device_id}/statistics` | Identificação, estado atual, última resposta e métricas do dispositivo. |
| `/statistics/timeseries` | Série de todo o inventário. |
| `/devices/{device_id}/statistics/timeseries` | Série de um dispositivo. |
| `/statistics/device-types` | Lista dos nove valores de `DeviceType` com suas contagens atuais, inclusive zero. |

Nas quatro rotas históricas, `period` aceita `1h`, `24h` (padrão), `7d` e `30d`.
A janela UTC inclui `start` e exclui `end`. Nas séries, `interval` aceita `5m`,
`15m`, `1h` (padrão) e `1d`. Cada ponto é identificado pelo início do intervalo
no relógio UTC, em ordem crescente. O primeiro e o último podem conter apenas
parte de um intervalo. Um dia móvel dividido em horas pode cruzar 25 intervalos.
O limite é de 1.000 pontos por requisição; uma combinação maior retorna 422.
Dispositivo inexistente retorna 404 e banco indisponível retorna 503.

```bash
curl -sS 'http://127.0.0.1:8000/api/v1/statistics/overview?period=7d'
curl -sS 'http://127.0.0.1:8000/api/v1/statistics/timeseries?period=24h&interval=15m'
```

Exemplo de overview (valores ilustrativos):

```json
{
  "window": {"period": "1h", "start": "2026-01-01T09:00:00Z", "end": "2026-01-01T10:00:00Z"},
  "generated_at": "2026-01-01T10:00:00Z",
  "inventory": {"devices": 2, "online": 1, "offline": 0, "unknown": 1, "monitoring_enabled": 1, "monitoring_disabled": 1, "never_checked": 1},
  "history": {"checks": 4, "online": 2, "offline": 1, "unknown": 1, "availability_pct": 66.667, "latency_avg_ms": 13, "packet_loss_pct": 42.857}
}
```

`inventory` descreve os registros atuais. Desabilitar o monitoramento preserva o
status armazenado. `never_checked` conta dispositivos sem nenhum check em todo
o histórico disponível. Já `history` conta verificações dentro da janela,
inclusive as de equipamentos atualmente desabilitados. `last_seen_at` representa
a última resposta registrada e pode ser anterior à janela.

| Indicador | Cálculo |
|---|---|
| Disponibilidade observada (%) | `100 × online / (online + offline)`. Cada check tem o mesmo peso; `unknown` é contado separadamente. |
| Perda agregada (%) | `100 × (Σ enviados − Σ recebidos) / Σ enviados`. Entram pares completos com enviados > 0 e 0 ≤ recebidos ≤ enviados. |
| RTT médio (ms) | `Σ(latência média do check × recebidos) / Σ recebidos`, usando apenas pares válidos com respostas e média registrada. |
| RTT mínimo e máximo (ms) | Menor mínimo e maior máximo disponíveis nos checks com contagens válidas e ao menos uma resposta. |

Nos detalhes individuais, `valid_samples` conta checks online + offline;
`packet_samples` e `latency_samples` informam quantos contribuíram para a perda e
a média de RTT, respectivamente. Os totais de pacotes somam apenas os pares válidos.
Percentuais e tempos são números JSON com até três casas decimais. As razões
são calculadas com aritmética decimal e arredondadas no PostgreSQL ao final
(empates afastados de zero). Sem denominador válido, o indicador retorna `null`.
Num intervalo vazio, as contagens são zero e as métricas ficam nulas:

```json
{"timestamp":"2026-01-01T09:00:00Z","checks":0,"online":0,"offline":0,"unknown":0,"availability_pct":null,"latency_avg_ms":null,"packet_loss_pct":null}
```

A disponibilidade é a fração de **amostras observadas** com resposta. Ela não
mede tempo exato de atividade nem constitui um SLA. Dispositivos verificados
mais vezes contribuem com mais amostras para o agregado global. O histórico
excluído em cascata junto com um dispositivo deixa de participar dos indicadores.

## Frontend local

O frontend em `frontend/` usa React, TypeScript strict, Vite e Tailwind CSS 4
com o plugin `@tailwindcss/vite`. React Router organiza as páginas, TanStack
Query gerencia consultas e Lucide fornece os ícones. Recharts exibe o histórico de latência, disponibilidade observada e perda.
O cabeçalho consulta `GET /health`; a verificação do PostgreSQL possui endpoint próprio.

### Instalação e execução

Ambiente validado com Node.js 22.22.1 e npm 9.2.0. Em um terminal na raiz do
projeto, inicie a API com o ambiente virtual já configurado:

```bash
cd backend
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Em outro terminal, também a partir da raiz:

```bash
cd frontend
npm ci
npm run dev
```

Acesse `http://127.0.0.1:5173`. O Swagger da API está em
`http://127.0.0.1:8000/docs`. Os servidores devem permanecer em loopback.
O navegador solicita URLs relativas; o proxy do Vite encaminha `/health` e
`/api/v1`, incluindo seus subcaminhos, ao backend em `127.0.0.1:8000`.
A configuração padrão dispensa um arquivo de ambiente e mudanças em CORS.

Para usar uma base diferente, copie `frontend/.env.example` para
`frontend/.env.local`, defina `VITE_API_BASE_URL` e reinicie o Vite.
Use a origem da API sem o sufixo `/api/v1`. Uma base em outra origem exige
que ela permita explicitamente a origem do frontend. Variáveis `VITE_` são
públicas no bundle e devem conter somente configuração pública. Ao servir
`dist/` fora do Vite, configure o proxy de mesma origem e fallback das rotas
do React Router para `index.html`.

### Organização

| Diretório em `frontend/src` | Responsabilidade |
|---|---|
| `app/` | Router, providers e políticas do cache. |
| `components/layout/` | Navegação compartilhada e menu responsivo. |
| `features/dashboard/` | Verificação de comunicação e acesso aos módulos. |
| `pages/` | Páginas em preparação e página 404. |
| `lib/`, `services/` | Transporte HTTP com fetch e contrato validado de saúde da API. |
| `styles/` | Tailwind, tokens de tema e estilos responsivos. |

A interface está em inglês. O menu reúne Workspace (Overview, Devices,
Monitoring, Topology e IPAM), Operations (Security, Alerts, Automation e
Reports) e System (Settings). Overview usa `/`; os demais módulos usam o
nome em minúsculas na URL. A rota `/devices/:deviceId` foi preservada.
Os módulos em preparação abrem páginas **Coming Soon**. O diretório em
Overview permite pesquisar, filtrar por grupo e paginar essas rotas. A página inicial atualiza a saúde a cada 15 segundos enquanto
ativa e permite atualização manual. O cliente HTTP aceita cancelamento e usa
timeout de 8 segundos. Consultas podem repetir uma vez em falha transitória;
mutações têm repetição automática desabilitada.

### Indicadores do Overview

O Overview consulta `/api/v1/statistics/overview`, `/timeseries` e
`/device-types` sob o prefixo de estatísticas. O resumo e o histórico usam
o período escolhido. O inventário representa o estado atual dos dispositivos.
As combinações período/intervalo são 1h/5m, 24h/1h, 7d/1h e 30d/1d.
As abas do gráfico reutilizam os pontos já recebidos. Uma lacuna interrompe
a linha; zero continua sendo uma medição. A biblioteca do gráfico só é
carregada quando há amostras da métrica selecionada.

O dashboard ativo consulta os indicadores a cada 30 segundos. O botão Refresh
atualiza as três fontes. Last updated usa a atualização bem-sucedida mais antiga
entre as três para não dar uma impressão de frescor maior que a real. Em caso
de erro, dados em cache para o período continuam visíveis com aviso de
desatualização. A página não solicita checks ICMP.

### Layout e sistema de design

`src/app/navigation.ts` centraliza os módulos usados pelo menu, rotas e
diretório. A barra lateral fixa pode ser recolhida no desktop. Até 900 px,
a navegação usa um diálogo modal com contenção nativa de foco e fechamento
por Escape. O Shell mantém uma consulta de `/health` compartilhada pelo
cabeçalho e pela página Overview. Somente a comunicação com o FastAPI é medida.

Em `src/components/ui/`, os controles usam botões, campos de texto e seletores
nativos. A tabela aceita composição com cabeçalhos semânticos; a paginação é
controlada pela página. Cards, badges, cabeçalhos, métricas e estados de
carregamento, erro e conteúdo vazio reutilizam os tokens de `src/styles/main.css`.
Combine texto e cor nos estados operacionais e forneça nomes acessíveis aos
controles de ícone e campos.

### Qualidade e build

Em `frontend/`, use `npm run typecheck`, `npm run lint` e
`npm run format:check`. O comando `npm run format` aplica o Prettier.
`npm run build` verifica os tipos e gera `dist/`; `npm run preview` serve
esse build em `http://127.0.0.1:4173` para conferência local.
O lockfile fixa as versões para `npm ci`. Artefatos de build, dependências e
arquivos de ambiente locais são ignorados pelo Git.

### Gerenciamento de dispositivos (Devices)

A rota `/devices` permite cadastrar, editar, excluir e verificar dispositivos pela API existente. A pesquisa por nome e os filtros de tipo, status e monitoramento usam paginação no servidor. A exclusão remove também o histórico de verificações. O status representa a última verificação registrada, não uma garantia de disponibilidade atual. Os limites e redes autorizadas para ICMP continuam definidos pelo backend. A tela de detalhes permanece reservada para a próxima etapa.

### Detalhes de dispositivos

Na página Devices, clique no nome do equipamento para abrir seus detalhes.
As métricas e gráficos utilizam os endpoints individuais de estatísticas; o
histórico paginado inclui todas as verificações, independentemente do período
selecionado para os gráficos. As consultas são atualizadas periodicamente e o
ping manual utiliza os limites existentes no backend. Disponibilidade observada
não representa SLA. Nenhuma alteração de banco ou dependência é necessária.

## Etapa 14 — autenticação (versão inicial, não validada em integração)

Instale as dependências, aplique `alembic upgrade head` e execute `python -m app.create_admin` no ambiente virtual do backend. Use uma senha exclusiva de pelo menos 12 caracteres. O login utiliza cookies HttpOnly, SameSite Strict e sessões de oito horas. `AUTH_COOKIE_SECURE=true` é obrigatório em implantação HTTPS. Mantenha o ambiente em loopback. O frontend deve utilizar proxy de mesma origem. A limitação global de 20 falhas em cinco minutos pode bloquear temporariamente todos os logins; não é adequada a exposição pública. A API aplica permissões, mas os controles visuais dos dispositivos ainda precisam ser adaptados. Testes anteriores precisam de fixtures autenticadas antes da aprovação desta etapa. Não implantar publicamente.

## Etapa 15 — Network Discovery

Em **Workspace → Discovery**, Administrator e Operator podem descobrir hosts IPv4 por ICMP, acompanhar o progresso, cancelar varreduras e importar hosts individualmente ou em lote. Viewer pode consultar as observações. A presença no inventário é calculada pelo IP e cada dispositivo importado começa com monitoramento desativado. O menu do avatar no cabeçalho dá acesso à conta e à saída da sessão.

A API aceita CIDRs de até 64 endereços dentro de `ICMP_ALLOWED_NETWORKS` e compartilha os limites de ICMP do monitoramento. O padrão IPv4 é `127.0.0.1/32`. O histórico usa PostgreSQL e a migration `15a000000001`. Execute a API com um único processo. As permissões, os estados de recuperação e os limites de MAC e hostname estão no [guia do Discovery](docs/discovery.md).

Execute `bash scripts/validate-stage15.sh` para verificar backend, migrations, frontend e layout. A integração usa bancos temporários e ICMP em loopback. As interações e capturas do Playwright usam API simulada.

## Etapa 16 — Network Topology

Abra **Workspace → Topology** para consultar o inventário e os últimos dados de monitoramento em um mapa interativo ou em lista. As conexões são cadastradas manualmente. Os dispositivos importados pelo Discovery aparecem na próxima atualização. Em **Device details**, **View on map** abre o equipamento selecionado.

A migration incremental é `16a000000001`. Administrator e Operator podem posicionar dispositivos, restaurar o layout e criar ou editar conexões. A exclusão requer Administrator. Viewer tem acesso de leitura. Consulte os endpoints, a modelagem e as medições no [guia de topologia](docs/topology.md). Execute `bash scripts/validate-stage16.sh` para verificar a etapa com bancos temporários e Chromium.

## SNMP

Veja [monitoramento SNMP](docs/snmp.md).

## IPAM
Veja [documentação IPAM](docs/ipam.md). Validação: `bash scripts/validate-stage18.sh`.
