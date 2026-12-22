# Outro eu

App de hábitos e diário, instalável no celular (PWA). Sem servidor: os dados ficam no IndexedDB do aparelho e saem dele só pelo backup que a pessoa faz.

- `index.html`, `style.css`, `app.js`: telas e regras
- `store.js`: gravação no aparelho
- `backup.js`: formato do arquivo de backup
- `sw.js`: uso sem internet. **Aumente `VERSION` a cada publicação.**

Publicado pelo GitHub Pages a partir da raiz do branch `main`. Para testar localmente: `npx http-server .`

Nunca coloque backups ou dados pessoais neste repositório: ele é público.
