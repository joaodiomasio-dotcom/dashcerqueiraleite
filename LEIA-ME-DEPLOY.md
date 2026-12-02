# Deploy no Netlify — Relatório de Produtividade (Cerqueira Leite)

Esta pasta já está pronta para produção no Netlify:

- `public/` — a interface (HTML/CSS/JS), em modo servidor (`/api`).
- `functions/api.mjs` — a API (Netlify Function), com login, usuários, consolidação e cálculos.
- Os dados ficam no **Netlify Blobs** (armazenamento do próprio Netlify, já incluso no plano gratuito), compartilhados por todos os usuários.

> O Netlify não executa .NET. Por isso, em produção no Netlify a API roda como Netlify Function (Node), com **as mesmas rotas e regras** da API .NET do projeto, e o mesmo motor de cálculo validado contra o C#. A versão .NET + Go continua no código para quem quiser hospedar em servidor próprio (Azure, VPS etc.).

## Opção 1 — Netlify CLI (mais rápido)

```bash
cd netlify-deploy            # esta pasta
npm install
npx netlify-cli login
npx netlify-cli deploy --build --prod
```
Na primeira vez a CLI pergunta se quer criar um site novo: responda que sim e escolha o nome.

## Opção 2 — GitHub
1. Suba esta pasta para um repositório no GitHub.
2. No Netlify: **Add new site → Import an existing project →** escolha o repositório.
3. Mantenha as configurações (o `netlify.toml` já define tudo) e clique em **Deploy**.

> O deploy "arrastar e soltar" (Netlify Drop) **não** publica Functions; use a CLI ou o GitHub.

## Primeiro acesso
- Login master: **joaodiomasio@marjo.com** · senha **Eter12:4**.
- Recomendado: troque a senha após o primeiro acesso (menu do usuário → **Alterar senha**) e cadastre os demais usuários em **Usuários**.

## Segurança (recomendado)
- Em **Site configuration → Environment variables**, crie `AUTH_SECRET` com um texto aleatório longo (ex.: 64 caracteres). Ele assina os tokens de login. Se não for criado, o sistema gera e guarda um segredo automaticamente no Blobs.
- O site usa HTTPS automaticamente no Netlify.

## Dados iniciais
A base começa **sem lançamentos, casos ou recebimentos**, mas já com o cadastro de advogados (nome, área, entrada/saída) — os valores pagos começam zerados e são lançados em Configurações › Valores fixos dos advogados, o Calendário de horas de 2026 e as regras de consolidação. O processo começa em **Consolidação → importar a planilha do Time Sheet**.
Se o site já tinha sido publicado antes com dados, use **Dados importados → Apagar todos os dados** para zerar (mantém advogados, calendário, regras e usuários).
