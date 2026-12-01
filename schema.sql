-- ==============================================================================
-- SISTEMA EDITORIAL DE HINÁRIO & MATRIZ LÍRICA POLIMÓRFICA
-- Schema SQLite Nativo (WAL Mode + Tabela Acervo Lírico)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS acervo_lirico (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  numero_ordem TEXT,
  titulo TEXT NOT NULL,
  autor TEXT,
  interprete TEXT,
  tom_compasso TEXT,
  tags TEXT,
  estrutura_json TEXT NOT NULL,
  config_editorial_json TEXT NOT NULL,
  atualizado_em DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_acervo_titulo ON acervo_lirico(titulo);
CREATE INDEX IF NOT EXISTS idx_acervo_numero ON acervo_lirico(numero_ordem);
CREATE INDEX IF NOT EXISTS idx_acervo_tags ON acervo_lirico(tags);

-- ==============================================================================
-- AUTENTICAÇÃO E CONTROLE DE ACESSO EDITORIAL
-- ==============================================================================
CREATE TABLE IF NOT EXISTS usuarios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 1,
  criado_em DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_usuarios_username ON usuarios(username);

CREATE TABLE IF NOT EXISTS sessoes (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expira_em DATETIME NOT NULL,
  criado_em DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES usuarios(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessoes_token ON sessoes(token);
CREATE INDEX IF NOT EXISTS idx_sessoes_user_id ON sessoes(user_id);

-- ==============================================================================
-- PROJETOS / LIVROS EDITORIAIS (.hstudio — Múltiplas Páginas em 1 Projeto)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS projetos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'livro',
  autor TEXT,
  descricao TEXT,
  total_paginas INTEGER NOT NULL DEFAULT 1,
  dados_json TEXT NOT NULL,
  atualizado_em DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_projetos_nome ON projetos(nome);
