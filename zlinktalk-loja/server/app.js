import { iniciar, consultar, notificacao } from './pagamento.js'
import { cotar, ErroLoja } from './frete.js'

const security = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
}
const json = (data, status = 200) => Response.json(data, {
  status, headers: { ...security, 'Cache-Control': 'no-store' }
})
const erro = (status, mensagem) => json({ erro: mensagem }, status)

async function lerDados(request) {
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json')
    throw new ErroLoja(415, 'Use JSON.')
  const reader = request.body?.getReader()
  if (!reader) throw new ErroLoja(400, 'Faltam os dados do pedido.')
  const decoder = new TextDecoder()
  let texto = ''
  let tamanho = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    tamanho += value.length
    if (tamanho > 2048) {
      await reader.cancel()
      throw new ErroLoja(413, 'Dados em excesso.')
    }
    texto += decoder.decode(value, { stream: true })
  }
  try {
    const body = JSON.parse(texto + decoder.decode())
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error()
    return body
  } catch {
    throw new ErroLoja(400, 'Dados inválidos.')
  }
}

export async function atender(request, env, enviar = fetch) {
  const url = new URL(request.url)
  if (url.pathname === '/loja') return Response.redirect(url.origin + '/loja/' + url.search, 308)
  const caminho = url.pathname.replace(/^\/loja\//, '/')
  if (caminho.startsWith('/api/')) {
    if (request.method !== 'POST') return erro(405, 'Use POST.')
    try {
      if (caminho === '/api/notificacao') return json(await notificacao(request, env, enviar))
      if (request.headers.get('sec-fetch-site') === 'cross-site') return erro(403, 'Origem inválida.')
      if (env.LIMITE && !(await env.LIMITE.limit({ key: request.headers.get('cf-connecting-ip') || 'local' })).success)
        return erro(429, 'Muitas consultas. Aguarde um minuto e tente de novo.')
      const dados = await lerDados(request)
      if (caminho === '/api/frete') return json(await cotar(dados, env, enviar))
      if (caminho === '/api/pedido') return json(await iniciar(dados, env, enviar))
      if (caminho === '/api/status') return json(await consultar(dados, env, enviar))
      return erro(404, 'Rota inválida.')
    } catch (e) {
      if (e instanceof ErroLoja) return erro(e.status, e.message)
      return erro(500, 'Ocorreu um erro. Tente novamente mais tarde.')
    }
  }
  if (!['HEAD', 'GET'].includes(request.method)) return erro(405, 'Método inválido.')
  // A mesma pasta pública funciona no subcaminho /loja/ e na raiz de um host separado.
  url.pathname = caminho
  const arquivo = await env.ASSETS.fetch(new Request(url, request))
  const headers = new Headers(arquivo.headers)
  for (const [name, value] of Object.entries(security)) headers.set(name, value)
  return new Response(arquivo.body, { status: arquivo.status, headers })
}
export default { fetch: (request, env) => atender(request, env) }
