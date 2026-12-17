import { cores, itensValidos, loja, resumo, totalUnidades } from '../public/loja.js'
import { cotar, ErroLoja } from './frete.js'

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const identificador = /^\d{1,30}$/
const ufs = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ')
const falha = () => new ErroLoja(502, 'O Mercado Pago não pôde concluir a operação. Confira o pagamento antes de tentar de novo.')

function verificarConfig(env) {
  if (!env.DB || !env.MP_ACCESS_TOKEN || !env.MP_WEBHOOK_SECRET ||
    !['sandbox','producao'].includes(env.MP_AMBIENTE) ||
    env.MP_AMBIENTE !== env.SUPERFRETE_AMBIENTE ||
    !/^https:\/\/[a-z0-9.-]+(:\d+)?\/(?:[a-z0-9_-]+\/)*$/i.test(env.LOJA_URL))
    throw new ErroLoja(503, 'O pagamento online ainda não está disponível.')
}
function validarDestinatario(dados) {
  const pessoa = {}
  for (const [campo, max] of Object.entries({
    nome: 100, email: 160, telefone: 20, rua: 120, numero: 12, complemento: 80, bairro: 80, cidade: 80, uf: 2
  })) {
    const valor = dados?.[campo]
    if (typeof valor !== 'string' || (!valor.trim() && campo !== 'complemento') ||
      valor.length > max || /[\x00-\x1f]/.test(valor)) throw new ErroLoja(400, 'Confira o endereço e os dados de contato.')
    pessoa[campo] = valor.trim()
  }
  pessoa.telefone = pessoa.telefone.replace(/\D/g, '')
  pessoa.uf = pessoa.uf.toUpperCase()
  if (!/^\S+\s+\S/.test(pessoa.nome) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(pessoa.email)
    || !ufs.includes(pessoa.uf) || !/^\d{10,11}$/.test(pessoa.telefone))
    throw new ErroLoja(400, 'Confira o nome completo, o e-mail, o telefone com DDD e a UF.')
  return pessoa
}

async function mercado(env, enviar, caminho, corpo) {
  const headers = { Authorization: 'Bearer ' + env.MP_ACCESS_TOKEN, Accept: 'application/json' }
  if (corpo) {
    headers['Content-Type'] = 'application/json'
    headers['X-Idempotency-Key'] = corpo.external_reference
  }
  try {
    const res = await enviar('https://api.mercadopago.com' + caminho, {
      method: corpo ? 'POST' : 'GET', headers, redirect: 'error',
      body: corpo ? JSON.stringify(corpo) : undefined, signal: AbortSignal.timeout(12000)
    })
    if (!res.ok) throw falha()
    return await res.json()
  } catch { throw falha() }
}

export async function iniciar(dados, env, enviar) {
  verificarConfig(env)
  const { id, metodo, quantidade, itens, cep, servico } = dados
  if (!uuid.test(id) || typeof id !== 'string' || !['cartao', 'pix'].includes(metodo))
    throw new ErroLoja(400, 'Pedido inválido.')
  if (!itensValidos(itens) || totalUnidades(itens) !== quantidade)
    throw new ErroLoja(400, 'Confira as cores e quantidades do pedido.')
  const cliente = validarDestinatario(dados.destinatario)
  const { opcoes, simulacao } = await cotar({ cep, quantidade }, env, enviar)
  const frete = opcoes.find(o => o.id === servico)
  const total = loja[metodo] * quantidade + frete?.centavos
  if (!frete || total !== dados.total || dados.simulacao !== simulacao)
    throw new ErroLoja(409, 'O valor ou a opção de entrega mudou. Calcule o frete novamente.')

  const insercao = await env.DB.prepare(
    'INSERT OR IGNORE INTO pedidos (id, modo, metodo, quantidade, total, frete, servico, cep, destinatario, itens) VALUES (?,?,?,?,?,?,?,?,?,?)'
  ).bind(id, env.MP_AMBIENTE, metodo, quantidade, total, frete.centavos, frete.empresa + ' ' + frete.servico,
    cep.replace('-', ''), JSON.stringify(cliente), JSON.stringify(itens)).run()
  if (!insercao.meta.changes)
    throw new ErroLoja(409, 'Este pedido já foi iniciado. Confira o pagamento antes de fazer outro.')

  const [nome, ...sobrenome] = cliente.nome.split(/\s+/)
  const info = {
    external_reference: id,
    notification_url: env.LOJA_URL + 'api/notificacao?source_news=webhooks'
  }
  const validade = new Date(Date.now() + 30 * 60 * 1000).toISOString()
  if (metodo === 'pix') {
    const p = await mercado(env, enviar, '/v1/payments', {
      ...info, transaction_amount: total / 100, payment_method_id: 'pix',
      description: resumo(itens) + ' + frete ' + frete.servico,
      payer: { email: cliente.email, first_name: nome, last_name: sobrenome.join(' ') },
      date_of_expiration: validade
    })
    const pix = p.point_of_interaction?.transaction_data
    if (!pix?.qr_code || !identificador.test(p.id) || p.live_mode !== !simulacao) throw falha()
    await env.DB.prepare('UPDATE pedidos SET pagamento=? WHERE id=?').bind(String(p.id), id).run()
    return { id, simulacao, codigo: pix.qr_code, imagem: pix.qr_code_base64, validade, pagamento: String(p.id) }
  }
  const retorno = env.LOJA_URL + '?pedido=' + id
  const preferencia = await mercado(env, enviar, '/checkout/preferences', {
    ...info,
    items: [
      ...Object.entries(itens).map(([cor, qtd]) => ({
        id: 'zlink-v6-' + cor, title: 'Interface Z-Link V6 ' + cores[cor],
        quantity: qtd, currency_id: 'BRL', unit_price: loja.cartao / 100
      })),
      { id: 'frete-' + frete.id, title: 'Frete ' + frete.servico, quantity: 1, currency_id: 'BRL', unit_price: frete.centavos / 100 }
    ],
    payer: { name: nome, surname: sobrenome.join(' '), email: cliente.email },
    payment_methods: {
      installments: loja.parcelas,
      excluded_payment_types: [{ id: 'ticket' }, { id: 'bank_transfer' }, { id: 'atm' }]
    },
    expires: true, expiration_date_to: validade, expiration_date_from: new Date().toISOString(),
    back_urls: { success: retorno, failure: retorno, pending: retorno }, auto_return: 'approved'
  })
  const url = simulacao ? preferencia.sandbox_init_point : preferencia.init_point
  if (!/^https:\/\/(www|sandbox)\.mercadopago\.com(\.br)?\//.test(url)) throw falha()
  return { id, simulacao, url }
}

// O redirecionamento do cliente nunca serve de comprovante. A confirmação vem da API.
async function conciliar(idPagamento, idEsperado, env, enviar) {
  if (!identificador.test(idPagamento)) throw new ErroLoja(400, 'Pagamento inválido.')
  const p = await mercado(env, enviar, '/v1/payments/' + idPagamento)
  if (String(p.id) !== idPagamento || !uuid.test(p.external_reference) ||
    (idEsperado && p.external_reference !== idEsperado)) return
  const pedido = await env.DB.prepare(
    'SELECT id, modo, metodo, total, pagamento, situacao FROM pedidos WHERE id=?'
  ).bind(p.external_reference).first()
  if (!pedido || pedido.modo !== env.MP_AMBIENTE || p.live_mode !== (pedido.modo === 'producao') ||
      p.currency_id !== 'BRL' || Math.round(p.transaction_amount * 100) !== pedido.total ||
      (pedido.metodo === 'pix' && p.payment_method_id !== 'pix')) return
  const estado = { approved: 'pago', refunded: 'estornado', charged_back: 'contestado',
    cancelled: 'cancelado', rejected: 'recusado', in_mediation: 'contestado' }[p.status]
  if (!estado) return
  await env.DB.prepare(`UPDATE pedidos SET situacao=?, pagamento=?, atualizado_em=CURRENT_TIMESTAMP
    WHERE id=? AND (pagamento IS NULL OR pagamento=? OR (metodo='cartao' AND situacao IN ('recusado','cancelado','pendente')))
    AND (situacao!='pago' OR ? IN ('estornado','contestado')) AND situacao!='estornado'`)
    .bind(estado, idPagamento, pedido.id, idPagamento, estado).run()
}

export async function consultar(dados, env, enviar) {
  verificarConfig(env)
  if (!uuid.test(dados.id)) throw new ErroLoja(400, 'Pedido inválido.')
  if (dados.pagamento) await conciliar(String(dados.pagamento), dados.id, env, enviar)
  const pedido = await env.DB.prepare('SELECT situacao, modo FROM pedidos WHERE id=?').bind(dados.id).first()
  if (!pedido) throw new ErroLoja(404, 'Pedido não encontrado.')
  return { situacao: pedido.situacao, simulacao: pedido.modo === 'sandbox' }
}

export async function notificacao(request, env, enviar) {
  verificarConfig(env)
  const id = new URL(request.url).searchParams.get('data.id')
  const rid = request.headers.get('x-request-id')
  const assinatura = request.headers.get('x-signature') || ''
  const campos = Object.fromEntries(assinatura.split(',').map(t => t.trim().split('=')))
  const { ts, v1 } = campos
  if (!identificador.test(id) || !rid || !/^\d{10,13}$/.test(ts) || !/^[a-f0-9]{64}$/i.test(v1))
    throw new ErroLoja(401, 'Assinatura inválida.')
  const encoder = new TextEncoder()
  const chave = await crypto.subtle.importKey('raw', encoder.encode(env.MP_WEBHOOK_SECRET),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  const ok = await crypto.subtle.verify('HMAC', chave,
    Uint8Array.from(v1.match(/../g), s => parseInt(s, 16)),
    encoder.encode('id:' + id + ';request-id:' + rid + ';ts:' + ts + ';'))
  if (!ok) throw new ErroLoja(401, 'Assinatura inválida.')
  await conciliar(id, null, env, enviar)
  return { recebido: true }
}
