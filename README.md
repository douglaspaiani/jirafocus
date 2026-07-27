# Jira Focus

Painel Next.js para iniciar tarefas do Jira, medir tempo útil e gerar prompts prontos para o Codex.

## Configuração

1. Copie `.env.example` para `.env`.
2. Preencha a URL, e-mail e token da API do Jira Cloud.
3. Preencha `OPENROUTER_API_KEY` para habilitar a geração de prompts.
4. Configure `WORK_SCHEDULE` no formato `HH:mm-HH:mm`, separando múltiplas faixas por vírgula.
5. Instale e execute:

```bash
npm install
npm run dev
```

Abra `http://localhost:3000`. Sem credenciais, o app inicia em modo demonstração.

## Como funciona

- Lista tarefas da categoria **To Do** usando JQL.
- O Play executa a transição configurada para **Em andamento**.
- O cronômetro contabiliza apenas dias úteis e as faixas definidas em `WORK_SCHEDULE`.
- Registros de hoje e do dia útil anterior ficam somente no `localStorage` do navegador.
- O backend envia ao OpenRouter somente o título e a descrição da tarefa. A chave nunca é exposta ao navegador.
- O modelo pode ser alterado por `OPENROUTER_MODEL`; o padrão é `openrouter/auto`.

> Como não há banco, o histórico é específico deste navegador e pode ser perdido ao limpar os dados do site.
