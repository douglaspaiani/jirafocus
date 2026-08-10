type OpenRouterResponse = {
  choices?: Array<{ message?: { content?: string } }>;
  error?: { message?: string };
};

export async function generateTaskPrompt(title: string, description: string) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error("OPENROUTER_API_KEY não configurada no arquivo .env.");

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
      "X-OpenRouter-Title": "Jira Focus"
    },
    body: JSON.stringify({
      model: process.env.OPENROUTER_MODEL || "openrouter/auto",
      temperature: 0.2,
      max_tokens: 1400,
      messages: [
        {
          role: "system",
          content:
            "Você transforma título e descrição de uma tarefa de software em um prompt autossuficiente e objetivo para um agente Codex corrigir ou implementar a tarefa. Não invente requisitos. Preserve todos os detalhes fornecidos. O sistema adicionará o título e o cabeçalho '## Objetivo' automaticamente: comece sua resposta diretamente com o texto do objetivo, sem repetir o título e sem adicionar um cabeçalho de objetivo. Depois, inclua as seções de contexto, critérios verificáveis inferidos somente do texto e instruções para investigar a causa raiz e implementar a menor mudança segura. Não instrua a criar ou executar testes unitários, testes de integração ou qualquer outro teste de código. Quando faltar informação, instrua o Codex a investigar o repositório e declarar premissas. Retorne somente o conteúdo do prompt em português, sem introdução e sem cercas de código."
        },
        {
          role: "user",
          content: `TÍTULO:\n${title}\n\nDESCRIÇÃO:\n${description || "Sem descrição informada."}`
        }
      ]
    }),
    cache: "no-store"
  });

  const data = (await response.json()) as OpenRouterResponse;
  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("OpenRouter recusou a chave. Gere uma nova OPENROUTER_API_KEY, atualize o .env e reinicie o servidor.");
    }
    if (response.status === 402) {
      throw new Error("A conta OpenRouter está sem créditos para gerar o prompt.");
    }
    if (response.status === 429) {
      throw new Error("Limite de requisições do OpenRouter atingido. Tente novamente em alguns instantes.");
    }
    throw new Error(data.error?.message || `OpenRouter respondeu com status ${response.status}.`);
  }
  const prompt = data.choices?.[0]?.message?.content?.trim();
  if (!prompt) throw new Error("O OpenRouter não retornou um prompt.");
  return `# ${title}\n\n## Objetivo\n${prompt}\n\n## Restrição de testes\nNão execute testes unitários, testes de integração nem qualquer outro teste de código.`;
}

export async function generateTaskBranchName(title: string) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error("OPENROUTER_API_KEY não configurada no arquivo .env.");
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
      "X-OpenRouter-Title": "Jira Focus"
    },
    body: JSON.stringify({
      model: process.env.OPENROUTER_MODEL || "openrouter/auto",
      temperature: 0,
      max_tokens: 300,
      messages: [
        {
          role: "system",
          content: "Converta o título completo recebido em um nome de branch Git. Comece obrigatoriamente com hotfix/. Depois do prefixo, use somente letras ASCII minúsculas, números e hífens. Preserve todas as palavras e informações do título, apenas removendo pontuação, acentos e espaços duplicados; não resuma nem omita conteúdo. Retorne somente o nome da branch, sem explicações, aspas ou markdown."
        },
        { role: "user", content: title }
      ]
    }),
    cache: "no-store"
  });
  const data = (await response.json()) as OpenRouterResponse;
  if (!response.ok) throw new Error(data.error?.message || `OpenRouter respondeu com status ${response.status}.`);
  const branch = data.choices?.[0]?.message?.content?.trim().replace(/^`+|`+$/g, "");
  if (!branch?.startsWith("hotfix/") || !/^hotfix\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(branch) || branch.length > 240) {
    throw new Error("A IA não retornou um nome de branch Git válido usando o título completo.");
  }
  return branch;
}
