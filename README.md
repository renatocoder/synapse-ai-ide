<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/hero-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/hero-light.svg">
  <img alt="Synapse AI IDE" src="./assets/hero-dark.svg" width="100%">
</picture>

<br>

Ambiente desktop para orquestração multi-modelo, memória persistente com RAG local sob orçamento de tokens e execução paralela de fluxos de trabalho em DAG, integrado a cofres Markdown (Obsidian) e modelos locais via Ollama.

## Funcionalidades

- **Chatbar Central com Streaming**: respostas em tempo real (SSE / NDJSON) via IPC do Electron para OpenAI, Anthropic, Google Gemini, Ollama local e Claude Code CLI, com estimativa prévia de tokens e custo.
- **Arena Multi-IA**: execução simultânea do mesmo prompt em 2 ou 3 modelos para comparação lado a lado de resposta, latência e consumo.
- **Memória Persistente e RAG Local (`Brain`)**: recuperação por relevância com orçamento estrito de contexto (`maxInjectedTokens`), cache LRU local determinístico (TTL 24h) e roteamento automático de prompts simples para modelos leves ou locais.
- **Workflows Visuais em DAG**: editor em React Flow com execução paralela por camadas topológicas (`Promise.all`), condições (`contains`, `regex`, `length_gt`, `non_empty`) e ferramentas reais (`http`, `shell`, `readFile`, `vector`).
- **Integração com Cofre Markdown (Obsidian) e Claude Code**: leitura segura confinada ao workspace ativo (`contextIsolation: true`, `nodeIntegration: false`) e sincronização delimitada em `CLAUDE.md`.

## Pré-requisitos

- Node.js 20+
- Windows, Linux ou macOS (scripts `.bat` e `.ps1` otimizados para Windows)

## Como executar

```bash
git clone https://github.com/renatocoder/synapse-ai-ide.git
cd synapse-ai-ide
npm install

# Desenvolvimento (Vite + Electron com hot reload)
npm run dev

# Build de produção e abertura no Electron
npm run start:electron
```

No Windows, também é possível iniciar direto pelo `Launch-Synapse-IDE.bat` na raiz do repositório (`--dev`, `--rebuild` ou `--check`).

## Testes e validação

```bash
npm run typecheck          # Verificação estática de tipos (tsc --noEmit)
npm test                   # Suíte unitária (Vitest)
npm run build              # Bundle de produção em dist/
node scripts/smoke-ipc.cjs # Smoke test do processo Electron e IPC
```

## Estrutura do projeto

```text
synapse-ai-ide/
├── electron/
│   ├── main.cjs             # Processo principal (streaming, tools reais, bridge CLI e FS)
│   └── preload.cjs          # contextBridge isolado (window.synapseAPI)
├── scripts/
│   ├── handoff-claude.ps1   # Utilitário CLI para status/dispatch/resume de sessões
│   └── smoke-ipc.cjs        # Verificação rápida de IPC e binários
├── src/
│   ├── components/          # Chatbar, Arena, Cérebro RAG, Workflows DAG, Vault e Métricas
│   ├── services/            # aiClient, brainEngine, vaultEngine, responseCache, workflowRunner
│   ├── store/               # Estado global (Zustand)
│   └── types/               # Contratos TypeScript da IDE
└── Launch-Synapse-IDE.bat   # Inicializador rápido para Windows
```

## Licença

Distribuído sob a licença [MIT](LICENSE).
