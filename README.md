# BarberApp — FSena Barber

Sistema de agendamento online e gestão multiempresa para barbearias, com portal público para clientes, agenda diária e semanal, controle de equipe/jornadas/ausências, painel financeiro, onboarding guiado, controle de acessos Master/Empresas, modo claro/escuro e paleta de cores extraída da logomarca.

## Desenvolvimento local

```bash
npm install
npm run dev
```

O servidor local sobe em `http://localhost:3000` (redirecionando `/` para `/barber/`).

## Build e testes

```bash
npm test
npm run lint
npm run build
```

## Publicação no GitHub Pages

O workflow `.github/workflows/deploy.yml` executa os testes, gera o build (`dist/`) e publica automaticamente no GitHub Pages a cada push na branch `main`.

> **Atenção:**
> - Se o nome do repositório GitHub for diferente de `barber`, ajuste a opção `base` em `vite.config.ts` para `'/nome-do-repositorio/'` antes de publicar.
> - O **GitHub Pages** publica apenas arquivos estáticos (`dist/`), sem executar o servidor Node (`server.ts`). Para manter o frontend no GitHub Pages e ativar o **Assistente Gemini**:
>   1. Publique o servidor Node (`server.ts`) em um provedor com backend (ex.: Render, Railway, Cloud Run ou VPS com Docker) com `GEMINI_API_KEY` e `ALLOWED_ORIGINS=https://ftrsolucoesemtecnologia.github.io`.
>   2. No repositório GitHub, acesse **Settings → Secrets and variables → Actions → Variables** e crie `VITE_ASSISTANT_API_URL` com a URL HTTPS do backend (ex.: `https://sua-api.onrender.com`).
>   3. Rode novamente o workflow **Deploy Vite to GitHub Pages** (ou faça um push na `main`).

## Checklist de produção

- Conferir os domínios autorizados em **Firebase Console → Authentication → Settings → Authorized domains**.
- Manter as regras do Firestore (`firestore.rules`) revisadas e sincronizadas com `firebase-blueprint.json`.
- Para deploy via Docker + Nginx HTTPS, definir `POSTGRES_PASSWORD`, `APP_URL`, `GEMINI_API_KEY` (necessária para o Assistente Gemini) e adicionar os certificados TLS em `deploy/certs/`.
