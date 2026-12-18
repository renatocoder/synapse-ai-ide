# Synapse AI IDE — Contexto do Projeto (`CLAUDE.md`)

**Synapse AI IDE** é um estúdio desktop de orquestração de IA construído com **Electron 33 + React 18 + TypeScript + Vite 6 + Tailwind CSS + Zustand + React Flow + Recharts**. Ele unifica uma Chatbar Central com streaming real, Arena Multi-IA, Workflows Visuais paralelos com ferramentas reais, um **Cérebro Persistente (Brain Memory & Token Saver)**, catálogo de provedores (incluindo sua sessão local do **Claude Code CLI**) e painel de telemetria/economia de tokens.

## Scripts Principais

```bash
npm run dev            # Inicia Vite (porta 5173) + Electron desktop simultaneamente
npm run dev:web        # Apenas servidor Vite web (fallback browser)
npm run dev:electron   # Aguarda :5173 e abre a janela Electron
npm run typecheck      # Verificação estrita TypeScript (tsc --noEmit)
npm run build          # Typecheck + build de produção em dist/
npm run start:electron # Build de produção + execução no Electron
npm test               # Suite de testes unitários com Vitest
```

## Arquitetura do Repositório

- `electron/main.cjs` — Processo principal Electron (Node.js):
  - **Streaming real de IA (`ai:chatStream` -> `ai:streamEvent`)** para **OpenAI** (SSE + `include_usage`), **Anthropic** (SSE `content_block_delta` + usage), **Gemini** (`streamGenerateContent?alt=sse`), **Ollama** (NDJSON) e **Claude Code CLI** (`claude -p --output-format stream-json --include-partial-messages --verbose`).
  - **Proxy não-streaming (`ai:chat`)** e **validação de conexão (`ai:testProvider`)** para todos os 5 provedores, incluindo `claude-code` (`claude --version` + `claude auth status`).
  - **Ferramentas reais de Workflow (zero mocks)**:
    - `tool:http` — `fetch` server-side sem CORS, timeout configurável (padrão 15s), limite de 64KB.
    - `tool:shell` — execução local via `child_process.exec` no workspace atual (timeout padrão 20s, limite de 16KB por stream).
    - `tool:readFile` — leitura segura confinada ao diretório do projeto/pasta aberta (limite 128KB).
  - **Ponte Claude Code (`claude:status`, `claude:sendToSession`, `claude:syncBrainMd`)** — descobre `claude.exe`, lê as 15 sessões mais recentes de `%USERPROFILE%\.claude\projects\**\*.jsonl`, sincroniza o bloco do Cérebro neste `CLAUDE.md` e despacha prompts via `-p --output-format json` ou `--bg --name`.
  - **Persistência & FS** — `storage:load/save` em `userData/synapse-state.json`, `fs:openFolder`, `fs:saveFile`.
- `electron/preload.cjs` — Exposição segura via `contextBridge` em `window.synapseAPI`.
- `src/services/desktopBridge.ts` — Ponte tipada Renderer <-> Main com fallbacks web limpos (streaming real Gemini/Ollama e `runHttpTool` via `fetch` no browser; mensagens claras para recursos exclusivos do Electron).
- `src/services/brainEngine.ts` — Motor cognitivo do **Cérebro Synapse**: recuperação TF/keyword-overlap com orçamento estrito de tokens (`maxInjectedTokens`), priorização de memórias fixadas (`pinned`), Auto-Router econômico por complexidade do prompt, recorte econômico de histórico (`trimConversationHistory`), extração automática de aprendizados (`extractLearningsFromTurn`) e exportação Markdown para `CLAUDE.md`.
- `src/services/responseCache.ts` — Cache local determinístico LRU (até 100 entradas, TTL 24h) que entrega hits instantâneos a `$0` registrando tokens e custos poupados.
- `src/services/aiClient.ts` — Orquestração de completions streaming (`runAICompletionStream`), estimador pré-envio de tokens/custo (`estimatePreSendCost`) e comparação paralela **Arena Multi-IA** (`runArenaComparison`).
- `src/services/workflowRunner.ts` — Execução por camadas topológicas em paralelo (`Promise.all`), ferramentas reais (`http`, `shell`, `readFile`, `vector` via Brain RAG), avaliação real de condições (`non_empty`, `contains`, `not_contains`, `regex`, `length_gt`) e propagação de nós `skipped`.
- `src/types/ide.ts` — Contrato central de tipos (`AIProviderId`, `BrainMemoryItem`, `BrainConfig`, `ClaudeCodeStatus`, `WorkflowNodeData`, `ChatMessage`, `UsageRecord`).
- `src/store/useIDEStore.ts` — Estado global Zustand com hidratação persistida e detecção automática do Claude Code local.
- `src/components/` — Interface dark obsidian (`#0B0E14` / `#111620` / `#161C29` / `#232C3F`):
  - `chat/CentralChatBar.tsx` — Chatbar streaming, estimador de custo pré-envio, toggles de Cérebro/Auto-Router/Arena Multi-IA e envio rápido para Claude Code.
  - `brain/BrainView.tsx` — Gestão de memórias do Cérebro, simulador de recuperação (Live Recall Preview), controles cognitivos e botão de sincronização com `CLAUDE.md`.
  - `claude/ClaudeHandoffModal.tsx` — Modal de handoff para criar/continuar sessões do Claude Code (modo direto ou background `--bg`) com sincronização opcional do Cérebro.
  - `workflows/WorkflowCanvas.tsx` & `CustomWorkflowNode.tsx` — Canvas React Flow com nós `trigger`, `llm` (`useBrain`), `tool` (`http`/`shell`/`readFile`/`vector`), `condition` (saídas `true`/`false`) e `output`.
  - `models/ModelsView.tsx`, `usage/UsageDashboard.tsx`, `editor/PromptEditorView.tsx`, `layout/*`, `common/*`.

## Funcionalidades v2 em Destaque

1. **Streaming Real Multi-Provedor**: Respostas fluindo token a token em tempo real via IPC (`ai:chatStream` / `ai:streamEvent`) para OpenAI, Anthropic, Gemini, Ollama e Claude Code CLI local.
2. **Cérebro Synapse (Memória + Economia de Tokens)**: Injeta apenas memórias relevantes e trechos curtos do workspace respeitando `maxInjectedTokens`, roteia tarefas simples para modelos econômicos/locais, reduz histórico excedente e reaproveita respostas via cache local (`$0`).
3. **Workflows Paralelos com Ferramentas Reais**: Nós independentes rodam simultaneamente em camadas topológicas (`Promise.all`), executando requisições HTTP reais, comandos shell locais, leitura segura de arquivos e busca semântica no Cérebro, com bifurcação condicional verdadeira.
4. **Arena Multi-IA**: Executa 2 a 3 modelos em paralelo para o mesmo prompt e compara respostas, latência e custo lado a lado na conversa.
5. **Ponte Bidirecional com Claude Code**: Detecta automaticamente o `claude.exe` local, lista sessões existentes em `~/.claude/projects/`, usa a assinatura Claude Code como provedor nativo no chat e envia contextos/workflows diretamente para sessões nomeadas ou existentes mantendo o `CLAUDE.md` atualizado.

## Convenções de Desenvolvimento

- Idioma da interface do usuário: **Português do Brasil (pt-BR)**, conciso e técnico.
- Manter separação estrita de segurança Electron (`contextIsolation: true`, `nodeIntegration: false`, validação de caminhos dentro do workspace).
- Nunca remover os marcadores `<!-- SYNAPSE_BRAIN_START -->` e `<!-- SYNAPSE_BRAIN_END -->` abaixo — o Synapse atualiza apenas o conteúdo entre eles, preservando todas as notas manuais acima e abaixo.

<!-- SYNAPSE_BRAIN_START -->
## Synapse Brain — Memória Persistente

_Bloco gerenciado automaticamente pelo Synapse AI IDE (`claude:syncBrainMd`). Clique em "Sincronizar com CLAUDE.md" na aba Cérebro para atualizar com suas memórias ativas._

- **Arquitetura**: Electron 33 + React 18 + Vite 6 + TypeScript + Zustand + React Flow.
- **Idioma**: Toda a UI e copy de produto devem permanecer em Português do Brasil.
- **Segurança**: Ferramentas de disco (`fs:saveFile`, `tool:readFile`) sempre restritas ao workspace ativo; nunca expor `nodeIntegration` no renderer.
- **Economia de Tokens**: Preferir injeção enxuta do Cérebro (orçamento ~600 tokens), cache local de respostas e Auto-Router para tarefas simples.
<!-- SYNAPSE_BRAIN_END -->
