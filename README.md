# BarberApp — FSena Barber

Sistema de agendamento online e gestão multiempresa para barbearias, com portal público para clientes, agenda diária e semanal, controle de equipe/jornadas/ausências, painel financeiro, onboarding guiado, controle de acessos Master/Empresas, modo claro/escuro e paleta de cores extraída da logomarca.

## Desenvolvimento local

```bash
npm install
npm run dev
```

O servidor local sobe em `http://localhost:3000` (redirecionando `/` para `/barberapp/`).

## Build e testes

```bash
npm test
npm run lint
npm run build
```

## Publicação no GitHub Pages

O workflow `.github/workflows/deploy.yml` executa os testes, gera o build (`dist/`) e publica automaticamente no GitHub Pages a cada push na branch `main`.

> **Atenção:** se o nome do novo repositório GitHub for diferente de `barberapp`, ajuste a opção `base` em `vite.config.ts` para `'/nome-do-repositorio/'` antes de publicar.

## Checklist de produção

- Conferir os domínios autorizados em **Firebase Console → Authentication → Settings → Authorized domains**.
- Manter as regras do Firestore (`firestore.rules`) revisadas e sincronizadas com `firebase-blueprint.json`.
- Para deploy via Docker + Nginx HTTPS, definir `POSTGRES_PASSWORD`, `APP_URL` e adicionar os certificados TLS em `deploy/certs/`.
