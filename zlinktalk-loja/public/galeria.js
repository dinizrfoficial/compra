import { cores } from './loja.js'

// Ative quando os doze JPGs originais estiverem na pasta de imagens.
const originais = false
const vistas = originais ? [
  ['host', 'Frente e porta USB'],
  ['frente', 'Painel frontal'],
  ['radio', 'Frente e conexão do rádio'],
  ['usb', 'Porta USB tipo B'],
  ['conector', 'Conector do rádio'],
  ['verso', 'Verso e QR Code de suporte']
] : [
  ['host', 'Frente e porta USB'],
  ['radio', 'Frente e conexão do rádio']
]

const imagem = (cor, indice = 0) => './assets/' + cor + '-' + vistas[indice][0] + '.jpg'

export function exibirImagem(img, cor, indice = 0) {
  if (originais) {
    img.classList.remove('ilustracao', 'segunda-vista', 'segunda-cor')
    img.src = imagem(cor, indice)
  } else {
    // Mostra uma das quatro vistas do mesmo arquivo, sem downloads repetidos.
    img.src = './assets/cores-v6.png'
    img.classList.add('ilustracao')
    img.classList.toggle('segunda-vista', indice === 1)
    img.classList.toggle('segunda-cor', cor === 'amarelo')
  }
}

export function iniciarGaleria(corInicial, aoTrocarCor) {
  const painel = document.querySelector('.gallery')
  const lista = painel.querySelector('.thumbs')
  const principal = painel.querySelector('.hero')
  painel.classList.toggle('compacta', !originais)
  painel.querySelector('.art-note').hidden = originais
  const modal = document.querySelector('#zoom-modal')
  const ampliada = modal.querySelector('img')
  const legenda = modal.querySelector('#legenda')
  const radios = document.querySelectorAll('[name=cor]')
  let cor = corInicial
  let indice = 0

  const botoes = vistas.map(([, nome], i) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.setAttribute('aria-label', nome)
    b.title = nome
    const img = new Image()
    img.alt = ''
    const quadro = document.createElement('span')
    quadro.append(img)
    b.append(quadro)
    b.onclick = () => mostrar(i)
    lista.append(b)
    return b
  })
  function mostrar(i) {
    indice = (i + vistas.length) % vistas.length
    botoes.forEach((botao, pos) => botao.setAttribute('aria-pressed', String(pos === indice)))
    exibirImagem(principal, cor, indice)
    principal.alt = 'Z-Link V6 ' + cores[cor] + ' — ' + vistas[indice][1]
    painel.querySelector('#ampliar').setAttribute('aria-label', 'Ampliar ' + principal.alt)
    if (modal.open) {
      exibirImagem(ampliada, cor, indice)
      ampliada.alt = principal.alt
      legenda.textContent = (indice + 1) + '/' + vistas.length + ' · ' + vistas[indice][1]
    }
  }
  function selecionar(novaCor) {
    cor = novaCor
    radios.forEach(r => { r.checked = r.value === cor })
    botoes.forEach((b, pos) => { exibirImagem(b.querySelector('img'), cor, pos) })
    mostrar(indice)
  }
  radios.forEach(r => r.onchange = () => {
    selecionar(r.value)
    aoTrocarCor(cor)
  })
  painel.querySelector('#ampliar').onclick = () => {
    modal.showModal()
    mostrar(indice)
  }
  modal.querySelectorAll('[data-foto]').forEach(b => {
    b.onclick = () => mostrar(indice + Number(b.dataset.foto))
  })
  for (const area of [modal, painel]) {
    area.addEventListener('keydown', e => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      e.preventDefault()
      mostrar(indice + (e.key === 'ArrowLeft' ? -1 : 1))
      if (lista.contains(e.target)) botoes[indice].focus()
    })
  }
  for (const foto of [ampliada, principal]) {
    let inicio
    foto.addEventListener('touchstart', e => {
      inicio = e.touches.length === 1 ? e.touches[0] : null
    }, { passive: true })
    foto.addEventListener('touchend', e => {
      if (!inicio) return
      const dx = e.changedTouches[0].clientX - inicio.clientX
      const dy = e.changedTouches[0].clientY - inicio.clientY
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        if (e.cancelable) e.preventDefault()
        mostrar(indice + (dx < 0 ? 1 : -1))
      }
      inicio = null
    }, { passive: false })
  }
  selecionar(cor)
  return selecionar
}
