# PulsoIndustrial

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
