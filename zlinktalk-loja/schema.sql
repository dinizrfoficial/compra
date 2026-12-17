CREATE TABLE IF NOT EXISTS pedidos (
  id TEXT PRIMARY KEY,
  criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  situacao TEXT NOT NULL DEFAULT 'pendente',
  modo TEXT NOT NULL,
  metodo TEXT NOT NULL,
  quantidade INTEGER NOT NULL,
  itens TEXT NOT NULL,
  total INTEGER NOT NULL,
  frete INTEGER NOT NULL,
  servico TEXT NOT NULL,
  cep TEXT NOT NULL,
  destinatario TEXT NOT NULL,
  pagamento TEXT,
  atualizado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS pedidos_status ON pedidos(situacao, criado_em);
