import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { atender } from '../server/app.js'
import { bancoLocal } from '../server/sqlite.js'

const base = 'https://loja.example.org/loja/'
const ambiente = () => ({
  SUPERFRETE_AMBIENTE: 'sandbox', SUPERFRETE_TOKEN: 'superfrete-ficticio', CEP_ORIGEM: '35300000',
  SUPERFRETE_EMAIL: 'loja@example.org', PESO_KG: '0.4', COMPRIMENTO_CM: '20', LARGURA_CM: '12', ALTURA_CM: '5',
  MP_ACCESS_TOKEN: 'mp-ficticio', MP_WEBHOOK_SECRET: 'assinatura-ficticia', MP_AMBIENTE: 'sandbox',
  LOJA_URL: base, DB: bancoLocal()
})
function pedido(metodo = 'pix') {
  return {
    id: crypto.randomUUID(), cep: '20020-050', quantidade: 2, itens: { laranja: 2 }, servico: '1', simulacao: true, metodo,
    total: (metodo === 'pix' ? 34990 : 39490) * 2 + 1861,
    destinatario: { nome: 'Cliente Teste', email: 'contato@example.org', telefone: '11999990000',
      rua: 'Rua de Teste', numero: '1', complemento: '', bairro: 'Centro', cidade: 'Rio de Janeiro', uf: 'RJ' }
  }
}

function servidor(compras, alteracoes = {}) {
  return async (url, init) => {
    if (url === 'https://sandbox.superfrete.com/api/v0/calculator')
      return Response.json([{ name: 'PAC', id: 1, price: 18.61, delivery_time: 4 }])
    if (init.headers.Authorization !== 'Bearer mp-ficticio') throw Error()
    if (init.method === 'GET') return Response.json({ id: 33, external_reference: compras[0]?.body.external_reference,
      currency_id: 'BRL', live_mode: false, transaction_amount: 718.41, payment_method_id: 'pix', status: 'approved', ...alteracoes })
    compras.push({ url, init, body: JSON.parse(init.body) })
    if (url.endsWith('/checkout/preferences')) return Response.json({
      sandbox_init_point: 'https://sandbox.mercadopago.com.br/checkout/teste', init_point: 'https://www.mercadopago.com.br/checkout/teste'
    })
    if (url.endsWith('/v1/payments')) return Response.json({ id: 33, live_mode: false,
      point_of_interaction: { transaction_data: { qr_code: 'PIX-FICTICIO', qr_code_base64: 'exemplo' } } })
    throw Error()
  }
}
async function chamar(env, dados, enviar, rota = 'pedido') {
  const req = new Request(base + 'api/' + rota, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(dados)
  })
  return atender(req, env, enviar)
}
test('Pix calcula desconto, soma um frete, grava o pedido e impede duplicação', async () => {
  const env = ambiente(), dados = pedido(), compras = []
  const r = await chamar(env, dados, servidor(compras))
  assert.equal(r.status, 200)
  const json = await r.json()
  assert.equal(json.codigo, 'PIX-FICTICIO')
  assert.equal(json.simulacao, true)
  assert.equal(compras[0].body.transaction_amount, 718.41)
  assert.equal(compras[0].body.payment_method_id, 'pix')
  assert.equal(compras[0].init.headers['X-Idempotency-Key'], dados.id)
  assert.equal((await chamar(env, dados, servidor(compras))).status, 409)
  assert.equal(compras.length, 1)
  const registro = env.DB.prepare('SELECT * FROM pedidos WHERE id=?').bind(dados.id).first()
  assert.equal(registro.situacao, 'pendente')
  assert.equal(JSON.parse(registro.destinatario).uf, 'RJ')
  assert.equal(registro.frete, 1861)
  assert.deepEqual(JSON.parse(registro.itens), { laranja: 2 })
  assert.match(compras[0].body.description, /2 × Z-Link V6 Laranja/)
})
test('cartão aplica R$ 394,90 por unidade, inclui frete e limita a quatro parcelas', async () => {
  const env = ambiente(), dados = pedido('cartao'), compras = []
  const r = await chamar(env, dados, servidor(compras))
  assert.equal(r.status, 200)
  assert.equal((await r.json()).url, 'https://sandbox.mercadopago.com.br/checkout/teste')
  const { body } = compras[0]
  assert.equal(body.items[0].unit_price, 394.9)
  assert.equal(body.items[0].quantity, 2)
  assert.equal(body.items[1].unit_price, 18.61)
  assert.equal(body.payment_methods.installments, 4)
  assert.equal(body.back_urls.success, base + '?pedido=' + dados.id)
  assert.equal(body.notification_url, base + 'api/notificacao?source_news=webhooks')
})
test('bloqueia alteração de preço, forma, frete, ambiente ou destinatário', async () => {
  const env = ambiente(), dados = pedido(), compras = []
  for (const mudanca of [{ total: 1 }, { metodo: 'cartao' }, { servico: '2' }, { simulacao: false }])
    assert.equal((await chamar(env, { ...dados, ...mudanca }, servidor(compras))).status, 409)
  assert.equal((await chamar(env, { ...dados, destinatario: {} }, servidor(compras))).status, 400)
  assert.equal((await chamar({ ...env, MP_AMBIENTE: 'producao' }, dados, servidor(compras))).status, 503)
  assert.equal((await chamar({ ...env, MP_ACCESS_TOKEN: '' }, dados, servidor(compras))).status, 503)
  assert.equal(compras.length, 0)
})
test('URL de retorno e valores inconsistentes não confirmam pagamento', async () => {
  const env = ambiente(), dados = pedido(), compras = []
  await chamar(env, dados, servidor(compras))
  const consultar = async (chave, campos = {}) => (await chamar(env,
    { id: dados.id, pagamento: chave, status: 'approved' }, servidor(compras, campos), 'status')).json()
  assert.equal((await consultar(null)).situacao, 'pendente')
  for (const campos of [{ currency_id: 'USD' }, { transaction_amount: 5 }, { external_reference: crypto.randomUUID() },
    { live_mode: true }, { id: 99 }, { payment_method_id: 'visa' }])
    assert.equal((await consultar('33', campos)).situacao, 'pendente')
  assert.deepEqual(await consultar('33'), { situacao: 'pago', simulacao: true })
  assert.equal((await consultar('33', { status: 'pending' })).situacao, 'pago')
  assert.equal((await consultar('33', { status: 'refunded' })).situacao, 'estornado')
  assert.equal((await consultar('33')).situacao, 'estornado')
})
test('webhook exige assinatura e consulta o pagamento na API', async () => {
  const env = ambiente(), dados = pedido(), compras = []
  await chamar(env, dados, servidor(compras))
  const ts = Math.floor(Date.now() / 1000)
  const sig = createHmac('sha256', env.MP_WEBHOOK_SECRET).update('id:33;request-id:xyz;ts:' + ts + ';').digest('hex')
  const notificar = v1 => atender(new Request(base + 'api/notificacao?data.id=33&type=payment', {
    method: 'POST', headers: { 'x-request-id': 'xyz', 'x-signature': 'ts=' + ts + ',v1=' + v1 }
  }), env, servidor(compras))
  assert.equal((await notificar('0'.repeat(64))).status, 401)
  assert.equal((await notificar(sig)).status, 200)
  assert.equal((await notificar(sig)).status, 200)
  const r = await chamar(env, { id: dados.id }, servidor(compras), 'status')
  assert.deepEqual(await r.json(), { situacao: 'pago', simulacao: true })
})

test('compra das duas cores preserva os itens e cobra um único frete', async () => {
  for (const metodo of ['pix', 'cartao']) {
    const env = ambiente(), dados = pedido(metodo), compras = []
    dados.itens = { amarelo: 1, laranja: 1 }
    const r = await chamar(env, dados, servidor(compras))
    assert.equal(r.status, 200)
    const registro = env.DB.prepare('SELECT itens, quantidade, total FROM pedidos WHERE id=?').bind(dados.id).first()
    assert.deepEqual(JSON.parse(registro.itens), dados.itens)
    assert.equal(registro.total, dados.total)
    assert.equal(registro.quantidade, 2)
    const { body } = compras[0]
    if (metodo === 'pix') {
      assert.match(body.description, /1 × Z-Link V6 Amarelo, 1 × Z-Link V6 Laranja/)
      assert.equal(body.transaction_amount, 718.41)
    } else {
      assert.deepEqual(body.items.map(i => [i.id, i.quantity, i.unit_price]),
        [['zlink-v6-amarelo', 1, 394.9], ['zlink-v6-laranja', 1, 394.9], ['frete-1', 1, 18.61]])
      assert.match(body.items[0].title, /Amarelo/)
    }
  }
})

test('recusa cores ou quantidades inválidas antes de cotar ou cobrar', async () => {
  const env = ambiente()
  let chamadas = 0
  for (const itens of [null, undefined, [], {}, { vermelho: 2 }, { constructor: 2 },
    { laranja: -1, amarelo: 3 }, { amarelo: 1 }, { amarelo: 1.5, laranja: .5 }, { laranja: '2' }]) {
    assert.equal((await chamar(env, { ...pedido(), itens }, () => { chamadas++ })).status, 400)
  }
  assert.equal(chamadas, 0)
})

test('pedido somente amarelo mantém o preço e a referência da cor no cartão', async () => {
  const dados = { ...pedido('cartao'), itens: { amarelo: 2 } }
  const env = ambiente(), compras = []
  const r = await chamar(env, dados, servidor(compras))
  assert.equal(r.status, 200)
  assert.deepEqual(compras[0].body.items[0], {
    id: 'zlink-v6-amarelo', title: 'Interface Z-Link V6 Amarelo',
    quantity: 2, currency_id: 'BRL', unit_price: 394.90
  })
  const pedidoSalvo = env.DB.prepare('SELECT itens FROM pedidos WHERE id=?').bind(dados.id).first()
  assert.deepEqual(JSON.parse(pedidoSalvo.itens), { amarelo: 2 })
})
