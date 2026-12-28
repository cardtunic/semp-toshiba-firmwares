# Semp Toshiba — Softwares de Fábrica (GitHub Pages)

Catálogo estático com busca instantânea por **NE (6 primeiros dígitos do número de série)**, **número de série completo**, **modelo** ou **nome do arquivo USB**, com links diretos para download hospedados em **GitHub Releases** e verificação **SHA-256**.

## Estrutura

- `index.html`, `styles.css`, `app.js` — site estático (sem build step) pronto para GitHub Pages.
- `data.json` — catálogo completo (130 linhas) gerado por `scripts/build_data.py`.
- `data/` — CSV original e auditoria dos links do OneDrive.
- `scripts/build_data.py` — calcula SHA-256, deduplica binários idênticos, prepara `release-assets/` (hardlinks) e gera `data.json`.
- `downloads/` e `release-assets/` — ignorados pelo Git (os binários vão para **GitHub Releases**, não para o histórico Git).

## Como publicar no GitHub + GitHub Pages

1. Crie o repositório (ex.: `semp-toshiba-firmwares`):
   ```bash
   gh repo create semp-toshiba-firmwares --public --source=. --remote=origin
   ```

2. Suba os arquivos deduplicados como assets de uma Release:
   ```bash
   gh release create firmware-v1 ./release-assets/* \
     --title "Semp Toshiba Factory Firmwares v1" \
     --notes "Arquivos deduplicados com SHA-256 verificado em data.json"
   ```

3. Faça commit e push do site:
   ```bash
   git add .
   git commit -m "Initial firmware catalog site"
   git push -u origin main
   ```

4. Ative o **GitHub Pages** em *Settings → Pages → Deploy from a branch (`main` / `/ (root)`)*.

> **Observação:** o arquivo de `LE3278I(A)` (`NE 925039` / `925164`, `install_keypad.img`) estava com acesso negado no OneDrive original e aparece sinalizado como indisponível no site.
