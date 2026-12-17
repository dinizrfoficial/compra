import { test } from 'node:test'
import assert from 'node:assert/strict'
import { atender } from '../server/app.js'

const config = {
  SUPERFRETE_AMBIENTE: 'sandbox', SUPERFRETE_TOKEN: 'ficticio',
  SUPERFRETE_EMAIL: 'suporte@example.org', CEP_ORIGEM: '01153-000',
  PESO_KG: '0,30', COMPRIMENTO_CM: '20', LARGURA_CM: '16', ALTURA_CM: '6'
}
const consulta = { cep: '20020-050', quantidade: 1 }
const pac = { id: 1, name: 'PAC', price: 18.61, delivery_time: 5, has_error: false, company: { name: 'Correios' } }
const sedex = { id: 2, name: 'SEDEX', price: '23.40', delivery_range: { min: 1, max: 2 } }
function solicitar(dados, substituicoes = {}, envio, headers = {}) {
  const req = new Request('https://zlinktalk.com.br/loja/api/frete', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof dados === 'string' ? dados : JSON.stringify(dados)
  })
  return atender(req, { ...config, ...substituicoes }, envio || (() => { throw new Error('sem rede') }))
}
test('monta o pedido da caixa no servidor e descarta campos injetados', async () => {
  let chamada
  const response = await solicitar({ ...consulta, services: '100', price: 1, package: {} }, {}, async (url, init) => {
    chamada = { url, init }
    return Response.json([sedex, { ...pac, has_error: true }, pac, { ...pac, price: -5 }])
  })
  assert.equal(response.status, 200)
  const { url, init } = chamada
  assert.equal(url, 'https://sandbox.superfrete.com/api/v0/calculator')
  assert.equal(init.headers.Authorization, 'Bearer ficticio')
  assert.match(init.headers['User-Agent'], /suporte@example.org/)
  assert.equal(init.redirect, 'error')
  assert.deepEqual(JSON.parse(init.body), {
    from: { postal_code: '01153000' }, to: { postal_code: '20020050' },
    services: '1,2',
    package: { weight: 0.3, length: 20, width: 16, height: 6 },
    options: { receipt: false, own_hand: false, insurance_value: 0, use_insurance_value: false }
  })
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
  assert.deepEqual(await response.json(), {
    simulacao: true,
    opcoes: [
      { id: '1', servico: 'PAC', empresa: 'Correios', centavos: 1861, min: 5, max: 5 },
      { id: '2', servico: 'SEDEX', empresa: '', centavos: 2340, min: 1, max: 2 }
    ]
  })
})
test('produção e mais de uma unidade usam a lista de produtos', async () => {
  let chamada
  const res = await solicitar({ ...consulta, quantidade: 2 }, { SUPERFRETE_AMBIENTE: 'producao' }, (url, init) => {
    chamada = { url, body: JSON.parse(init.body) }
    return Response.json([pac])
  })
  assert.equal((await res.json()).simulacao, false)
  assert.equal(chamada.url, 'https://api.superfrete.com/api/v0/calculator')
  assert.deepEqual(chamada.body.products, [{ weight: 0.3, length: 20, width: 16, height: 6, quantity: 2 }])
  assert.equal(chamada.body.package, undefined)
})
test('valida quantidade, CEP, tamanho e origem antes da chamada', async () => {
  for (const cep of ['', '00000-000', '01', '1a000000', 12345678, null]) {
    assert.equal((await solicitar({ ...consulta, cep })).status, 400)
  }
  for (const quantidade of [-1, 0, 0.5, '1', 1000]) {
    assert.equal((await solicitar({ ...consulta, quantidade })).status, 400)
  }
  assert.equal((await solicitar('null')).status, 400)
  assert.equal((await solicitar('{')).status, 400)
  assert.equal((await solicitar('x'.repeat(2500))).status, 413)
  assert.equal((await solicitar(consulta, {}, null, { 'Content-Type': 'text/plain' })).status, 415)
  assert.equal((await solicitar(consulta, {}, null, { 'Sec-Fetch-Site': 'cross-site' })).status, 403)
  assert.equal((await solicitar(consulta, { LIMITE: { limit: () => ({ success: false }) } })).status, 429)
})
test('configuração incompleta nunca cria uma cotação falsa', async () => {
  for (const alteracoes of [{ SUPERFRETE_TOKEN: '' }, { CEP_ORIGEM: '' }, { PESO_KG: '-2' },
    { SUPERFRETE_AMBIENTE: 'constructor' }, { SUPERFRETE_EMAIL: '' }, { SUPERFRETE_SERVICOS: '99' }]) {
    assert.equal((await solicitar(consulta, alteracoes)).status, 503)
  }
})
test('não revela erro da API, segredos ou valores inválidos', async () => {
  for (const enviar of [() => new Response('ficticio', { status: 401 }),
    () => { throw Error('ficticio') }, () => Response.json({ message: 'ficticio' })]) {
    const res = await solicitar(consulta, {}, enviar)
    assert.equal(res.status, 502)
    assert.doesNotMatch(await res.text(), /ficticio/)
  }
  const vazio = await solicitar(consulta, {}, () => Response.json([{ ...pac, error: 'CEP' }, { ...sedex, price: null }]))
  assert.equal(vazio.status, 422)
})
