# Explicação do projeto

## O que este projeto prova

- Que sei escolher o tipo de teste de desempenho pela pergunta que preciso responder.
- Que transformo "está lento?" em critério de aceite que reprova sozinho.
- Que leio o resultado: onde o sistema degrada, em qual rota, e o que esses números não provam.

## Os cinco tipos

| Tipo | Pergunta que responde | Arquivo | Executor |
|---|---|---|---|
| Smoke | O fluxo e o próprio script funcionam? | `tests/smoke.ts` | `per-vu-iterations` (fechado, trabalho fixo) |
| Carga | Com o tráfego esperado, atende à meta? | `tests/load.ts` | `ramping-vus` (fechado) |
| Estresse | Até onde vai e o que quebra primeiro? | `tests/stress.ts` | `ramping-arrival-rate` (aberto, em degraus) |
| Pico | Aguenta um salto repentino e volta ao normal? | `tests/spike.ts` | `ramping-arrival-rate` (aberto) |
| Resistência (soak) | Degrada com o tempo (memória, tabela crescendo, conexão presa)? | `tests/soak.ts` | `constant-arrival-rate` (aberto) |

A resistência de 90 s é **só demonstração**: vazamento lento aparece em horas (`SOAK_DURATION=4h`).

## Modelo fechado e modelo aberto

- **Fechado** (usuários virtuais): há N pessoas, e cada uma só começa a próxima visita quando termina a anterior. Se a API fica lenta, chegam **menos** requisições: o teste alivia a pressão sozinho e esconde o problema. Serve quando a pergunta é sobre gente usando ao mesmo tempo, com tempo de leitura (`THINK_SECONDS`).
- **Aberto** (taxa de chegada): chegam X visitas por segundo, a API aguentando ou não. É o caso de uma loja na internet: o cliente novo não sabe que o anterior está esperando. O k6 cria usuários virtuais para manter a taxa; quando bate em `maxVUs`, conta `dropped_iterations` (visitas que ele não conseguiu iniciar).

## Por que `thresholds` e não olhar o gráfico

Gráfico depende de quem olha e de quando olha. O threshold é a meta escrita antes da execução, versionada junto do teste, e muda o código de saída do k6 (99), então o CI reprova sem ninguém abrir relatório. O gráfico vem depois, para investigar o porquê.

## Por que p95 e não média

A média mistura o rápido com o lento e some com a cauda. No estresse abaixo, a mediana geral de `http_req_duration` ficou em 24 ms enquanto o p95 passou de 5 s: metade das requisições estava ótima e uma parte esperava segundos. O p95 diz "95 % foram mais rápidas que isto". Para quem cuida dos 5 % restantes, olho também p99 e máximo.

## Prova de que o critério reprova

Smoke com o limite de latência impossível (`P95_MS=1`):

```
  FAIL  http_req_duration  p(95)<1
  FAIL  http_req_duration{name:create_order}  p(95)<1
  FAIL  http_req_duration{name:get_order}  p(95)<1
  PASS  http_req_duration{name:list_products}  p(95)<1
  FAIL  http_req_duration{name:login}  p(95)<1
level=error msg="thresholds on metrics 'http_req_duration, ...' have been crossed"
código de saída: 99
```

`list_products` passou de verdade: não toca o banco e responde em menos de 1 ms. O `npm run test:smoke` devolve o mesmo 99. Para repetir (PowerShell): `$env:P95_MS='1'; npm run test:smoke`.

## O que uma execução mostrou (30/12/2026, Windows 11, k6 2.4.0)

| Cenário | Duração | Requisições | p95 | Erros | Thresholds |
|---|---|---|---|---|---|
| smoke | 7 s | 18 | 86 ms | 0 % | passaram |
| carga | 63 s | 1.270 | 54 ms | 0 % | passaram |
| estresse | 104 s | 12.851 | 7.274 ms (geral) | 0 % | passaram os exigidos; 1.600 visitas descartadas |
| pico | 51 s | 3.093 | 603 ms | 0 % | passaram (pico 660 ms, recuperação 59 ms) |
| resistência | 92 s | 2.255 | 55 ms | 0 % | passaram (começo 57 ms, fim 53 ms) |

Estresse, por degrau (p95 de requisição / p95 até confirmar o pedido):

| Visitas/s | p95 | Confirmação |
|---|---|---|
| 20 | 83 ms | 2,2 s |
| 40 | 2,3 s | 5,3 s |
| 60 | 7,0 s | 12,2 s |
| 80 | 7,5 s | 12,2 s |

O sistema atende 20 visitas/s e não sustenta 40 com folga: em outra execução do mesmo dia o degrau de 40 ficou em 427 ms, ou seja, o ponto de quebra está por ali e varia. Ele fica lento, mas não devolve erro. `login` e `list_products` continuam em milissegundos enquanto `create_order` e `get_order` vão a segundos: o gargalo está no caminho do banco. Não medi CPU nem memória do processo para dizer se é o dynalite ou o acesso da API a ele.

Um pico de 60 visitas/s (`SPIKE_PEAK_RATE=60`) reprovou: p95 de `create_order` em 2,3 s e 129 visitas descartadas, com a recuperação ainda dentro do limite (49 ms).

**A máquina muda o resultado.** Uma rodada feita com a CPU em 100 % (outros programas) reprovou os cinco, até o smoke (p95 de 555 ms). Com a CPU livre, o mesmo código passou. Antes de acusar o sistema, confira quem mais está usando a máquina.

## Por que cada ferramenta

| Ferramenta | Motivo |
|---|---|
| k6 | Pedido nas vagas. Teste como código, executores dos dois modelos, thresholds que viram código de saída. |
| TypeScript | O k6 2 roda `.ts` direto; `tsc --noEmit` com `@types/k6` pega erro de opção e de tipo antes de rodar. |
| Node puro (`scripts/run.mjs`) | Sobe banco e API, roda os cenários e derruba, sem dependência extra. |

## Por que cada padrão

- **`journey`** (`lib/flow.ts`): uma visita completa, a mesma nos cinco. O que muda entre os tipos é só a carga e o critério. Faz login a cada visita, então uma resistência longa não esbarra no token de 1 h.
- **`check`**: confere cada resposta. Sozinho não reprova a execução; quem reprova é o threshold sobre a métrica `checks`.
- **`group` e tag `name`** (`params`): separam as rotas. Sem `name`, cada `GET /orders/<id>` viraria uma métrica diferente.
- **`Idempotency-Key`**: único por usuário virtual e iteração. Só o smoke repete o envio, para conferir que não nasce um segundo pedido sem inflar a carga dos outros.
- **`order_confirmation_time`** (`Trend`): o pedido é assíncrono. O tempo do POST não diz quando o cliente vê o pedido confirmado. É gravado mesmo quando estoura o limite, para pedido travado não melhorar o percentil.
- **Consulta a cada 1 s** (`POLL_SECONDS`): o mesmo da tela. A primeira versão consultava a cada 0,25 s e criava carga que nenhum cliente faz.
- **`sleep`**: aqui é o intervalo entre consultas e o tempo de leitura na carga. `pause` evita que uma API fora do ar vire um laço apertado.
- **`thresholds`** (`lib/thresholds.ts`): limite geral e por rota num lugar só. A linha por rota também é o que faz o k6 imprimir a rota.
- **`tagPhase`** (`lib/phase.ts`): marca o momento do teste (degrau, pico, recuperação, começo e fim), para julgar cada um separado. No pico, os 5 s depois da queda ficam fora da recuperação.
- **Limites "de observação"** (`tests/stress.ts`): `p(95)<600000` nunca reprova; existe para o degrau aparecer no resumo. Só o primeiro degrau é exigido, porque o estresse existe para passar do limite.
- **`envNumber`** (`lib/config.ts`): variável digitada errada interrompe o teste, em vez de virar um limite que nunca reprova.
- **`handleSummary`** (`lib/summary.ts`): grava texto e JSON em `reports/`. Escrito à mão para não importar biblioteca de URL externa.
- **Runner próprio** (`scripts/run.mjs`): os outros repositórios usam `start-server-and-test`. Aqui, no Windows, derrubar a árvore `npm` → shell → `concurrently` falhava de forma intermitente e uma execução aprovada saía com erro. Com os dois servidores como filhos `node` diretos, `kill()` basta e o 99 do k6 chega ao npm. O preço é depender dos caminhos `api/src/server.ts` e `dynalite/cli.js` do app.
  - `waitFor`: espera a porta responder, com limite de 60 s.
  - A checagem de porta ocupada impede testar sem querer uma API que já estava de pé.
  - Um cenário reprovado não esconde os seguintes; o código de saída é o da primeira falha.
  - A saída da API vai para `reports/app.log`, para o log não atrapalhar a medição.

## Limites honestos destes números

- Gerador de carga, API e banco disputam a mesma CPU.
- O banco é o dynalite em memória, não o DynamoDB: sem limite de vazão, sem *throttling*, sem latência de rede e com desempenho próprio. Cada operação nele levou cerca de 25 ms mesmo sem carga.
- Os cinco cenários rodam no mesmo banco, que só cresce; a ordem pode influenciar.
- Uma execução não é amostra: os valores variam entre rodadas, e muito com a máquina ocupada.
- Servem para comparar antes e depois na mesma máquina, não para prometer capacidade.

## O que eu olharia no servidor

CPU e memória do processo, atraso do *event loop*, latência e *throttling* por tabela no DynamoDB, consumo de capacidade, erros 5xx e tamanho da fila do trabalhador. O k6 vê o sintoma por fora; a causa está nessas medidas.

## O que eu faria diferente num projeto real

- Metas tiradas do tráfego e de um SLO combinado, não escolhidas por mim.
- Gerador em máquina separada, ambiente parecido com produção e DynamoDB de verdade.
- Métricas enviadas para Grafana, lado a lado com as do servidor.
- Várias execuções e comparação com a linha de base.
- Resistência de horas, agendada; no CI de cada mudança, só smoke e carga curta.

## Perguntas de entrevista que ele responde

**Qual a diferença entre carga e estresse?** Carga confere a meta no tráfego esperado; estresse passa dele para achar o ponto de quebra e ver como quebra.

**VU ou taxa de chegada?** VU quando o que importa é gente simultânea; taxa quando as chegadas não dependem da resposta. Com VU, um sistema lento recebe menos requisição.

**Por que p95?** A média esconde a cauda, que é onde o usuário reclama.

**O que significa `dropped_iterations`?** O k6 não conseguiu iniciar visitas na taxa pedida, aqui porque as anteriores não terminavam. A carga real foi menor que a planejada.

**O teste passou, o sistema aguenta produção?** Não dá para afirmar: ambiente, dados e banco são outros. Dá para afirmar que não piorou em relação à execução anterior.

**Por que o CI roda só smoke e carga curta?** O runner é compartilhado e instável; estresse ali reprovaria por ruído.

**Como testar o que é assíncrono?** Consultar até sair de `PROCESSING`, com limite de tempo, e medir esse intervalo numa métrica própria.
