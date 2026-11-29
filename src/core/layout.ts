import { html, type SafeHtml } from './html.ts';

/** Página mínima, sem JavaScript no navegador. Módulos montam o corpo e chamam `layout`. */
export function layout(opts: { title: string; body: SafeHtml }): string {
  return html`<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${opts.title}</title>
</head>
<body>
<main>
${opts.body}
</main>
</body>
</html>
`.value;
}
