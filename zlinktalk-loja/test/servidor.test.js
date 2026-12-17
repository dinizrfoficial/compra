import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'

test('servidor entrega /loja, mantém os arquivos privados fora da web e valida rotas', async t => {
  const pasta = await mkdtemp(tmpdir() + '/zlink-test-')
  const filho = spawn(process.execPath, [fileURLToPath(new URL('../server/local.js', import.meta.url))],
    { cwd: pasta, env: { PORT: '0', HOST: '127.0.0.1' } })
  t.after(async () => {
    if (filho.exitCode === null) {
      filho.kill()
      await once(filho, 'exit')
    }
    await rm(pasta, { recursive: true })
  })
  const [mensagem] = await once(filho.stdout, 'data', { signal: AbortSignal.timeout(5000) })
  const porta = String(mensagem).match(/\d+/)[0]
  const origem = 'http://127.0.0.1:' + porta
  const pagina = await fetch(origem + '/loja')
  assert.equal(pagina.url, origem + '/loja/')
  assert.match(await pagina.text(), /Z-Link V6/)
  assert.match(pagina.headers.get('content-security-policy'), /default-src 'self'/)
  for (const caminho of ['/loja/estilo.css', '/loja/app.js', '/loja/assets/z-link.png', '/'])
    assert.equal((await fetch(origem + caminho)).status, 200)
  for (const caminho of ['/loja/.env', '/loja/pedidos.sqlite', '/server/local.js', '/loja/server/app.js', '/.git/config'])
    assert.equal((await fetch(origem + caminho)).status, 404)
  assert.equal((await fetch(origem + '/loja/api/frete')).status, 405)
  const r = await fetch(origem + '/loja/api/frete', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cep: '12345-000', quantidade: 1 })
  })
  assert.equal(r.status, 503)
})
