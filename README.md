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

Por processo são permitidos dois checks simultâneos, até doze inícios por minuto
e um início a cada dez segundos por IP. Excesso retorna 429. Os limites são
locais ao worker e reiniciam junto com ele. O acesso a hosts autorizados depende
também das rotas do sistema; configure os CIDRs conforme as sub-redes reais do
laboratório. Autorização por operador e limites compartilhados serão necessários
antes de operar com exposição em rede ou múltiplos workers.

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
