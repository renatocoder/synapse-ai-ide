import type {
  AIModel,
  BrainConfig,
  BrainMemoryItem,
  ChatMessage,
  IDEFile,
  ProviderConfig,
  UsageRecord,
  VaultNote,
  WorkflowDefinition,
} from '../types/ide';
import { enrichVaultNote } from '../services/vaultEngine';

export const SEED_PROVIDERS: ProviderConfig[] = [
  {
    id: 'claude-code',
    name: 'Claude Code CLI',
    apiKey: '',
    baseUrl: 'local://claude-cli',
    enabled: true,
    status: 'demo',
    statusMessage:
      'CLI Local — detecte via claude.exe para usar sua assinatura Claude Code ($0 API adicional).',
  },
  {
    id: 'codex-cli',
    name: 'OpenAI Codex CLI',
    apiKey: '',
    baseUrl: 'local://codex-cli',
    enabled: true,
    status: 'demo',
    statusMessage:
      'CLI Local — detecte codex.exe para usar sua assinatura OpenAI Codex ($0 API adicional).',
  },
  {
    id: 'gemini-cli',
    name: 'Gemini CLI',
    apiKey: '',
    baseUrl: 'local://gemini-cli',
    enabled: true,
    status: 'demo',
    statusMessage:
      'CLI Local — detecte o binário `gemini` no PATH para execução local direta.',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    apiKey: '',
    baseUrl: 'https://api.openai.com',
    enabled: true,
    status: 'demo',
    statusMessage: 'Modo Demo ativo — insira sua API Key para chamadas reais.',
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    apiKey: '',
    baseUrl: 'https://api.anthropic.com',
    enabled: true,
    status: 'demo',
    statusMessage: 'Modo Demo ativo — insira sua API Key para chamadas reais.',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    apiKey: '',
    baseUrl: 'https://generativelanguage.googleapis.com',
    enabled: true,
    status: 'demo',
    statusMessage: 'Modo Demo ativo — insira sua API Key para chamadas reais.',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    apiKey: '',
    baseUrl: 'https://api.deepseek.com',
    enabled: true,
    status: 'demo',
    statusMessage:
      'API OpenAI-compatível de altíssimo custo-benefício (DeepSeek V3 / R1).',
  },
  {
    id: 'groq',
    name: 'Groq',
    apiKey: '',
    baseUrl: 'https://api.groq.com/openai',
    enabled: true,
    status: 'demo',
    statusMessage:
      'Inferência ultra-rápida em LPU para modelos Llama e Mixtral.',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    apiKey: '',
    baseUrl: 'https://openrouter.ai/api',
    enabled: true,
    status: 'demo',
    statusMessage:
      'Gateway unificado com acesso a 200+ modelos via uma única API Key.',
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    apiKey: '',
    baseUrl: 'https://api.x.ai',
    enabled: true,
    status: 'demo',
    statusMessage:
      'API oficial da xAI para modelos Grok com contexto amplo.',
  },
  {
    id: 'ollama',
    name: 'Ollama Local',
    apiKey: '',
    baseUrl: 'http://localhost:11434',
    enabled: true,
    status: 'demo',
    statusMessage: 'Localhost — clique em Testar Conexão se o Ollama estiver rodando.',
  },
  {
    id: 'custom',
    name: 'Custom OpenAI-Compatible',
    apiKey: '',
    baseUrl: '',
    enabled: true,
    status: 'demo',
    statusMessage:
      'Configure Base URL (ex.: http://localhost:1234 para LM Studio, vLLM, Together ou Perplexity).',
  },
];

export const SEED_MODELS: AIModel[] = [
  {
    id: 'claude-code-session',
    providerId: 'claude-code',
    name: 'Claude Code Session',
    apiModelId: 'claude-code',
    contextWindow: '200K',
    inputPricePer1M: 0,
    outputPricePer1M: 0,
    enabled: true,
    description:
      'Usa diretamente sua sessão local do Claude Code CLI — $0 API adicional via assinatura Claude Code.',
    tags: ['Claude Code', 'Assinatura', '$0 API'],
  },
  {
    id: 'codex-cli-local',
    providerId: 'codex-cli',
    name: 'Codex CLI (Local)',
    apiModelId: 'codex',
    contextWindow: '200K',
    inputPricePer1M: 0,
    outputPricePer1M: 0,
    enabled: true,
    description:
      'Executa tarefas diretamente pelo OpenAI Codex CLI local (codex.exe) — $0 API adicional.',
    tags: ['Codex CLI', 'Assinatura', '$0 API'],
  },
  {
    id: 'gemini-cli-local',
    providerId: 'gemini-cli',
    name: 'Gemini CLI (Local)',
    apiModelId: 'gemini',
    contextWindow: '1M',
    inputPricePer1M: 0,
    outputPricePer1M: 0,
    enabled: true,
    description:
      'Executa prompts via binário local Gemini CLI com acesso ao contexto do projeto.',
    tags: ['Gemini CLI', '1M Contexto', '$0 API'],
  },
  {
    id: 'gpt-4o',
    providerId: 'openai',
    name: 'GPT-4o',
    apiModelId: 'gpt-4o',
    contextWindow: '128K',
    inputPricePer1M: 2.5,
    outputPricePer1M: 10.0,
    enabled: true,
    description: 'Modelo multimodal versátil para raciocínio geral e síntese.',
    tags: ['Geral', 'Rápido', 'Multimodal'],
  },
  {
    id: 'o3-mini',
    providerId: 'openai',
    name: 'o3-mini',
    apiModelId: 'o3-mini',
    contextWindow: '200K',
    inputPricePer1M: 1.1,
    outputPricePer1M: 4.4,
    enabled: true,
    description: 'Raciocínio lógico otimizado para código, triagem e análise técnica.',
    tags: ['Reasoning', 'Código'],
  },
  {
    id: 'claude-3-7-sonnet',
    providerId: 'anthropic',
    name: 'Claude 3.7 Sonnet',
    apiModelId: 'claude-3-7-sonnet-latest',
    contextWindow: '200K',
    inputPricePer1M: 3.0,
    outputPricePer1M: 15.0,
    enabled: true,
    description: 'Excelente para arquitetura de software, code review e agentes.',
    tags: ['Código', 'Agentes', 'Precisão'],
  },
  {
    id: 'claude-3-5-haiku',
    providerId: 'anthropic',
    name: 'Claude 3.5 Haiku',
    apiModelId: 'claude-3-5-haiku-latest',
    contextWindow: '200K',
    inputPricePer1M: 0.8,
    outputPricePer1M: 4.0,
    enabled: true,
    description: 'Baixíssima latência e custo reduzido para classificação e extração.',
    tags: ['Rápido', 'Econômico'],
  },
  {
    id: 'gemini-2-5-pro',
    providerId: 'gemini',
    name: 'Gemini 2.5 Pro',
    apiModelId: 'gemini-2.5-pro',
    contextWindow: '1M',
    inputPricePer1M: 1.25,
    outputPricePer1M: 10.0,
    enabled: true,
    description: 'Janela de contexto massiva de 1M tokens e raciocínio profundo.',
    tags: ['1M Contexto', 'Arquitetura'],
  },
  {
    id: 'gemini-2-5-flash',
    providerId: 'gemini',
    name: 'Gemini 2.5 Flash',
    apiModelId: 'gemini-2.5-flash',
    contextWindow: '1M',
    inputPricePer1M: 0.15,
    outputPricePer1M: 0.6,
    enabled: true,
    description: 'Alta vazão e custo mínimo para pipelines RAG e automações.',
    tags: ['Ultra Rápido', 'Econômico'],
  },
  {
    id: 'deepseek-chat',
    providerId: 'deepseek',
    name: 'DeepSeek Chat (V3)',
    apiModelId: 'deepseek-chat',
    contextWindow: '64K',
    inputPricePer1M: 0.27,
    outputPricePer1M: 1.1,
    enabled: true,
    description: 'Excelente qualidade em código e PT-BR por uma fração do custo de fronteira.',
    tags: ['Ultra Econômico', 'Código', 'V3'],
  },
  {
    id: 'deepseek-reasoner',
    providerId: 'deepseek',
    name: 'DeepSeek Reasoner (R1)',
    apiModelId: 'deepseek-reasoner',
    contextWindow: '64K',
    inputPricePer1M: 0.55,
    outputPricePer1M: 2.19,
    enabled: true,
    description: 'Cadeia de raciocínio profundo (R1) com ótimo custo-benefício para arquitetura.',
    tags: ['Reasoning', 'R1', 'Econômico'],
  },
  {
    id: 'groq-llama-3-3-70b',
    providerId: 'groq',
    name: 'Groq Llama 3.3 70B',
    apiModelId: 'llama-3.3-70b-versatile',
    contextWindow: '128K',
    inputPricePer1M: 0.59,
    outputPricePer1M: 0.79,
    enabled: true,
    description: 'Centenas de tokens/s em LPU dedicada para respostas instantâneas e baratas.',
    tags: ['Ultra Rápido', 'LPU', 'Econômico'],
  },
  {
    id: 'openrouter-auto',
    providerId: 'openrouter',
    name: 'OpenRouter Auto',
    apiModelId: 'openrouter/auto',
    contextWindow: '200K',
    inputPricePer1M: 1.0,
    outputPricePer1M: 3.0,
    enabled: true,
    description: 'Roteador dinâmico OpenRouter com fallback automático entre múltiplos provedores.',
    tags: ['Multi-Modelo', 'Gateway', 'Auto'],
  },
  {
    id: 'grok-3',
    providerId: 'xai',
    name: 'Grok 3',
    apiModelId: 'grok-3',
    contextWindow: '131K',
    inputPricePer1M: 3.0,
    outputPricePer1M: 15.0,
    enabled: true,
    description: 'Modelo principal da xAI para raciocínio técnico e análise em profundidade.',
    tags: ['xAI', 'Raciocínio', 'Fronteira'],
  },
  {
    id: 'llama-3-3-70b',
    providerId: 'ollama',
    name: 'Llama 3.3 70B',
    apiModelId: 'llama3.3:70b',
    contextWindow: '128K',
    inputPricePer1M: 0,
    outputPricePer1M: 0,
    enabled: true,
    description: 'Execução local privada sem custo por token via Ollama.',
    tags: ['Local', 'Privacidade', '$0'],
  },
  {
    id: 'qwen-2-5-coder-14b',
    providerId: 'ollama',
    name: 'Qwen 2.5 Coder 14B',
    apiModelId: 'qwen2.5-coder:14b',
    contextWindow: '64K',
    inputPricePer1M: 0,
    outputPricePer1M: 0,
    enabled: true,
    description: 'Modelo local especializado em refatoração, testes e diffs.',
    tags: ['Local', 'Código', '$0'],
  },
  {
    id: 'custom-local-llm',
    providerId: 'custom',
    name: 'Custom OpenAI Endpoint',
    apiModelId: 'local-model',
    contextWindow: '64K',
    inputPricePer1M: 0,
    outputPricePer1M: 0,
    enabled: true,
    description: 'Conecte LM Studio, vLLM, Together, Perplexity ou qualquer endpoint `/v1/chat/completions`.',
    tags: ['Custom', 'LM Studio', 'vLLM'],
  },
];

export const DEFAULT_BRAIN_CONFIG: BrainConfig = {
  enabled: true,
  autoLearn: true,
  maxInjectedTokens: 600,
  topK: 5,
  autoRouteCost: true,
  economicHistoryLimit: 6,
  cacheEnabled: true,
};

const nowIso = new Date().toISOString();

export const SEED_BRAIN_MEMORIES: BrainMemoryItem[] = [
  {
    id: 'brain-mem-1',
    category: 'rule',
    title: 'Idioma PT-BR com rigor técnico',
    content:
      'Sempre responder em Português (PT-BR) claro e objetivo, preservando termos técnicos consolidados em inglês (ex.: IPC, RAG, diff, streaming).',
    tags: ['idioma', 'pt-br', 'estilo'],
    pinned: true,
    usageCount: 14,
    createdAt: nowIso,
    updatedAt: nowIso,
  },
  {
    id: 'brain-mem-2',
    category: 'rule',
    title: 'Segurança e proteção de segredos',
    content:
      'Nunca expor API keys, tokens de autenticação ou variáveis sensíveis em logs, commits, prompts públicos ou saídas de workflow.',
    tags: ['seguranca', 'owasp', 'secrets'],
    pinned: true,
    usageCount: 11,
    createdAt: nowIso,
    updatedAt: nowIso,
  },
  {
    id: 'brain-mem-3',
    category: 'architecture',
    title: 'Arquitetura Desktop Synapse AI IDE',
    content:
      'Stack oficial: Electron (main + preload com contextIsolation), React 18, TypeScript estrito, Vite, Tailwind CSS, Zustand e React Flow para grafos DAG paralelos.',
    tags: ['arquitetura', 'electron', 'react', 'typescript'],
    pinned: false,
    usageCount: 9,
    createdAt: nowIso,
    updatedAt: nowIso,
  },
  {
    id: 'brain-mem-4',
    category: 'preference',
    title: 'Economia ativa de tokens e custo',
    content:
      'Priorizar modelos rápidos/locais (Ollama, DeepSeek, Groq ou Gemini 2.5 Flash) em tarefas simples, manter cache determinístico ativo e limitar o contexto injetado pelo Cérebro a ~600 tokens.',
    tags: ['tokens', 'custo', 'router', 'cache'],
    pinned: false,
    usageCount: 7,
    createdAt: nowIso,
    updatedAt: nowIso,
  },
  {
    id: 'brain-mem-5',
    category: 'fact',
    title: 'Sincronização Universal (CLAUDE.md, AGENTS.md, GEMINI.md)',
    content:
      'As memórias do Synapse Brain e o índice do Obsidian Vault sincronizam simultaneamente para CLAUDE.md, AGENTS.md e GEMINI.md mantendo todas as IAs alinhadas.',
    tags: ['claude-code', 'codex', 'gemini-cli', 'obsidian'],
    pinned: false,
    usageCount: 6,
    createdAt: nowIso,
    updatedAt: nowIso,
  },
];

export const SEED_VAULT_NOTES: VaultNote[] = [
  enrichVaultNote({
    id: 'vault-arquitetura-synapse',
    title: 'Arquitetura Synapse',
    folder: 'arquitetura',
    path: 'arquitetura/Arquitetura Synapse.md',
    pinned: true,
    updatedAt: nowIso,
    tags: [],
    links: [],
    content: `# Arquitetura Synapse AI IDE

#arquitetura #electron #synapse

> [!NOTE] Hub centralizado de IA com **Obsidian Knowledge Vault**, **Cérebro RAG**, **Workflows Paralelos** e **Ponte Universal de IAs**.

## Pilares do Sistema
- **Desktop Seguro (Electron IPC)**: \`main.cjs\` + \`preload.cjs\` com \`contextIsolation\` e chamadas HTTP/SSE sem CORS.
- **[[Ponte Universal de IAs]]**: conecta 12 provedores (CLIs locais como Claude Code, Codex CLI, Gemini CLI + Ollama + APIs cloud).
- **[[Workflows Multi-Agente]]**: execução topológica paralela via \`Promise.all\`, ferramentas reais e ramificação condicional.
- **[[Economia de Tokens & Cache]]**: orçamento enxuto no Cérebro, Auto-Router econômico e cache determinístico local ($0 em hits).

## Governança & Qualidade
- Todas as decisões seguem as [[Regras de Engenharia]] e são sincronizadas com \`CLAUDE.md\`, \`AGENTS.md\` e \`GEMINI.md\`.
- Registros diários de evolução ficam em [[2026-12-07]].
`,
  }),
  enrichVaultNote({
    id: 'vault-ponte-universal',
    title: 'Ponte Universal de IAs',
    folder: 'ia',
    path: 'ia/Ponte Universal de IAs.md',
    pinned: true,
    updatedAt: nowIso,
    tags: [],
    links: [],
    content: `# Ponte Universal de IAs

#ia #claude-code #codex #ollama #bridge

> [!TIP] Use sua assinatura local do **Claude Code CLI**, **OpenAI Codex CLI** ou **Ollama** com **$0 de custo adicional de API**, lado a lado com DeepSeek, Groq, OpenRouter, xAI, OpenAI, Anthropic e Gemini.

## Provedores Suportados (12)
1. **CLIs Locais ($0 API extra)**: Claude Code (\`claude.exe\`), OpenAI Codex (\`codex.exe\`), Gemini CLI (\`gemini\`) e Ollama Local.
2. **APIs Ultra-Econômicas**: DeepSeek V3/R1, Groq LPU e Gemini 2.5 Flash — integradas ao Auto-Router de [[Economia de Tokens & Cache]].
3. **APIs de Fronteira & Gateways**: Anthropic Claude 3.7, OpenAI GPT-4o / o3-mini, Gemini 2.5 Pro, xAI Grok 3, OpenRouter e Endpoint Custom (LM Studio / vLLM).

## Sincronização de Contexto
- Um clique sincroniza o Cérebro + Vault de [[Arquitetura Synapse]] para \`CLAUDE.md\`, \`AGENTS.md\` e \`GEMINI.md\`.
- Modelos podem ser combinados livremente na **Arena Multi-IA** ou em [[Workflows Multi-Agente]].
`,
  }),
  enrichVaultNote({
    id: 'vault-workflows-multi-agente',
    title: 'Workflows Multi-Agente',
    folder: 'conceitos',
    path: 'conceitos/Workflows Multi-Agente.md',
    pinned: false,
    updatedAt: nowIso,
    tags: [],
    links: [],
    content: `# Workflows Multi-Agente (DAG Paralelo)

#workflows #agentes #automacao

## Execução por Camadas Topológicas
- O motor agrupa nós independentes na mesma camada e dispara todos simultaneamente via \`Promise.all\`.
- Exemplo: *Security Audit* (Claude 3.7) e *Performance Review* (Gemini 2.5 Pro) rodam em paralelo dentro da [[Arquitetura Synapse]].

## Ferramentas Reais & Condições
- **HTTP Tool**: requisições GET/POST/PUT sem CORS via processo principal do Electron.
- **Shell Tool**: comandos locais (ex.: \`git status --short\`) com timeout e limite de saída.
- **ReadFile & Brain Vector RAG**: lê arquivos do projeto ou consulta o Cérebro + Vault automaticamente.
- **Condições Reais**: operadores \`non_empty\`, \`contains\`, \`not_contains\`, \`regex\` e \`length_gt\` marcam ramos inativos como \`skipped\`.

## Boas Práticas
- Combine com [[Ponte Universal de IAs]] para escolher o melhor modelo por nó e siga as [[Regras de Engenharia]].
`,
  }),
  enrichVaultNote({
    id: 'vault-economia-tokens',
    title: 'Economia de Tokens & Cache',
    folder: 'conceitos',
    path: 'conceitos/Economia de Tokens & Cache.md',
    pinned: true,
    updatedAt: nowIso,
    tags: [],
    links: [],
    content: `# Economia de Tokens & Cache

#tokens #custo #cache #rag

> [!NOTE] Redução estrutural de até **70–95%** no consumo de tokens sem perder qualidade técnica.

## Quatro Camadas de Economia
- **Cérebro Enxuto (TF-IDF + Tag Boost)**: injeta apenas memórias fixadas e trechos relevantes do Vault/Workspace dentro de \`maxInjectedTokens\` (~600 tok).
- **Auto-Router Econômico**: direciona perguntas simples para Ollama local ($0), Gemini 2.5 Flash, DeepSeek ou Groq, reservando Claude Code / Codex / Sonnet para tarefas complexas via [[Ponte Universal de IAs]].
- **Janela Econômica de Histórico**: compacta turnos antigos em um resumo de 1 linha preservando as mensagens recentes.
- **Cache Local Determinístico**: TTL de 24h com cap LRU de 100 entradas — hits retornam em 4ms com **$0**.

## Integração
- Funciona tanto na Chatbar Central quanto nos nós LLM de [[Workflows Multi-Agente]] na [[Arquitetura Synapse]].
`,
  }),
  enrichVaultNote({
    id: 'vault-regras-engenharia',
    title: 'Regras de Engenharia',
    folder: 'regras',
    path: 'regras/Regras de Engenharia.md',
    pinned: true,
    updatedAt: nowIso,
    tags: [],
    links: [],
    content: `# Regras de Engenharia

#regras #seguranca #qualidade

## Checklist Obrigatório
- [x] Nunca expor API keys, tokens ou credenciais em logs, diffs ou repositórios Git.
- [x] Manter isolamento de erro por nó em [[Workflows Multi-Agente]] para que falhas parciais não travem o app.
- [x] Validar fronteiras de diretório em leituras e gravações de disco na [[Arquitetura Synapse]].
- [ ] Rodar \`npm run typecheck\`, \`npm test\` e \`npm run build\` antes de qualquer release.

## Padrões de Código
- TypeScript estrito sem \`any\` desnecessário e zero variáveis não utilizadas.
- UI e mensagens de erro claras em Português (PT-BR) com termos técnicos padrão.
`,
  }),
  enrichVaultNote({
    id: 'vault-daily-2026-12-07',
    title: '2026-12-07',
    folder: 'daily',
    path: 'daily/2026-12-07.md',
    pinned: false,
    updatedAt: nowIso,
    tags: [],
    links: [],
    content: `# Nota Diária — 2026-12-07

#daily #synapse #release

## Foco do Dia
- [x] Consolidar [[Arquitetura Synapse]] v2 com Streaming SSE e Cérebro RAG.
- [x] Expandir [[Ponte Universal de IAs]] para 12 provedores (CLIs locais + Cloud OpenAI-compatível).
- [x] Ativar **Obsidian Knowledge Vault** com \`[[wikilinks]]\`, backlinks e Grafo de Conhecimento interativo.
- [ ] Revisar métricas de [[Economia de Tokens & Cache]] após os testes de carga.

## Decisões & Aprendizados
- Manter pastas \`.md\` 100% compatíveis com o aplicativo Obsidian desktop permite abrir o mesmo cofre em qualquer ferramenta.
- Sincronizar Brain + Vault em \`CLAUDE.md\`, \`AGENTS.md\` e \`GEMINI.md\` elimina repetição de contexto entre agentes.
`,
  }),
];

export const SEED_WORKFLOWS: WorkflowDefinition[] = [
  {
    id: 'wf-code-review',
    name: 'Code Review Multi-Agent',
    description:
      'Analisa um PR em paralelo (Segurança com Claude 3.7 + Performance com Gemini 2.5 Pro) e consolida com GPT-4o usando o Cérebro.',
    updatedAt: new Date().toISOString(),
    nodes: [
      {
        id: 'cr-trigger',
        type: 'workflowNode',
        position: { x: 40, y: 180 },
        data: {
          label: 'PR Diff Input',
          kind: 'trigger',
          description: 'Recebe o diff ou trecho de código enviado pelo usuário.',
          status: 'idle',
        },
      },
      {
        id: 'cr-sec',
        type: 'workflowNode',
        position: { x: 340, y: 50 },
        data: {
          label: 'Security Audit',
          kind: 'llm',
          modelId: 'claude-3-7-sonnet',
          temperature: 0.2,
          useBrain: true,
          prompt:
            'Audite o código abaixo buscando vulnerabilidades OWASP, vazamento de segredos e validação insegura:\n\n{{input}}',
          description: 'Inspeção de segurança e superfície de ataque (executa em paralelo).',
          status: 'idle',
        },
      },
      {
        id: 'cr-perf',
        type: 'workflowNode',
        position: { x: 340, y: 310 },
        data: {
          label: 'Performance Review',
          kind: 'llm',
          modelId: 'gemini-2-5-pro',
          temperature: 0.3,
          prompt:
            'Analise gargalos de complexidade, queries N+1 e uso de memória no contexto:\n\n{{input}}',
          description: 'Avaliação de latência, complexidade e escalabilidade (executa em paralelo).',
          status: 'idle',
        },
      },
      {
        id: 'cr-consolidator',
        type: 'workflowNode',
        position: { x: 670, y: 180 },
        data: {
          label: 'Lead Consolidator',
          kind: 'llm',
          modelId: 'gpt-4o',
          temperature: 0.3,
          useBrain: true,
          prompt:
            'Consolide os pareceres de segurança e performance em um checklist objetivo com severidade (P0/P1/P2):\n\n{{input}}',
          description: 'Sintetiza múltiplos agentes em um veredito único.',
          status: 'idle',
        },
      },
      {
        id: 'cr-output',
        type: 'workflowNode',
        position: { x: 980, y: 180 },
        data: {
          label: 'Review Report',
          kind: 'output',
          description: 'Relatório final formatado em Markdown pronto para o PR.',
          status: 'idle',
        },
      },
    ],
    edges: [
      { id: 'e-cr-1', source: 'cr-trigger', target: 'cr-sec', animated: true },
      { id: 'e-cr-2', source: 'cr-trigger', target: 'cr-perf', animated: true },
      { id: 'e-cr-3', source: 'cr-sec', target: 'cr-consolidator' },
      { id: 'e-cr-4', source: 'cr-perf', target: 'cr-consolidator' },
      { id: 'e-cr-5', source: 'cr-consolidator', target: 'cr-output' },
    ],
  },
  {
    id: 'wf-rag-docs',
    name: 'RAG Docs Synthesizer',
    description:
      'Executa busca semântica real no Cérebro & Workspace (Brain RAG), valida evidência com condição real e gera resposta com Gemini 2.5 Flash.',
    updatedAt: new Date().toISOString(),
    nodes: [
      {
        id: 'rag-trigger',
        type: 'workflowNode',
        position: { x: 40, y: 170 },
        data: {
          label: 'User Query',
          kind: 'trigger',
          description: 'Pergunta técnica enviada para busca no Cérebro e arquivos locais.',
          status: 'idle',
        },
      },
      {
        id: 'rag-tool',
        type: 'workflowNode',
        position: { x: 320, y: 170 },
        data: {
          label: 'Brain Vector RAG',
          kind: 'tool',
          toolType: 'vector',
          toolName: 'synapse.brain_rag(top_k=5)',
          description: 'Busca TF-IDF real nas memórias do Cérebro e arquivos do workspace.',
          status: 'idle',
        },
      },
      {
        id: 'rag-cond',
        type: 'workflowNode',
        position: { x: 600, y: 170 },
        data: {
          label: 'Relevance Check',
          kind: 'condition',
          conditionOperator: 'contains',
          conditionValue: 'SYNAPSE BRAIN',
          conditionExpr: 'contains("SYNAPSE BRAIN")',
          description: 'Verifica se o Cérebro retornou evidência relevante antes de chamar a LLM.',
          status: 'idle',
        },
      },
      {
        id: 'rag-llm',
        type: 'workflowNode',
        position: { x: 880, y: 170 },
        data: {
          label: 'Grounded Answer',
          kind: 'llm',
          modelId: 'gemini-2-5-flash',
          temperature: 0.2,
          useBrain: true,
          prompt:
            'Responda estritamente com base nos trechos recuperados pelo Cérebro e cite as fontes:\n\n{{input}}',
          description: 'Síntese rápida e econômica fundamentada no contexto recuperado.',
          status: 'idle',
        },
      },
      {
        id: 'rag-output',
        type: 'workflowNode',
        position: { x: 1160, y: 170 },
        data: {
          label: 'Markdown Response',
          kind: 'output',
          description: 'Entrega resposta validada ao usuário.',
          status: 'idle',
        },
      },
    ],
    edges: [
      { id: 'e-rag-1', source: 'rag-trigger', target: 'rag-tool', animated: true },
      { id: 'e-rag-2', source: 'rag-tool', target: 'rag-cond' },
      { id: 'e-rag-3', source: 'rag-cond', sourceHandle: 'true', target: 'rag-llm' },
      { id: 'e-rag-4', source: 'rag-llm', target: 'rag-output' },
    ],
  },
  {
    id: 'wf-incident-triage',
    name: 'Incident Triage Pipeline',
    description:
      'Classifica severidade com o3-mini, consulta runbooks no Cérebro/Workspace e gera diagnóstico de causa raiz com Claude 3.7.',
    updatedAt: new Date().toISOString(),
    nodes: [
      {
        id: 'inc-trigger',
        type: 'workflowNode',
        position: { x: 40, y: 170 },
        data: {
          label: 'Alert Webhook',
          kind: 'trigger',
          description: 'Payload de alerta vindo do PagerDuty/Prometheus.',
          status: 'idle',
        },
      },
      {
        id: 'inc-classify',
        type: 'workflowNode',
        position: { x: 320, y: 170 },
        data: {
          label: 'Classify Severity',
          kind: 'llm',
          modelId: 'o3-mini',
          temperature: 0.1,
          prompt:
            'Classifique a severidade (SEV-1 a SEV-4) e identifique o serviço afetado:\n\n{{input}}',
          description: 'Triagem rápida com modelo de raciocínio.',
          status: 'idle',
        },
      },
      {
        id: 'inc-logs',
        type: 'workflowNode',
        position: { x: 600, y: 170 },
        data: {
          label: 'Fetch Context & Runbooks',
          kind: 'tool',
          toolType: 'vector',
          toolName: 'brain.query_runbooks()',
          description: 'Recupera regras, arquitetura e contexto relevante para o incidente.',
          status: 'idle',
        },
      },
      {
        id: 'inc-rca',
        type: 'workflowNode',
        position: { x: 880, y: 170 },
        data: {
          label: 'Root Cause Summary',
          kind: 'llm',
          modelId: 'claude-3-7-sonnet',
          temperature: 0.2,
          useBrain: true,
          prompt:
            'Gere hipótese de causa raiz, plano de mitigação imediata e rollback seguro:\n\n{{input}}',
          description: 'Diagnóstico detalhado para equipe de plantão.',
          status: 'idle',
        },
      },
      {
        id: 'inc-output',
        type: 'workflowNode',
        position: { x: 1160, y: 170 },
        data: {
          label: 'Slack / Ticket',
          kind: 'output',
          description: 'Resumo pronto para postagem no canal de incidentes.',
          status: 'idle',
        },
      },
    ],
    edges: [
      { id: 'e-inc-1', source: 'inc-trigger', target: 'inc-classify', animated: true },
      { id: 'e-inc-2', source: 'inc-classify', target: 'inc-logs' },
      { id: 'e-inc-3', source: 'inc-logs', target: 'inc-rca' },
      { id: 'e-inc-4', source: 'inc-rca', target: 'inc-output' },
    ],
  },
  {
    id: 'wf-git-diff-review',
    name: 'Git Diff Local Review',
    description:
      'Executa `git status --short` via ferramenta Shell real e envia o estado do repositório para revisão com Claude Code / Claude 3.7.',
    updatedAt: new Date().toISOString(),
    nodes: [
      {
        id: 'git-trigger',
        type: 'workflowNode',
        position: { x: 40, y: 170 },
        data: {
          label: 'Review Trigger',
          kind: 'trigger',
          description: 'Dispara auditoria das alterações locais no repositório atual.',
          status: 'idle',
        },
      },
      {
        id: 'git-shell',
        type: 'workflowNode',
        position: { x: 340, y: 170 },
        data: {
          label: 'Git Status Local',
          kind: 'tool',
          toolType: 'shell',
          toolName: 'git status --short',
          shellCommand: 'git status --short',
          description: 'Executa comando real no diretório do projeto via Electron Shell IPC.',
          status: 'idle',
        },
      },
      {
        id: 'git-llm',
        type: 'workflowNode',
        position: { x: 660, y: 170 },
        data: {
          label: 'Claude Code / 3.7 Review',
          kind: 'llm',
          modelId: 'claude-3-7-sonnet',
          temperature: 0.2,
          useBrain: true,
          prompt:
            'Analise os arquivos modificados abaixo, identifique riscos potenciais e sugira uma mensagem de commit convencional + checklist de validação:\n\n{{input}}',
          description: 'Revisão inteligente orientada pelo Cérebro Synapse.',
          status: 'idle',
        },
      },
      {
        id: 'git-output',
        type: 'workflowNode',
        position: { x: 980, y: 170 },
        data: {
          label: 'Diff Summary',
          kind: 'output',
          description: 'Resumo pronto para commit, PR ou envio ao Claude Code.',
          status: 'idle',
        },
      },
    ],
    edges: [
      { id: 'e-git-1', source: 'git-trigger', target: 'git-shell', animated: true },
      { id: 'e-git-2', source: 'git-shell', target: 'git-llm' },
      { id: 'e-git-3', source: 'git-llm', target: 'git-output' },
    ],
  },
];

function daysAgoIso(daysAgo: number, hour = 14): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, 20, 0, 0);
  return d.toISOString();
}

export function buildSeedUsage(): UsageRecord[] {
  return [
    {
      id: 'seed-1',
      timestamp: daysAgoIso(6, 10),
      providerId: 'anthropic',
      modelId: 'claude-3-7-sonnet',
      source: 'workflow',
      sourceLabel: 'Code Review Multi-Agent',
      inputTokens: 4200,
      outputTokens: 1350,
      costUsd: 0.03285,
      latencyMs: 1840,
      mode: 'demo',
      isSeed: true,
    },
    {
      id: 'seed-2',
      timestamp: daysAgoIso(6, 16),
      providerId: 'gemini',
      modelId: 'gemini-2-5-flash',
      source: 'chat',
      sourceLabel: 'Chatbar Central',
      inputTokens: 1900,
      outputTokens: 820,
      costUsd: 0.000777,
      latencyMs: 520,
      mode: 'demo',
      isSeed: true,
    },
    {
      id: 'seed-3',
      timestamp: daysAgoIso(5, 11),
      providerId: 'openai',
      modelId: 'gpt-4o',
      source: 'workflow',
      sourceLabel: 'Code Review Multi-Agent',
      inputTokens: 3800,
      outputTokens: 1120,
      costUsd: 0.0207,
      latencyMs: 1410,
      mode: 'demo',
      isSeed: true,
    },
    {
      id: 'seed-4',
      timestamp: daysAgoIso(4, 15),
      providerId: 'gemini',
      modelId: 'gemini-2-5-pro',
      source: 'workflow',
      sourceLabel: 'Code Review Multi-Agent',
      inputTokens: 6400,
      outputTokens: 1890,
      costUsd: 0.0269,
      latencyMs: 2150,
      mode: 'demo',
      isSeed: true,
    },
    {
      id: 'seed-5',
      timestamp: daysAgoIso(3, 9),
      providerId: 'openai',
      modelId: 'o3-mini',
      source: 'workflow',
      sourceLabel: 'Incident Triage Pipeline',
      inputTokens: 2700,
      outputTokens: 980,
      costUsd: 0.007282,
      latencyMs: 1120,
      mode: 'demo',
      isSeed: true,
    },
    {
      id: 'seed-6',
      timestamp: daysAgoIso(2, 17),
      providerId: 'ollama',
      modelId: 'qwen-2-5-coder-14b',
      source: 'chat',
      sourceLabel: 'Chatbar Central',
      inputTokens: 3100,
      outputTokens: 1400,
      costUsd: 0,
      latencyMs: 960,
      mode: 'demo',
      isSeed: true,
      savedTokens: 1450,
      savedCostUsd: 0.0142,
    },
    {
      id: 'seed-7',
      timestamp: daysAgoIso(1, 13),
      providerId: 'anthropic',
      modelId: 'claude-3-7-sonnet',
      source: 'workflow',
      sourceLabel: 'Incident Triage Pipeline',
      inputTokens: 5100,
      outputTokens: 1750,
      costUsd: 0.04155,
      latencyMs: 1980,
      mode: 'demo',
      isSeed: true,
    },
    {
      id: 'seed-8',
      timestamp: daysAgoIso(0, 10),
      providerId: 'gemini',
      modelId: 'gemini-2-5-flash',
      source: 'workflow',
      sourceLabel: 'RAG Docs Synthesizer',
      inputTokens: 4600,
      outputTokens: 1200,
      costUsd: 0.00141,
      latencyMs: 610,
      mode: 'demo',
      isSeed: true,
    },
    {
      id: 'seed-9',
      timestamp: daysAgoIso(0, 11),
      providerId: 'openai',
      modelId: 'gpt-4o',
      source: 'chat',
      sourceLabel: 'Chatbar Central',
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      latencyMs: 4,
      mode: 'demo',
      isSeed: true,
      cached: true,
      savedTokens: 2140,
      savedCostUsd: 0.01015,
    },
  ];
}

export const SEED_FILES: IDEFile[] = [
  {
    id: 'file-code-reviewer',
    name: 'code-reviewer.prompt.md',
    path: 'prompts/code-reviewer.prompt.md',
    language: 'markdown',
    content: `# System Prompt — Revisor Sênior de Código

Você é um engenheiro principal especialista em segurança de aplicações, performance e arquitetura limpa.

## Diretrizes de Análise
1. **Segurança (P0)**: Verifique injeção de SQL/XSS, segredos hardcoded, validação de entrada e controle de acesso.
2. **Performance (P1)**: Aponte loops aninhados desnecessários, queries N+1 e alocações em hot paths.
3. **Manutenibilidade (P2)**: Sugira extração de helpers reutilizáveis e tipagem estrita.

## Formato de Saída
- Resumo executivo em 3 bullets
- Achados agrupados por severidade (\`P0\`, \`P1\`, \`P2\`)
- Patch sugerido com bloco de código
`,
  },
  {
    id: 'file-rag-synth',
    name: 'rag-synthesizer.prompt.md',
    path: 'prompts/rag-synthesizer.prompt.md',
    language: 'markdown',
    content: `# System Prompt — Sintetizador RAG

Responda à dúvida técnica **exclusivamente** usando os trechos recuperados do índice vetorial.

- Se a confiança (\`score\`) for menor que \`0.75\`, informe explicitamente a lacuna de documentação.
- Sempre inclua as referências dos documentos citados ao final.
- Mantenha exemplos de código fiéis às APIs descritas nos trechos.
`,
  },
  {
    id: 'file-routing',
    name: 'routing-policy.json',
    path: 'workflows/routing-policy.json',
    language: 'json',
    content: `{
  "version": "2.1",
  "defaultChatModel": "claude-3-7-sonnet",
  "routing": {
    "classification": "gemini-2-5-flash",
    "ecoCloud": "deepseek-chat",
    "ultraFast": "groq-llama-3-3-70b",
    "securityAudit": "claude-3-7-sonnet",
    "longContext": "gemini-2-5-pro",
    "localPrivacy": "qwen-2-5-coder-14b",
    "claudeCodeSubscription": "claude-code-session",
    "codexSubscription": "codex-cli-local"
  },
  "budgetGuard": {
    "monthlyLimitUsd": 25.0,
    "warnAtPercent": 80
  }
}
`,
  },
  {
    id: 'file-rules',
    name: 'system-rules.md',
    path: 'agents/system-rules.md',
    language: 'markdown',
    content: `# Regras Globais dos Agentes

- Responder preferencialmente em Português (PT-BR), mantendo termos técnicos em inglês quando padrão.
- Registrar consumo de tokens, cache hits e economia em todas as execuções de workflow.
- Nunca expor API keys em logs ou artefatos de saída.
`,
  },
];

export const SEED_CHAT_MESSAGES: ChatMessage[] = [
  {
    id: 'msg-welcome',
    role: 'assistant',
    modelId: 'claude-3-7-sonnet',
    providerId: 'anthropic',
    mode: 'demo',
    timestamp: new Date().toISOString(),
    content: `Bem-vindo ao **Synapse AI IDE v2**!

Aqui você centraliza toda a sua operação de IA em um único estúdio com economia real de tokens:
- **Ponte Universal de IAs (12 Provedores)**: conecte Claude Code CLI, OpenAI Codex CLI, Gemini CLI, Ollama local ($0) ou APIs cloud (OpenAI, Anthropic, Gemini, DeepSeek, Groq, OpenRouter, xAI e Custom LM Studio/vLLM).
- **Obsidian Knowledge Vault & Cérebro**: notas interligadas com \`[[wikilinks]]\`, backlinks, Grafo de Conhecimento interativo, RAG local com orçamento enxuto de tokens e sincronização para \`CLAUDE.md\`, \`AGENTS.md\` e \`GEMINI.md\`.
- **Workflows Paralelos com Tools Reais**: grafos DAG executando ramos simultâneos via \`Promise.all\`, ferramentas reais (\`HTTP\`, \`Shell\`, \`File\`, \`Brain RAG\`) e condições com ramificação real.

Experimente digitar uma pergunta abaixo, abrir o **Vault (\`Ctrl+7\`)** ou rodar \`/run Git Diff Local Review\`.`,
  },
];
