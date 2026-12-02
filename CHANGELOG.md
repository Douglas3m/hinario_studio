# Changelog — Hinário Studio

## [2.3.8] — 2026-12-01

### Correções de Estabilidade & Performance (Desktop Windows)
- **Correção crítica de travamento no `pywebview`:** atributo `window` do bridge `DesktopJsApi` tornado privado (`_window`), eliminando recursão infinita na árvore WinForms/COM (`AccessibilityObject`) e erros `InvalidCastException` cross-thread na inicialização.
- **Diálogo nativo *Salvar `.hstudio`* na thread STA:** `WinForms.SaveFileDialog` agora é invocado diretamente na thread de UI via `form.Invoke`, evitando bloqueios ao salvar projetos.
- **Servidor HTTP local e WebView2 estáveis:** `StudioHTTPServer` com `daemon_threads`, timeout de socket, `Connection: close` e proteção contra quedas de conexão; cache persistente do WebView2 em `%LOCALAPPDATA%\HinarioStudio\webview_cache`; `PRAGMA wal_checkpoint(TRUNCATE)` ao encerrar.
- **Fluidez na digitação e zoom:** debounce de salvamento de rascunho (`scheduleDraftSave`), throttle via `requestAnimationFrame` no espelhamento da Cópia 2 (`scheduleMirrorCopy2`) e guarda contra loops de `ResizeObserver`.
- **Atualização limpa no instalador:** encerra instâncias antigas de `HinarioStudio.exe` antes de substituir o executável.

## [2.3.7] — 2026-12-01

### Novidades Principais
- **Empacotamento Desktop Windows (`.exe`) de Alta Precisão:** aplicativo standalone 100% offline (`HinarioStudio-2.3.7-win64.exe`), janela nativa Edge WebView2, ícone vetorial transparente `HS`, banco SQLite persistente em `%LOCALAPPDATA%\HinarioStudio\`, abertura direta de arquivos `.hstudio` por linha de comando e diálogo nativo do Windows para salvar `.hstudio`.
- **Projetos / Livros & Formato Exclusivo `.hstudio`:** crie projetos de livro/hinário (ex.: `ARCA`) ou documento único, gerencie páginas (`+ Pág.`, `+ Acervo`, reordenar, duplicar), imprima o livro completo em PDF e salve tudo em 1 único arquivo exclusivo `.hstudio` protegido por assinatura criptográfica **SHA-256** (`HSTUDIO!V1`).
- **Fechamento Seguro com Confirmação:** fechar um projeto ou documento único (`✕` ou `Alt+W`) pergunta se deseja salvar (`.hstudio`, servidor/SQLite ou descartar) e exibe uma tela limpa de mesa de trabalho livre.
- **Cabeçalho & Rodapé Dinâmicos:** 5 estilos prontos (incluindo *Faixa Preta P&B*), bordas/molduras, tipografia independente, 3 slots no rodapé (Esquerda, Centro, Direita), linha extra livre e modo livre arrastável/redimensionável com guias magnéticas.
- **Painel de Camadas estilo InDesign (`F7`):** camadas nomeadas com 8 cores, visibilidade (`👁`), bloqueio (`🔒`), proxy de seleção (`■`), sub-árvore expansível, reordenação por arraste/teclado e empilhamento real (`z-index`).
- **Caixas Livres Dinâmicas (`[T]` ou duplo clique):** desenho livre na folha, 1 clique para digitar imediatamente, 8 alças de redimensionamento, guias magnéticas e ajuste fino por setas (`0.5mm` / `2mm`).
- **Barra Superior Compacta com Popovers:** eliminação da rolagem horizontal com menus flutuantes sob demanda (`Página`, `Tipografia`, `Formatar`) e zoom de `25%` a `300%` com `Ctrl+Roda` e pan.
