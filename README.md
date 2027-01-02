# PulsoIndustrial

## Telemetria de temperatura e vibração

O servidor Express usa o SQLite integrado ao Node.js 24. Por padrão, o painel funciona em **Modo demonstrativo**, com leituras locais identificadas. Em modo integrado, a API fornece temperatura, vibração, histórico e alertas. O dashboard e o modelo 3D recebem essas leituras, enquanto carga, potência, eficiência e demais variáveis continuam demonstrativas.

### Executar com o simulador externo

No PowerShell, inicie o servidor com a ingestão habilitada.

```powershell
$env:PULSO_TELEMETRY_MODE = 'integrated'
$env:PULSO_SENSOR_TOKEN = node -p "require('node:crypto').randomBytes(32).toString('hex')"
npm.cmd start
```

Em outro terminal, configure `PULSO_SENSOR_TOKEN` com o mesmo valor do servidor e execute `npm.cmd run simulate:sensors`. O simulador envia leituras para os 12 equipamentos da **Planta São Paulo #01** a cada 2 segundos e alterna a Motobomba #102 entre leituras dentro e acima dos limites.

Use `npm.cmd run simulate:sensors -- --once` para enviar um lote. Configure `PULSO_SENSOR_URL` para outro endereço, `PULSO_SENSOR_INTERVAL_MS` para outro intervalo ou `PULSO_SENSOR_UNIT` para outra unidade. O endereço padrão é `http://localhost:4200`. Com o build SSR, a porta padrão é 4000 e a renderização SSR local pode ser habilitada com `NG_ALLOWED_HOSTS=localhost`.

O painel identifica a fonte da leitura e sinaliza falhas na API. Uma leitura é marcada como desatualizada quando sua idade ultrapassa o prazo configurado. Ela continua disponível no histórico. O modo integrado mantém as últimas leituras já recebidas em caso de falha na consulta.

Em **Monitoramento**, o painel **Coleta do equipamento** mostra a origem e o horário da última amostra, sua idade, o prazo antes do aviso e o tempo entre os dois registros mais recentes quando ambos vêm da mesma origem. O intervalo vem dos registros brutos do ativo da unidade selecionada, independentemente do período do gráfico. A API entrega esse intervalo em milissegundos no campo `observedIntervalMs` de `GET /api/telemetry/snapshot?cadence=1`. O valor é `null` se faltarem duas leituras consecutivas da mesma origem.

No modo integrado, defina `PULSO_SENSOR_MAX_AGE_SECONDS` no ambiente do servidor e reinicie o processo para configurar o prazo por unidade e ativo. O valor é um objeto JSON com IDs do cadastro e prazos em segundos inteiros positivos. Exemplo ilustrativo de 35 minutos para um sensor com coleta programada a cada 30 minutos:

```powershell
$env:PULSO_SENSOR_MAX_AGE_SECONDS = '{"unit-sp1":{"eq-102":2100}}'
```

Ativos sem configuração e leituras do simulador usam o padrão de 60 segundos do protótipo. O prazo usa o instante de coleta. Escolha o valor considerando a frequência configurada no sensor e a latência esperada de transmissão. O snapshot integrado disponibiliza os prazos configurados da unidade solicitada em `sensorMaxAgeMsByAsset`, em milissegundos. Um JSON inválido no modo integrado é sinalizado na inicialização.

No **Monitoramento**, uma faixa hachurada marca um intervalo entre coletas que ultrapassa o prazo da leitura anterior. A curva é interrompida nesse trecho, sem estimar valores intermediários. O snapshot integrado com `cadence=1` inclui `chartGaps` nos períodos de 1 h, 12 h e 24 h, com os horários `from` e `to` em milissegundos. A API procura lacunas nos registros brutos entre os pontos exibidos e usa a maior lacuna de cada bloco quando a resolução do gráfico reúne várias no mesmo bloco. Leituras atrasadas podem preencher a lacuna. A faixa indica ausência de registros naquele intervalo. A causa precisa ser investigada separadamente.

### Contrato para integração física

O gateway deve converter temperatura para °C e vibração para mm/s, sincronizar o relógio em UTC e enviar cada leitura com um carimbo de coleta estável. Use os identificadores de ativo do [cadastro de equipamentos](src/telemetry/assets.json) e os IDs de unidade `unit-sp1`, `unit-cp2` ou `unit-rj3`.

**Monitoramento → Coleta do equipamento** também mostra quando a API recebeu a última amostra e quanto tempo passou desde a coleta. A API registra `receivedAt` na primeira ingestão aceita e preserva o valor em reenvios. O campo aparece nas respostas que incluem leituras e usa milissegundos desde a época Unix, como `recordedAt`. O banco existente ganha a coluna automaticamente e os registros antigos ficam com `receivedAt: null`. Quando o relógio da origem está à frente do recebimento, o painel indica a divergência de horários. A diferença entre os carimbos inclui o tempo de espera no gateway e possíveis diferenças entre relógios. O prazo de atualização continua baseado no instante da coleta.

Envie `POST /api/telemetry/readings` com `Content-Type: application/json` e `Authorization: Bearer <token>`.

```json
{
  "unitId": "unit-sp1",
  "assetId": "eq-102",
  "recordedAt": "2026-12-16T14:30:00.000Z",
  "temperatureC": 91.7,
  "vibrationMms": 5.03,
  "source": "sensor"
}
```

Substitua a data do exemplo pelo instante de coleta. A API valida números entre −50 e 500 °C e entre 0 e 200 mm/s. Os limites de alerta vêm do cadastro do ativo. Use HTTPS fora do ambiente local e mantenha o token no gateway e no backend. Os endpoints de leitura seguem o acesso público atual do dashboard. Restrinja o acesso na rede ou no proxy antes de expor dados internos.

| Endpoint | Comportamento |
| --- | --- |
| `POST /api/telemetry/readings` | Retorna `201` ao gravar, `200` ao receber uma duplicata idêntica e `409` quando já há outra leitura do mesmo ativo e unidade naquele instante. Reutilize o mesmo corpo ao repetir uma tentativa. |
| `GET /api/telemetry/history` | Recebe `unitId`, `assetId`, `from` inclusivo, `to` exclusivo e `limit` entre 1 e 1000. `from` e `to` usam ISO UTC. Passe `nextFrom` como `from` para avançar uma página. Preserve o `to` ao paginar um intervalo fixo. |
| `GET /api/telemetry/review` | No modo integrado, recebe `unitId`, `assetId`, `range` (`1h`, `12h` ou `24h`), `until` (ISO UTC inclusivo) e `filter` (`all`, `any` ou `both`). Retorna contagens do período e até 100 leituras por página em ordem decrescente. Para consultar leituras anteriores, envie `nextBefore` em `before` até receber `null`, mantendo os demais parâmetros. |
| `GET /api/telemetry/snapshot` | Recebe `unitId`, `assetId` e `range` de `1h`, `12h` ou `24h`. Fornece a leitura mais recente de cada ativo, até 120 amostras para o gráfico selecionado e os últimos 100 alertas, com os abertos primeiro. |

As respostas usam milissegundos desde a época Unix para os instantes das medições e dos alertas. `nextFrom` e `nextBefore` usam ISO UTC ou `null`.

Em **Monitoramento → Ver histórico**, escolha **Acima do limite** para localizar leituras com temperatura ou vibração acima do limite atual do equipamento. **Ambos acima** mostra somente as leituras em que os dois valores ultrapassaram seus limites no mesmo instante. Os totais contam leituras, não episódios de falha. A origem de cada leitura integrada aparece junto ao horário. O filtro considera todos os registros do intervalo, inclusive os que ficaram fora da amostragem do gráfico. Feche e reabra o histórico para atualizar o horário final. A demonstração usa apenas a série local.

Ultrapassar o limite abre um episódio por unidade, ativo e métrica. Uma leitura nova no limite ou abaixo dele encerra o episódio. Leituras atrasadas enriquecem o histórico sem alterar o episódio atual. Marcar um alerta como lido vale para a sessão do painel. O episódio permanece no banco.

Em **Alertas** no modo integrado, o reconhecimento marca a leitura pelo operador e mantém o episódio na aba **Ativos** enquanto estiver em aberto. O **Histórico** mostra episódios encerrados, com horário de abertura, retorno ao limite e duração entre as duas leituras registradas. Essa duração descreve o episódio observado. Ela não confirma operação contínua acima do limite entre as amostras. O modo demonstrativo mantém o fluxo de reconhecimento com dados de exemplo.

O arquivo `telemetry.sqlite` fica no mesmo diretório de dados definido em `PULSO_DATA_DIR` ou, por padrão, em `.pulso-data`. O histórico cresce com a ingestão e não expira automaticamente. Use diretórios separados para testar o simulador e operar com sensores físicos.

Em **Alertas → Agendar manutenção**, o formulário inclui um resumo da ocorrência selecionada. Ao confirmar, a ordem em **Manutenção** mantém uma cópia do valor, do limite, do horário e da origem disponíveis no alerta. Agendamentos manuais continuam sem contexto de alerta. As ordens agendadas continuam armazenadas no navegador, separadas por planta e modo de telemetria.

Quando já existe uma ordem para aquele alerta, a ação **Ver ordem vinculada** abre o detalhe em **Manutenção**, inclusive para ordens concluídas. Um novo episódio do mesmo equipamento pode gerar outra ordem. O vínculo é identificado no armazenamento local e funciona entre telas do painel.

### Testes

- `npm.cmd run test:telemetry` verifica autenticação, validação, duplicatas, separação por unidade, histórico, alertas e persistência após reiniciar a API.
- `npm.cmd test -- --watch=false` verifica o dashboard, incluindo as leituras da API, a sinalização de falhas e a presença do modelo 3D.

## Área do cliente

A rota `/conta` usa a API Express em `/api/auth`. Execute o servidor com Node.js 24. Para servir o build, execute `npm run build` e depois `node dist/pulso-industrial/server/server.mjs`.

As contas e sessões ficam no SQLite em `.pulso-data/accounts.sqlite`. Em produção, configure `PULSO_DATA_DIR` para um diretório persistente, use HTTPS e defina `NODE_ENV=production`. Ao criar uma conta com senha, o cliente recebe uma chave para recuperação. Cada redefinição gera uma nova chave.

Para habilitar o botão do Google, configure `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` e `GOOGLE_REDIRECT_URI` no ambiente do servidor. Cadastre a mesma URI de retorno no cliente OAuth do Google, com o domínio da aplicação e o caminho `/api/auth/google/callback`.

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 21.2.32.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
