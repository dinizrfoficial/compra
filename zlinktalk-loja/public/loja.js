// Configuração pública. Os valores são em centavos. Nunca coloque tokens aqui.
export const loja = {
  original: 44990, cartao: 39490, pix: 34990, parcelas: 4,
  whatsapp: '5533999077551',
  maxUnidades: 10,
  api: './api/'
}

export const cores = Object.freeze({ laranja: 'Laranja', amarelo: 'Amarelo' })

export function totalUnidades(itens) {
  return Object.values(itens).reduce((soma, valor) => soma + valor, 0)
}

export function itensValidos(itens) {
  if (!itens || typeof itens !== 'object' || Array.isArray(itens)) return false
  const pares = Object.entries(itens)
  return pares.length > 0 && pares.every(([cor, qtd]) =>
    Object.hasOwn(cores, cor) && Number.isInteger(qtd) && qtd > 0
  ) && totalUnidades(itens) <= loja.maxUnidades
}

export function resumo(itens) {
  return Object.entries(itens).map(([cor, qtd]) => qtd + ' × Z-Link V6 ' + cores[cor]).join(', ')
}
