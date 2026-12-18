import { describe, expect, it } from 'vitest';
import {
  buildKnowledgeGraph,
  computeBacklinks,
  createDailyNote,
  enrichVaultNote,
  formatVaultSummaryForAgents,
  normalizeNoteTitle,
  parseTags,
  parseWikilinks,
} from '../vaultEngine';
import { autoRouteModel, retrieveBrainContext } from '../brainEngine';
import {
  DEFAULT_BRAIN_CONFIG,
  SEED_BRAIN_MEMORIES,
  SEED_FILES,
  SEED_MODELS,
  SEED_PROVIDERS,
  SEED_VAULT_NOTES,
} from '../../data/seedData';
import type { ProviderConfig, VaultNote } from '../../types/ide';

describe('vaultEngine — parseWikilinks & parseTags', () => {
  it('extracts unique wikilinks including aliases and heading anchors while ignoring code blocks', () => {
    const md = [
      '# Nota Teste',
      'Veja [[Arquitetura Synapse]], [[Arquitetura Synapse|Arquitetura]] e [[Ponte Universal de IAs#Provedores|Ponte]].',
      'Também confira [[  Regras de Engenharia  ]] e [[Workflows Multi-Agente]].',
      'Inline code `[[NaoLinkInline]]` deve ser ignorado.',
      '```md',
      '[[NaoLinkBloco]]',
      '```',
    ].join('\n');

    const links = parseWikilinks(md);
    expect(links).toEqual([
      'Arquitetura Synapse',
      'Ponte Universal de IAs',
      'Regras de Engenharia',
      'Workflows Multi-Agente',
    ]);
  });

  it('extracts unique #tags with hyphens/slashes/accents and ignores markdown headings, hex colors, and code fences', () => {
    const md = [
      '# Título Principal',
      '## Subtítulo com #tag-no-titulo',
      'Texto com #arquitetura, #dev/backend, #segurança, #pt-br e duplicata #Arquitetura.',
      'Cor hex #0B0E14 e #161C29 não são tags; URL https://example.com#ancora também não.',
      'Inline `#tag-inline` não entra.',
      '```ts',
      '// #tag-em-codigo não entra',
      '```',
    ].join('\n');

    const tags = parseTags(md);
    expect(tags).toEqual([
      'tag-no-titulo',
      'arquitetura',
      'dev/backend',
      'segurança',
      'pt-br',
    ]);
    expect(tags).not.toContain('0b0e14');
    expect(tags).not.toContain('161c29');
    expect(tags).not.toContain('ancora');
    expect(tags).not.toContain('tag-inline');
    expect(tags).not.toContain('tag-em-codigo');
  });

  it('normalizes note titles case- and accent-insensitively and enriches VaultNote', () => {
    expect(normalizeNoteTitle('  Cérebro & Arquitetura.md  ')).toBe('cerebro & arquitetura');

    const raw: VaultNote = {
      id: 'n1',
      title: 'Teste',
      folder: 'conceitos',
      path: 'conceitos/Teste.md',
      content: 'Ligado a [[Nota Alvo|Alvo]] #obsidian #ia',
      tags: [],
      links: [],
      updatedAt: '2026-12-07T00:00:00.000Z',
    };
    const enriched = enrichVaultNote(raw);
    expect(enriched.links).toEqual(['Nota Alvo']);
    expect(enriched.tags).toEqual(['obsidian', 'ia']);
  });
});

describe('vaultEngine — computeBacklinks & buildKnowledgeGraph', () => {
  const notes: VaultNote[] = [
    enrichVaultNote({
      id: 'n-hub',
      title: 'Hub Central',
      folder: 'arquitetura',
      path: 'arquitetura/Hub Central.md',
      content: '# Hub\n#core\nAponta para [[Guia RAG]] e ignora auto-link [[Hub Central]].',
      tags: [],
      links: [],
      updatedAt: '2026-12-07T10:00:00.000Z',
    }),
    enrichVaultNote({
      id: 'n-rag',
      title: 'Guia RAG',
      folder: 'conceitos',
      path: 'conceitos/Guia RAG.md',
      content: '# RAG\n#core #rag\nParte da estrutura descrita em [[Hub Central|Hub]].',
      tags: [],
      links: [],
      updatedAt: '2026-12-07T10:05:00.000Z',
    }),
    enrichVaultNote({
      id: 'n-orphan',
      title: 'Rascunho Isolado',
      folder: 'daily',
      path: 'daily/Rascunho Isolado.md',
      content: '# Rascunho\n#solto\nNenhuma conexão com outras notas ainda.',
      tags: [],
      links: [],
      updatedAt: '2026-12-07T10:10:00.000Z',
    }),
  ];

  it('computes accurate backlinks with context snippets and excludes self-links', () => {
    const backlinks = computeBacklinks(notes);

    expect(backlinks['n-hub']).toHaveLength(1);
    expect(backlinks['n-hub'][0].sourceId).toBe('n-rag');
    expect(backlinks['n-hub'][0].snippet).toContain('[[Hub Central|Hub]]');

    expect(backlinks['n-rag']).toHaveLength(1);
    expect(backlinks['n-rag'][0].sourceId).toBe('n-hub');

    expect(backlinks['n-orphan']).toHaveLength(0);
  });

  it('builds deterministic graph coordinates, wikilink/tag edges, degrees, and orphan detection', () => {
    const graph = buildKnowledgeGraph(notes, false);

    expect(graph.nodes).toHaveLength(3);
    expect(graph.edges).toHaveLength(2);
    expect(graph.edges.every((e) => e.kind === 'wikilink')).toBe(true);

    for (const node of graph.nodes) {
      expect(node.x).toBeGreaterThanOrEqual(0);
      expect(node.x).toBeLessThanOrEqual(900);
      expect(node.y).toBeGreaterThanOrEqual(0);
      expect(node.y).toBeLessThanOrEqual(600);
    }

    const hub = graph.nodes.find((n) => n.id === 'n-hub')!;
    const orphan = graph.nodes.find((n) => n.id === 'n-orphan')!;
    expect(hub.degree).toBe(2);
    expect(hub.isOrphan).toBe(false);
    expect(orphan.degree).toBe(0);
    expect(orphan.isOrphan).toBe(true);

    const graphWithTags = buildKnowledgeGraph(notes, true);
    const tagEdges = graphWithTags.edges.filter((e) => e.kind === 'tag');
    expect(tagEdges).toHaveLength(1); // n-hub & n-rag share #core
  });

  it('creates Portuguese daily notes and formats combined Brain + Vault summary for agents', () => {
    const daily = createDailyNote(new Date(2026, 11, 7));
    expect(daily.path).toBe('daily/2026-12-07.md');
    expect(daily.tags).toContain('daily');
    expect(daily.links).toContain('Arquitetura Synapse');

    const digest = formatVaultSummaryForAgents(SEED_VAULT_NOTES, SEED_BRAIN_MEMORIES);
    expect(digest).toContain('## Synapse Brain');
    expect(digest).toContain('## Obsidian Knowledge Vault');
    expect(digest).toContain('[[Arquitetura Synapse]]');
    expect(digest).toContain('[[Ponte Universal de IAs]]');
  });
});

describe('brainEngine + Universal AI Bridge integration', () => {
  it('retrieves relevant Obsidian Vault notes inside retrieveBrainContext under strict token budget', () => {
    const tightBudget = 320;
    const res = retrieveBrainContext(
      'Ponte Universal de IAs Codex CLI DeepSeek Groq OpenRouter',
      SEED_BRAIN_MEMORIES,
      SEED_FILES,
      { ...DEFAULT_BRAIN_CONFIG, maxInjectedTokens: tightBudget },
      SEED_VAULT_NOTES
    );

    expect(res.estimatedTokens).toBeLessThanOrEqual(tightBudget);
    expect(res.vaultSnippets && res.vaultSnippets.length).toBeGreaterThan(0);
    expect(res.vaultSnippets![0].title).toBe('Ponte Universal de IAs');
    expect(res.injectedPrompt).toContain('Notas do Vault (Obsidian)');
  });

  it('seeds all 12 Universal AI Bridge providers and routes connected DeepSeek/Codex models', () => {
    expect(SEED_PROVIDERS).toHaveLength(12);
    const ids = new Set(SEED_PROVIDERS.map((p) => p.id));
    for (const expected of [
      'openai',
      'anthropic',
      'gemini',
      'ollama',
      'claude-code',
      'codex-cli',
      'gemini-cli',
      'deepseek',
      'groq',
      'openrouter',
      'xai',
      'custom',
    ]) {
      expect(ids.has(expected as ProviderConfig['id'])).toBe(true);
    }

    const withDeepSeek: ProviderConfig[] = SEED_PROVIDERS.map((p) =>
      p.id === 'deepseek' ? { ...p, apiKey: 'sk-test', status: 'connected' } : p
    );
    const eco = autoRouteModel('Traduza "good morning" para PT-BR', SEED_MODELS, withDeepSeek);
    expect(eco.tier).toBe('eco');
    expect(eco.modelId).toBe('deepseek-chat');

    const withCodex: ProviderConfig[] = SEED_PROVIDERS.map((p) =>
      p.id === 'codex-cli' ? { ...p, status: 'connected' } : p
    );
    const frontier = autoRouteModel(
      'Audite a segurança OWASP e redesenhe a arquitetura distribuída',
      SEED_MODELS,
      withCodex
    );
    expect(frontier.tier).toBe('frontier');
    expect(frontier.modelId).toBe('codex-cli-local');
    expect(frontier.estimatedSavingsPct).toBe(100);
  });
});
