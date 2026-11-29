import { describe, expect, it } from 'vitest';
import { escapeHtml, html, raw } from './html.ts';
import { notFoundPage } from './not-found.ts';

describe('html', () => {
  it('escapa dado interpolado', () => {
    const evil = `<script>alert(1)</script>"&'`;
    expect(html`<p>${evil}</p>`.value).toBe('<p>&lt;script&gt;alert(1)&lt;/script&gt;&quot;&amp;&#39;</p>');
  });

  it('não escapa de novo html aninhado nem raw', () => {
    const inner = html`<b>${'a&b'}</b>`;
    expect(html`<p>${inner}${raw('<i>x</i>')}</p>`.value).toBe('<p><b>a&amp;b</b><i>x</i></p>');
  });

  it('achata listas e ignora nulos', () => {
    const items = ['a', '<b>'].map((x) => html`<li>${x}</li>`);
    expect(html`<ul>${items}${null}${undefined}${false}</ul>`.value).toBe(
      '<ul><li>a</li><li>&lt;b&gt;</li></ul>',
    );
  });

  it('escapeHtml cobre os cinco caracteres', () => {
    expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
  });

  it('página 404 é HTML pt-BR fixo', () => {
    expect(notFoundPage).toContain('<html lang="pt-BR">');
    expect(notFoundPage).toContain('Página não encontrada');
  });
});
