import { bancoLocal } from './sqlite.js'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { atender } from './app.js'

const tipos = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8'
}

const ASSETS = {
  async fetch(req) {
    const { pathname } = new URL(req.url)
    const caminho = pathname === '/' ? '/index.html' : pathname
    if (/^\/(assets\/)?[a-zA-Z0-9_\-]+\.[a-zA-Z0-9]+$/.test(caminho) && tipos[extname(caminho)]) {
      try {
        const bytes = await readFile(new URL('../public' + caminho, import.meta.url))
        return new Response(req.method === 'HEAD' ? null : bytes, {
          headers: { 'Content-Type': tipos[extname(caminho)], 'Cache-Control': 'no-cache' }
        })
      } catch { /* arquivo não encontrado */ }
    }
    return new Response('Página não encontrada', { status: 404 })
  }
}

const DB = bancoLocal('pedidos.sqlite')
const porta = Number(process.env.PORT || 3000)
const host = process.env.HOST || '127.0.0.1'
export const server = createServer(async (req, res) => {
  try {
    const init = { method: req.method, headers: req.headers }
    if (!['GET', 'HEAD'].includes(req.method)) Object.assign(init, { body: req, duplex: 'half' })
    const url = new URL(req.url, 'http://localhost')
    const response = await atender(new Request(url, init), { ...process.env, ASSETS, DB })
    const headers = Object.fromEntries(response.headers)
    if (headers.location) headers.location = headers.location.replace(/^http:\/\/localhost\//, '/')
    res.writeHead(response.status, headers)
    res.end(Buffer.from(await response.arrayBuffer()))
  } catch {
    res.writeHead(500)
    res.end('Erro interno')
  }
})
if (import.meta.main || process.argv[1]?.endsWith("/local.js")) server.listen(porta, host, () => console.log('Loja disponível na porta ' + server.address().port))
