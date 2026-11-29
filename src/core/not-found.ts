import { html } from './html.ts';
import { layout } from './layout.ts';

/**
 * Única página 404: rota desconhecida, `/internal/*` fora do perfil de teste e guarda de gestão.
 * Não ecoa caminho, nome nem pista (ADR 0005 e 0006).
 */
export const notFoundPage: string = layout({
  title: 'Página não encontrada',
  body: html`<h1>Página não encontrada</h1><p>O endereço procurado não existe.</p>`,
});
