# Loja Z-Link V6

Página e servidor para a venda de um único produto em **https://zlinktalk.com.br/loja/**. O projeto também funciona na raiz de um domínio separado. A central de suporte que já existe em zlinktalk.com.br fica fora deste repositório.

A loja usa HTML, CSS e JavaScript. O mesmo código da API roda no Node.js com SQLite para desenvolvimento e em um Cloudflare Worker com D1 para hospedagem. O GitHub guarda os arquivos do projeto. A pasta pública sozinha não executa a API de frete e pagamento.

## O que está pronto

- Página responsiva com [demonstração no YouTube](https://www.youtube.com/watch?v=jc0Pdu5FnHY), galeria com ampliação, dúvidas e contato pelo WhatsApp da central.
- Duas cores, **Laranja** e **Amarelo**, com o mesmo preço. O carrinho aceita as duas juntas. As quantidades por cor seguem para o banco e o Mercado Pago, e o frete considera a quantidade total.
- Preço original de R$ 449,90, cartão por R$ 394,90 em até 4 parcelas e Pix por R$ 349,90. Valores em centavos em `public/loja.js`.
- Cotações SuperFrete para uma ou mais unidades. O CEP de postagem é 35300-000. Os serviços iniciais são PAC e Sedex. A SuperFrete pode incluir outras opções conforme o token.
- Checkout com dados de entrega. O servidor recalcula o frete e o total. Cartão usa Checkout Pro, Pix usa a API de pagamentos do Mercado Pago. A loja não recebe o número do cartão.
- Registro dos pedidos, verificação da assinatura das notificações e consulta do pagamento no Mercado Pago. A loja não aprova pagamentos com base nos parâmetros de retorno do navegador.

**Limites da versão atual.** A SuperFrete faz a cotação. A compra de frete, emissão de etiqueta, postagem e acompanhamento são manuais. O sistema não controla estoque, não emite notas fiscais e não envia e-mails automáticos. Valide os serviços na sua conta antes de abrir vendas.

## Abrir no computador

Instale o Node.js 24 LTS. Na raiz do projeto, rode os comandos abaixo.

```sh
npm test
npm start
```

Abra http://127.0.0.1:3000/loja/. O Node cria `pedidos.sqlite` localmente. Os testes usam apenas dados fictícios, sem consultar serviços ou gerar cobranças. Para usar o emulador da Cloudflare, rode `npm ci` e `npx wrangler dev`. O arquivo `.dev.vars` do emulador e o `.env` do Node ficam fora do Git.

A página funciona sem credenciais. Com a integração incompleta a cotação automática ou o pagamento fica indisponível. A opção de contato pelo WhatsApp usa o número público da central. Confira se ele também atende vendas.

## Preparar para publicar

1. Confira as imagens das versões laranja e amarela. A prévia usa duas vistas ilustrativas por cor, geradas com base nas fotos de referência. Para usar as seis fotos originais de cada cor, salve os arquivos em `public/assets/` com prefixo `laranja-` ou `amarelo-` e os sufixos `host.jpg`, `frente.jpg`, `radio.jpg`, `usb.jpg`, `conector.jpg` e `verso.jpg`. Os nomes `host` e `radio` identificam as vistas em ângulo. Use `usb` e `conector` para as laterais. Altere `originais` para `true` em `public/galeria.js` e o arquivo inicial em `public/index.html` para `./assets/laranja-host.jpg`.
2. Confirme o e-mail técnico para a SuperFrete e o contato de privacidade. Inclua a identificação do vendedor, CPF ou CNPJ aplicável, endereço de atendimento, prazos reais de postagem, regras de troca, devolução, garantia e política de privacidade do negócio.
3. Comece com uma conta de teste e um ambiente HTTPS de homologação. Use dados fictícios. Coloque o URL desse ambiente em `LOJA_URL`, com barra final. O servidor precisa ser acessível pelo Mercado Pago para receber notificações.
4. Configure os valores e segredos abaixo. Para Node, copie `.env.example` como `.env`. Para Cloudflare, os parâmetros comuns ficam em `vars` no `wrangler.jsonc` e os segredos ficam no cofre do Worker.
5. No Mercado Pago, habilite o recebimento via Pix e a opção de parcelamento sem juros para o comprador em até 4x. O código limita a quantidade de parcelas. Quem assume os juros é definido na conta. Confira com o vendedor as taxas e o total cobrado.
6. No painel de desenvolvedores do Mercado Pago, configure o evento **Pagamentos** nos Webhooks. Para o endereço final previsto, use `https://zlinktalk.com.br/loja/api/notificacao`. Para homologação, use o endereço equivalente do ambiente de teste. Guarde a assinatura secreta correta para cada ambiente.

| Parâmetro | Uso |
| --- | --- |
| `CEP_ORIGEM` | 35300000 |
| `PESO_KG` | Peso bruto de uma unidade embalada em kg. Divida gramas por 1000. |
| `COMPRIMENTO_CM`, `LARGURA_CM`, `ALTURA_CM` | Dimensões externas da caixa de uma unidade em cm |
| `SUPERFRETE_EMAIL` | E-mail técnico enviado no cabeçalho User-Agent |
| `SUPERFRETE_SERVICOS` | Códigos separados por vírgulas. Padrão `1,2` |
| `SUPERFRETE_AMBIENTE`, `MP_AMBIENTE` | Ambos `sandbox` no teste e ambos `producao` ao liberar vendas |
| `LOJA_URL` | URL HTTPS completa da loja com barra final |
| `SUPERFRETE_TOKEN` | **Segredo** do respectivo ambiente, sem o prefixo Bearer |
| `MP_ACCESS_TOKEN` | **Segredo** Access Token do Mercado Pago do mesmo ambiente |
| `MP_WEBHOOK_SECRET` | **Segredo** de assinatura do webhook da aplicação |

Não envie tokens por mensagem. Não os coloque no GitHub, nos arquivos da pasta pública ou em variáveis expostas ao navegador. Se uma chave vazar, revogue-a e gere outra.

## Criar o repositório independente

Crie um repositório vazio, por exemplo `zlinktalk-loja`, na sua conta GitHub. Extraia os arquivos na raiz do projeto. Confira se o arquivo `.gitignore` está presente antes de adicionar arquivos ao Git. Para uma pasta extraída sem histórico, use os comandos abaixo após substituir SEU_USUARIO pelo dono correto.

```sh
git init -b main
git add .gitignore .env.example package.json package-lock.json public server test migrations schema.sql wrangler.jsonc README.md
git status
git commit -m "Loja Z-Link V6 com SuperFrete e Mercado Pago"
git remote add origin https://github.com/SEU_USUARIO/zlinktalk-loja.git
git push -u origin main
```

Não configure o domínio principal como CNAME deste projeto. Isso pode retirar a central de suporte do ar.

## Hospedar com Cloudflare Workers

A infraestrutura de produção ainda precisa ser criada na conta do responsável. Use um Worker e um banco separados para homologação. A configuração padrão não aponta para nenhum banco nem muda o DNS.

1. Rode `npm ci`, `npx wrangler login` e `npx wrangler d1 create zlinktalk-pedidos`. Se o Wrangler adicionar automaticamente o banco ao arquivo, confira o nome do vínculo. Caso contrário, acrescente o campo abaixo no objeto principal do `wrangler.jsonc`, usando o ID real retornado.

```json
"d1_databases": [
  { "binding": "DB", "database_name": "zlinktalk-pedidos", "database_id": "ID_DO_BANCO" }
],
```

2. Em banco novo, execute `npx wrangler d1 execute zlinktalk-pedidos --remote --file=schema.sql`. Se o banco já existia antes do lançamento das cores, confira o esquema com `PRAGMA table_info(pedidos)`. Somente se faltar a coluna `itens`, aplique uma vez `npx wrangler d1 execute zlinktalk-pedidos --remote --file=migrations/001-cores.sql`. O SQLite local faz essa atualização automaticamente. Pedidos antigos mantêm a cor sem informação. Confirme o banco e o ambiente antes de executar.
3. Complete a seção `vars` com o peso e as três medidas como strings. Confira os ambientes, o e-mail e o URL de retorno. Valide o pacote com `npx wrangler deploy --dry-run`.
4. Configure os segredos no painel ou use os prompts do Wrangler. Nunca inclua os valores na linha de comando.

```sh
npx wrangler secret put SUPERFRETE_TOKEN
npx wrangler secret put MP_ACCESS_TOKEN
npx wrangler secret put MP_WEBHOOK_SECRET
```

5. Publique com `npx wrangler deploy` somente quando estiver pronto para disponibilizar o Worker no endereço escolhido. Para o primeiro teste use o URL HTTPS do Worker em `LOJA_URL` e atualize os Webhooks de teste. Se optar por implantação a partir do GitHub, conecte o repositório a Workers Builds e use o mesmo arquivo de configuração e o mesmo Worker.
6. Para manter o site atual e usar **/loja/**, o domínio precisa ter o tráfego passando pela Cloudflare ou outro proxy capaz de separar os caminhos. Na Cloudflare, associe apenas as rotas `zlinktalk.com.br/loja` e `zlinktalk.com.br/loja/*` ao Worker. A primeira redireciona para a segunda com barra final. Preserve os registros existentes. Se a zona não estiver na Cloudflare, é possível hospedar em `loja.zlinktalk.com.br` e ajustar o link da central, o endereço canônico, `LOJA_URL` e o Webhook sem mover o domínio principal.
7. Antes da produção, simule uma compra via Pix e outra pelo Checkout Pro com usuários de teste. Verifique preço, frete, parcelamento, pedido recusado, pagamento aprovado e notificação repetida. No ambiente definitivo use o banco, as chaves, os Webhooks e os seletores de produção correspondentes. Confira se a central e os downloads continuam acessíveis.

## Operar os pedidos

Acesse o console privado do banco D1. Esta consulta lista os pedidos pagos em produção sem expor o endereço do comprador.

```sql
SELECT id, criado_em, quantidade, itens, metodo, total, frete, servico, pagamento
FROM pedidos
WHERE modo = 'producao' AND situacao = 'pago'
ORDER BY criado_em DESC;
```

Os valores são em centavos. O campo `itens` contém as quantidades por cor. Por exemplo, `{"laranja":1,"amarelo":2}` significa uma unidade laranja e duas amarelas. Veja os campos `cep` e `destinatario` do pedido específico somente para processar a entrega. Restrinja o acesso ao banco e defina prazos de retenção adequados. Antes de postar, confirme o pagamento no painel do Mercado Pago, compare o total e confira o endereço informado. Em pedidos múltiplos, a API estima a embalagem com base nos itens. Meça o pacote final e confirme o serviço e o valor na SuperFrete antes de emitir a etiqueta. A cotação inicial não inclui seguro adicional.

## Referências

- [SuperFrete e autenticação](https://superfrete.readme.io/reference/primeiros-passos)
- [Cotação de frete](https://superfrete.readme.io/reference/cotacao-de-frete)
- [Mercado Pago Developers](https://www.mercadopago.com.br/developers/pt)
- [Cloudflare Workers e roteamento por caminho](https://developers.cloudflare.com/workers/configuration/routing/routes/)
- [Cloudflare D1](https://developers.cloudflare.com/d1/)
- [Central de suporte da Z-Link Talk](https://zlinktalk.com.br/)

A marca, os ícones de aplicativos e a fonte vieram da central de suporte. A fonte Manrope acompanha sua licença em `public/assets/OFL.txt`.
