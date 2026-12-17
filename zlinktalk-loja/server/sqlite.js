import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'

export function bancoLocal(arquivo = ':memory:') {
  const db = new DatabaseSync(arquivo)
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'))
  if (!db.prepare('PRAGMA table_info(pedidos)').all().some(coluna => coluna.name === 'itens')) {
    db.exec(readFileSync(new URL('../migrations/001-cores.sql', import.meta.url), 'utf8'))
  }
  return {
    prepare(sql) {
      const instrucao = db.prepare(sql)
      return {
        bind(...valores) {
          return {
            first: () => instrucao.get(...valores),
            run: () => ({ meta: instrucao.run(...valores) })
          }
        }
      }
    }
  }
}
