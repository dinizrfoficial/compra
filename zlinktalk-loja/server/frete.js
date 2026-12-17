import { loja } from '../public/loja.js'

const endpoints = {
  sandbox: 'https://sandbox.superfrete.com/api/v0/calculator',
  producao: 'https://api.superfrete.com/api/v0/calculator'
}
const servicos = new Set(['1', '2', '17', '3', '31', '33'])

export class ErroLoja extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
function positivo(valor) {
  const n = Number(String(valor).trim().replace(',', '.'))
  return Number.isFinite(n) && n > 0 ? n : null
}
function cep(valor) {
  return typeof valor === 'string' && /^\d{5}-?\d{3}$/.test(valor) && valor.replace('-', '') !== '00000000'
    ? valor.replace('-', '') : null
}
function configuracao(env) {
  const token = env.SUPERFRETE_TOKEN?.trim()
  const email = env.SUPERFRETE_EMAIL?.trim()
  const origem = cep(env.CEP_ORIGEM)
  const ambiente = env.SUPERFRETE_AMBIENTE
  const caixa = {
    weight: positivo(env.PESO_KG),
    length: positivo(env.COMPRIMENTO_CM),
    width: positivo(env.LARGURA_CM),
    height: positivo(env.ALTURA_CM)
  }
  const codigos = (env.SUPERFRETE_SERVICOS || '1,2').split(',').map(s => s.trim())
  if (!origem || !token || /\s/.test(token) || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || !Object.hasOwn(endpoints, ambiente) || !Object.values(caixa).every(Boolean)
    || !codigos.every(s => servicos.has(s))) {
    throw new ErroLoja(503, 'A cotação automática ainda não está disponível.')
  }
  return { origem, token, email, caixa, ambiente, services: [...new Set(codigos)].join(',') }
}

function dias(valor) {
  return Number.isSafeInteger(Number(valor)) && Number(valor) > 0 ? Number(valor) : null
}
function normalizar(item) {
  if (!item || item.error || item.has_error || !item.name || !servicos.has(String(item.id))) return null
  const valor = positivo(item.price)
  const max = dias(item.delivery_range?.max) ?? dias(item.delivery_time)
  const min = dias(item.delivery_range?.min) ?? max
  const centavos = Math.round(valor * 100)
  if (!Number.isSafeInteger(centavos) || centavos <= 0 || !max || min > max) return null
  return {
    id: String(item.id), servico: String(item.name).slice(0, 64),
    empresa: String(item.company?.name || '').slice(0, 64),
    centavos, min, max
  }
}

export async function cotar({ cep: destino, quantidade } = {}, env, enviar = fetch) {
  if (!cep(destino)) throw new ErroLoja(400, 'Informe um CEP válido com 8 dígitos.')
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > loja.maxUnidades)
    throw new ErroLoja(400, 'Quantidade inválida.')
  const { origem, token, email, caixa, ambiente, services } = configuracao(env)
  // Para múltiplas unidades, a SuperFrete calcula a caixa a partir dos itens embalados.
  const body = {
    from: { postal_code: origem },
    to: { postal_code: cep(destino) },
    services,
    options: { own_hand: false, receipt: false, insurance_value: 0, use_insurance_value: false },
    ...(quantidade === 1 ? { package: caixa } : { products: [{ ...caixa, quantity: quantidade }] })
  }

  let retorno
  try {
    const resposta = await enviar(endpoints[ambiente], {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Authorization': 'Bearer ' + token,
        'User-Agent': 'Z-Link Talk Loja/1.0 (' + email + ')',
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(9000)
    })
    if (!resposta.ok) throw new Error()
    retorno = await resposta.json()
    if (!Array.isArray(retorno)) throw new Error()
  } catch {
    throw new ErroLoja(502, 'Não foi possível consultar o frete agora. Tente novamente.')
  }
  const opcoes = retorno.map(normalizar).filter(Boolean).sort((a, b) => a.centavos - b.centavos)
  if (!opcoes.length) throw new ErroLoja(422, 'Nenhuma opção de entrega disponível para este CEP.')
  return { opcoes, simulacao: ambiente === 'sandbox' }
}
