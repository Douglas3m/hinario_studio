<p align="center">
  <img src="assets/logo.png" alt="Hinário Studio Logo" width="128" height="128" />
</p>

<h1 align="center">Hinário Studio (v2.3.8)</h1>

<p align="center">
  <strong>Sistema Editorial de Diagramação P&amp;B estilo Adobe InDesign</strong><br/>
  Edição direta na folha A4 / A5 Duplo • Camadas • Caixas Livres • Cabeçalho &amp; Rodapé Dinâmicos • Projetos Exclusivos <code>.hstudio</code>
</p>

---

## Principais Recursos

- **Mesa de Trabalho Estilo InDesign (`#2b2b2b`):** folha física rígida A4 Retrato, A4 Paisagem e A5 Duplo (com espelhamento automático em tempo real) e impressão/PDF 100% P&B puro.
- **Edição Direta WYSIWYG na Folha:** clique e digite diretamente nos versos, cabeçalho, rodapé e caixas livres; barra flutuante de grifos (`B`, `U`, `B+U`, `X²`, `X₂`), `Ctrl+Z`/`Ctrl+Y` (60 níveis) e colagem inteligente de letras com higienização de cifras.
- **Caixas Livres Dinâmicas (`T` ou duplo clique):** desenhe caixas em qualquer posição e largura (`mm`), com 8 alças de redimensionamento, guias magnéticas (*Smart Guides*), molduras e ajuste fino por setas (`0.5mm` / `2mm`).
- **Painel de Camadas (`F7`):** camadas nomeadas com cores próprias refletidas nas guias de seleção, visibilidade (`👁`), bloqueio (`🔒`), proxy de seleção (`■`), sub-árvore de blocos e ordem real de sobreposição (`z-index`).
- **Cabeçalho & Rodapé Dinâmicos:** 5 estilos prontos (incluindo *Faixa Preta P&B*), bordas, fontes independentes, 3 slots no rodapé (Esq / Centro / Dir), linha extra livre e modo livre arrastável.
- **Projetos / Livros & Formato Exclusivo `.hstudio`:** reúna 1 documento ou um hinário completo (ex.: `ARCA.hstudio`) em um único arquivo com verificação criptográfica **SHA-256** que somente o Hinário Studio abre com 100% de precisão milimétrica, além de impressão do livro inteiro em PDF e fechamento seguro com confirmação de salvamento.

---

## Download (Windows 64-bit)

Baixe o **Instalador Oficial Windows** (com atalho na Área de Trabalho, Menu Iniciar, associação nativa de arquivos `.hstudio` e desinstalador integrado no Painel de Controle) na página de **[Releases](../../releases/tag/v2.3.8)**:

- **`HinarioStudio-Setup-2.3.8.exe`** *(Instalador Oficial Windows — Recomendado)*
- `HinarioStudio-2.3.8-win64-portable.exe` *(Versão portátil sem instalação)*
- `SHA256SUMS.txt`

> Os dados do acervo e projetos salvos localmente ficam preservados em `%LOCALAPPDATA%\HinarioStudio\database.sqlite`.

---

## Execução em Modo Web (Node.js 22.5+)

```bash
node server.js
# Acesse http://localhost:3005
```

## Compilar o Instalador `.exe` Localmente (Python 3.11+ + PyInstaller + pywebview)

```bash
python build_installer.py
```
