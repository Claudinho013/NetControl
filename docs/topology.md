# Network Topology

## Operação

Acesse **Workspace → Topology** ou **View on map** nos detalhes de um dispositivo. O mapa lê todos os equipamentos do inventário, inclusive os importados pelo Discovery. Cada nó mostra o tipo, o nome, o IP, o último status registrado e a indicação de monitoramento desativado quando aplicável. Selecione o nó para consultar identificação, localização, última comunicação, latência média do último check e conexões cadastradas. O traço indica informação indisponível.

Arraste o fundo para navegar. Use a roda, a pinça, o minimapa ou os controles de zoom e enquadramento. **Expand map** amplia a área de trabalho. **Locate device** centraliza a seleção. **List** permite consultar e selecionar dispositivos e conexões por teclado ou toque. Em telas pequenas, os detalhes ficam abaixo do mapa. A busca aceita trechos do nome ou do IP. Os demais filtros podem ser combinados. Os seis indicadores cobrem o inventário inteiro. O rodapé conta os nós filtrados e as conexões cujas duas pontas estão visíveis.

**New connection** abre o formulário. Também é possível arrastar do conector direito de um nó ao conector esquerdo de outro e revisar os endpoints antes de salvar. Informe o tipo e, opcionalmente, a descrição e as interfaces. Selecione uma conexão no mapa ou na lista para consultar os dados, editar ou excluir com confirmação. A origem aparece na linha e no painel. Uma conexão manual registra a informação fornecida pelo operador. O estado de cada equipamento vem do monitoramento. A disponibilidade do enlace não é medida.

## Arquitetura e dados

O React Flow é carregado ao abrir o módulo. O cliente consulta a API a cada 15 segundos enquanto a página está ativa. As respostas atualizam os dados do mesmo canvas, preservando zoom e seleção dos itens disponíveis. A API lê dispositivos, posições e a latência do último check ordenado por data e UUID numa consulta. Outra consulta carrega as conexões. A leitura completa usa um snapshot PostgreSQL com isolamento repetível. O serviço não executa comandos de rede.

A migration `16a000000001`, sucessora de `15a000000001`, acrescenta duas tabelas:

- `topology_positions` usa o UUID do dispositivo como chave primária e estrangeira. As coordenadas têm limites de ±10 milhões. Há datas de criação e atualização.
- `topology_connections` mantém UUID próprio, endpoints, interfaces, tipo, descrição, origem e datas. Duas chaves estrangeiras com exclusão em cascata acompanham o ciclo de vida do inventário. O banco rejeita autorreferência e possui um índice único sobre o par ordenado de UUIDs. A orientação informada e a correspondência das interfaces são preservadas.

O mapa aceita uma conexão por par de dispositivos, inclusive quando se tenta o par invertido. Modelar múltiplos circuitos paralelos exigiria estender essa identidade. A origem é atribuída pela API. Um futuro coletor LLDP, CDP ou SNMP precisará registrar proveniência e reconciliar evidências de vizinhança com os registros manuais. Nesta versão, ICMP alimenta somente o estado dos dispositivos.

## Layout e concorrência

As posições são compartilhadas entre os usuários. Sem posição persistida, o cliente percorre os componentes conectados em ordem estável de UUID. Componentes pequenos usam disposição circular, componentes maiores e equipamentos isolados ocupam grades. Ciclos são visitados uma vez. Essa organização não atribui hierarquia física.

O cliente mantém o arraste local e salva as coordenadas ao concluir o movimento. Falhas preservam a alteração na página com **Retry save**. Rascunhos locais expiram ao sair da página. **Auto layout** remove as posições persistidas do mapa inteiro após confirmação. Lotes de até mil posições são atômicos. O PostgreSQL serializa lotes e restauração. Para edições sucessivas de uma mesma posição ou conexão, prevalece a última gravação confirmada.

## API e acesso

Prefixo `/api/v1/topology`. O Swagger da aplicação documenta os schemas e operações em `/docs`.

| Método e sufixo | Operação |
| --- | --- |
| GET no prefixo | Dispositivos, posições, última latência e conexões |
| GET /devices | Nós do inventário |
| GET /connections | Conexões cadastradas |
| POST /connections | Criar conexão manual |
| PUT /connections/{id} | Substituir as propriedades editáveis |
| DELETE /connections/{id} | Excluir conexão |
| PUT /positions/{device_id} | Salvar x e y |
| PUT /positions | Salvar lote com device_id, x e y |
| POST /layout/reset | Restaurar organização automática |

Viewer pode consultar. Operator pode organizar, restaurar o mapa e criar ou editar conexões. Administrator também pode excluir conexões. Essa distinção preserva a regra global de DELETE do NetControl. Todas as escritas usam a sessão e a proteção CSRF da API. Os endpoints retornam 401 para ausência de sessão, 403 para permissão ou CSRF, 404 para referências ausentes, 409 para pares duplicados, 422 para entradas inválidas e 503 para indisponibilidade do banco.

## Validação

Execute `bash scripts/validate-stage16.sh` na raiz com as dependências do projeto, Chromium do Playwright e o servidor PostgreSQL de testes acessível. A suíte de regressão inclui ICMP local das etapas anteriores. Os testes da topologia usam apenas registros no banco e chamadas HTTP. A validação da migration parte de um esquema da etapa 15 com um dispositivo cadastrado, dentro do banco temporário.

Os testes Playwright usam API simulada para controlar falhas, perfis e mudanças de status. As capturas ficam em `frontend/test-results/topology-topology-views-at-<largura>/`, nos arquivos `canvas.png`, `details.png` e `connection.png`. As medições de desempenho usam exclusivamente dados sintéticos de teste.
