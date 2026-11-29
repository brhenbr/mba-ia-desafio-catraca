import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyBlock,
  extractBlock,
  renderCredentialsBlock,
} from '../../scripts/render-credentials.ts';
import { loadConfig, readDemoCredentials } from '../../src/core/config.ts';

const root = join(import.meta.dirname, '..', '..');
const read = (f: string) => readFileSync(join(root, f), 'utf8');

describe('F00-A09: README e seed derivam da mesma fonte (config/demo-credentials.json)', () => {
  const creds = readDemoCredentials();

  it('o bloco de credenciais do README é exatamente o gerado a partir da fonte', () => {
    const block = extractBlock(read('README.md'));
    expect(block, 'README sem marcadores de credenciais').not.toBeNull();
    expect(block).toBe(renderCredentialsBlock(creds));
  });

  it('o README contém e-mails, senhas e a chave de parceiro da fonte', () => {
    const readme = read('README.md');
    for (const p of [...creds.organizers, creds.participant]) {
      expect(readme).toContain(p.email);
      expect(readme).toContain(p.password);
    }
    expect(readme).toContain(creds.partnerApiKey);
  });

  it('alterar a fonte altera o README gerado e o teste acima passa a falhar até regenerar', () => {
    const changed = { ...creds, partnerApiKey: 'outra-chave-123' };
    const regenerated = applyBlock(read('README.md'), renderCredentialsBlock(changed));
    expect(regenerated).toContain('outra-chave-123');
    expect(regenerated).not.toContain(creds.partnerApiKey);
    expect(extractBlock(regenerated)).not.toBe(renderCredentialsBlock(creds));
  });

  it('a chave de parceiro da configuração é a da fonte, e há 2 organizadores e 1 participante', () => {
    expect(loadConfig({}).partnerApiKey).toBe(creds.partnerApiKey);
    expect(creds.organizers).toHaveLength(2);
    const emails = [...creds.organizers, creds.participant].map((p) => p.email);
    expect(new Set(emails).size).toBe(3);
  });
});

describe('F00-A08: AGENTS.md traz comandos e mapa; o arquivo da ferramenta aponta para ele', () => {
  const agents = read('AGENTS.md');

  it.each(['./catraca up', './catraca down', './catraca reset', './catraca gates', './catraca gates --full', './catraca restart', './catraca audit'])(
    'AGENTS.md documenta %s',
    (cmd) => {
      expect(agents).toContain(cmd);
    },
  );

  it('o mapa de artefatos só aponta para caminhos que existem', () => {
    const paths = [...agents.matchAll(/`((?:docs|src|tests|config|scripts|\.claude)\/[^`<>*]*|catraca|compose\.yaml|Dockerfile)`/g)].map(
      (m) => m[1] as string,
    );
    expect(paths.length).toBeGreaterThan(5);
    for (const p of paths) expect(existsSync(join(root, p)), p).toBe(true);
  });

  it('CLAUDE.md aponta para AGENTS.md', () => {
    expect(read('CLAUDE.md')).toContain('@AGENTS.md');
  });
});
