-- Bancos da primeira versão não tinham escolha de cor. Preserve os pedidos antigos.
ALTER TABLE pedidos ADD COLUMN itens TEXT;
