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
