import { cores, itensValidos, loja, resumo, totalUnidades } from './loja.js'
import { exibirImagem, iniciarGaleria } from './galeria.js'

const $ = seletor => document.querySelector(seletor)
const todos = seletor => document.querySelectorAll(seletor)
const real = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const moeda = valor => real.format(valor / 100)
const texto = (seletor, valor) => { $(seletor).textContent = valor }
const suporte = 'https://wa.me/' + loja.whatsapp + '?text='
const carrinho = $('#pedido')
const campoCEP = $('#cep')
const checkout = $('#checkout')
const botaoCEP = $('#form-cep button')
const coresLoja = Object.keys(cores)
const chave = 'zlink:v6:itens'
const urlSuporte = mensagem => suporte + encodeURIComponent(mensagem)
let itens = {}
let cor = coresLoja[0]
try {
  const salvo = JSON.parse(localStorage.getItem(chave))
  if (itensValidos(salvo?.itens)) itens = salvo.itens
  if (coresLoja.includes(salvo?.cor)) cor = salvo.cor
} catch { /* armazenamento indisponível */ }
let qtdProduto = itens[cor] || 1
let emRevisao = false
let entrega = null
let simulacao = false
let consulta = 0
let metodo = 'pix'
let idPedido = null
let emPagamento = false
let pagamento = null
let intervalo

const linhas = new Map()
const selecionarCor = iniciarGaleria(cor, novaCor => {
  cor = novaCor
  qtdProduto = itens[cor] || 1
  salvar()
  invalidar()
})

function salvar() {
  try { localStorage.setItem(chave, JSON.stringify({ cor, itens })) } catch { /* navegação privada */ }
}
function previsao() {
  return emRevisao ? itens : { ...itens, [cor]: qtdProduto }
}
function alterarItem(chaveCor, qtd) {
  if (emPagamento || qtd < 0 || totalUnidades(itens) - (itens[chaveCor] || 0) + qtd > loja.maxUnidades) return
  if (qtd) itens[chaveCor] = qtd
  else delete itens[chaveCor]
  if (chaveCor === cor) qtdProduto = qtd || 1
  salvar()
  invalidar()
}
function criarLinha(chaveCor) {
  const linha = $('#modelo-item').content.firstElementChild.cloneNode(true)
  linha.dataset.cor = chaveCor
  exibirImagem(linha.querySelector('img'), chaveCor)
  linha.querySelector('.nome-cor').textContent = cores[chaveCor]
  linha.querySelectorAll('[data-step]').forEach(b => {
    const passo = Number(b.dataset.step)
    b.setAttribute('aria-label', (passo < 0 ? 'Diminuir' : 'Aumentar') + ' quantidade de Z-Link V6 ' + cores[chaveCor])
    b.onclick = () => alterarItem(chaveCor, itens[chaveCor] + passo)
  })
  const remover = linha.querySelector('.remover')
  remover.setAttribute('aria-label', 'Remover Z-Link V6 ' + cores[chaveCor])
  remover.onclick = () => alterarItem(chaveCor, 0)
  linhas.set(chaveCor, linha)
  $('#itens').append(linha)
  return linha
}
function atualizar() {
  const unidades = totalUnidades(itens)
  const quantidade = totalUnidades(previsao())
  const limite = quantidade > loja.maxUnidades
  texto('#contador', unidades)
  $('#carrinho').setAttribute('aria-label', 'Carrinho, ' + unidades + (unidades === 1 ? ' item' : ' itens'))
  texto('[data-quantidade]', qtdProduto)
  $('.buy [data-step="-1"]').disabled = qtdProduto <= 1
  $('.buy [data-step="1"]').disabled = quantidade >= loja.maxUnidades
  $('#limite').hidden = !limite
  $('#comprar').disabled = limite
  $('#frete-inicio').hidden = limite
  texto('#comprar span', unidades && !itens[cor] ? 'Adicionar à compra' : 'Comprar agora')
  texto('#adicionar', 'Adicionar Z-Link V6 ' + cores[cor])
  $('#empty').hidden = !!unidades || !!pagamento
  $('#review').hidden = !unidades || !!pagamento
  for (const chaveCor of coresLoja) {
    const qtd = itens[chaveCor]
    if (!qtd) {
      linhas.get(chaveCor)?.remove()
      linhas.delete(chaveCor)
      continue
    }
    const linha = linhas.get(chaveCor) || criarLinha(chaveCor)
    linha.querySelector('output').textContent = qtd
    linha.querySelector('.subtotal').textContent = moeda(loja[metodo] * qtd)
    linha.querySelector('[data-step="-1"]').disabled = qtd <= 1
    linha.querySelector('[data-step="1"]').disabled = unidades >= loja.maxUnidades
  }
  const outra = coresLoja.find(chaveCor => !itens[chaveCor])
  $('#incluir').hidden = !outra || unidades >= loja.maxUnidades
  if (outra) {
    texto('#incluir', '+ Adicionar Z-Link V6 ' + cores[outra])
    $('#incluir').onclick = () => alterarItem(outra, 1)
  }
  $('#qtd-frete').hidden = quantidade <= 1
  texto('#qtd-frete', 'Frete para ' + quantidade + ' unidades · ' + resumo(previsao()))
  texto('#economia', 'Economize ' + moeda((loja.cartao - loja.pix) * unidades))
  texto('#pix-total', moeda(loja.pix * unidades))
  texto('#card-total', moeda(loja.cartao * unidades))
  texto('#frete-total', entrega ? moeda(entrega.centavos) : 'A calcular')
  texto('#total', moeda(loja[metodo] * unidades + (entrega?.centavos || 0)))
  $('#dados').disabled = $('#dados').hidden = !entrega
  texto('#continuar', emPagamento ? 'Processando…' : !entrega ? 'Calcular frete' :
    (simulacao ? 'Teste · ' : '') + (metodo === 'pix' ? 'Gerar Pix' : 'Ir para o Mercado Pago'))
  $('#continuar').disabled = emPagamento || botaoCEP.disabled
}
function mostrarCarrinho(comprar = false) {
  const anterior = totalUnidades(previsao())
  if (comprar) {
    const novos = { ...itens, [cor]: qtdProduto }
    if (!itensValidos(novos)) return
    itens = novos
    salvar()
  }
  emRevisao = true
  texto('#titulo-pedido', 'Seu carrinho')
  $('#status').hidden = true
  $('#frete-carrinho').append($('#frete'))
  if (anterior !== totalUnidades(itens)) invalidar()
  else atualizar()
  if (!carrinho.open) carrinho.showModal()
  carrinho.scrollTop = 0
}

todos('[data-whatsapp]').forEach(a => { a.href = urlSuporte('Olá! Gostaria de saber mais sobre a Z-Link V6.') })
todos('.buy [data-step]').forEach(b => {
  b.onclick = () => {
    qtdProduto += Number(b.dataset.step)
    if (itens[cor]) alterarItem(cor, qtdProduto)
    else invalidar()
  }
})

async function api(caminho, dados) {
  const resposta = await fetch(loja.api + caminho, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dados), signal: AbortSignal.timeout(27000)
  })
  const resultado = await resposta.json().catch(() => ({}))
  if (!resposta.ok || !Object.keys(resultado).length) {
    const erro = Error(resultado.erro || 'Serviço indisponível no momento. Tente novamente mais tarde.')
    erro.status = resposta.status
    throw erro
  }
  return resultado
}
function mensagem(erro) {
  return erro.status ? erro.message : 'A conexão falhou. Verifique a internet e tente novamente.'
}
function formatarCEP(cep) {
  return cep.replace(/\D/g, '').slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2')
}
function invalidar() {
  consulta++
  entrega = idPedido = null
  simulacao = false
  botaoCEP.disabled = false
  texto('#aviso', '')
  texto('#erro-pedido', '')
  texto('#opcoes', '')
  texto('#form-cep button', 'Calcular')
  atualizar()
}
todos('[data-fechar]').forEach(b => b.onclick = () => b.closest('dialog').close())
todos('dialog').forEach(d => d.addEventListener('click', e => {
  if (e.target !== d || emPagamento) return
  const r = d.getBoundingClientRect()
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close()
}))
$('#privacidade').onclick = () => $('#politica').showModal()
function menu(aberto) {
  $('#nav').classList.toggle('open', aberto)
  $('#menu-btn').setAttribute('aria-expanded', String(aberto))
  $('#menu-btn').setAttribute('aria-label', aberto ? 'Fechar menu' : 'Abrir menu')
}
$('#menu-btn').onclick = () => menu(!$('#nav').classList.contains('open'))
document.addEventListener('click', e => { if (!e.target.closest('#menu-btn')) menu(false) })
document.addEventListener('keydown', e => { if (e.key === 'Escape') menu(false) })

texto('#valor', moeda(loja.pix))
texto('#anterior', moeda(loja.original))
texto('#cartao', moeda(loja.cartao))
texto('#desconto', Math.round(100 * (loja.original - loja.pix) / loja.original) + '% OFF')
$('#comprar').onclick = $('#adicionar').onclick = () => mostrarCarrinho(true)
$('#carrinho').onclick = () => mostrarCarrinho()
carrinho.addEventListener('cancel', e => { if (emPagamento) e.preventDefault() })
carrinho.addEventListener('close', () => {
  clearInterval(intervalo)
  const antes = totalUnidades(itens)
  emRevisao = false
  if (antes && !itens[cor]) {
    cor = Object.keys(itens)[0]
    selecionarCor(cor)
    salvar()
  }
  qtdProduto = itens[cor] || 1
  $('#frete-inicio').append($('#frete'))
  if (antes !== totalUnidades(previsao())) invalidar()
  else atualizar()
  if (pagamento) {
    pagamento = null
    idPedido = null
    invalidar()
    const url = new URL(location.href)
    if (url.searchParams.has('pedido')) history.replaceState({}, '', url.pathname)
  }
})
for (const uf of 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '))
  checkout.elements.uf.add(new Option(uf, uf))

campoCEP.addEventListener('input', () => {
  campoCEP.value = formatarCEP(campoCEP.value)
  campoCEP.removeAttribute('aria-invalid')
  invalidar()
})
function escolher(opcao) {
  entrega = opcao
  idPedido = null
  texto('#erro-pedido', '')
  atualizar()
}
function mostrarOpcao(opcao, index) {
  const label = document.createElement('label')
  label.className = 'choice'
  const radio = document.createElement('input')
  radio.type = 'radio'
  radio.name = 'servico'
  radio.value = opcao.id
  radio.checked = index === 0
  radio.onchange = () => escolher(opcao)
  const nome = document.createElement('span')
  nome.textContent = [opcao.empresa, opcao.servico].filter(Boolean).join(' · ')
  const prazo = document.createElement('small')
  const dias = (opcao.min === opcao.max ? '' : opcao.min + ' a ') + opcao.max
  prazo.textContent = dias + (opcao.max === 1 ? ' dia útil' : ' dias úteis') + ' após a postagem'
  nome.append(prazo)
  const valor = document.createElement('b')
  valor.textContent = moeda(opcao.centavos)
  label.append(radio, nome, valor)
  $('#opcoes').append(label)
}
$('#form-cep').onsubmit = async e => {
  e.preventDefault()
  if (emPagamento) return
  invalidar()
  const seq = consulta
  const produtos = previsao()
  const quantidade = totalUnidades(produtos)
  const cep = campoCEP.value
  if (!/^\d{5}-\d{3}$/.test(cep) || cep === '00000-000') {
    texto('#aviso', 'Informe um CEP válido com 8 dígitos.')
    campoCEP.setAttribute('aria-invalid', 'true')
    campoCEP.focus()
    return
  }
  botaoCEP.disabled = true
  texto('#form-cep button', 'Calculando…')
  atualizar()
  try {
    const cotacao = await api('frete', { cep, quantidade })
    if (consulta !== seq) return
    simulacao = cotacao.simulacao
    if (simulacao) texto('#aviso', 'Simulação de frete em ambiente de teste.')
    cotacao.opcoes.forEach(mostrarOpcao)
    escolher(cotacao.opcoes[0])
  } catch (erro) {
    if (consulta !== seq) return
    texto('#aviso', mensagem(erro))
    const link = document.createElement('a')
    link.textContent = 'Consultar entrega pelo WhatsApp'
    link.href = urlSuporte('Olá! Qual é o frete para ' + resumo(produtos) + ' no CEP ' + cep + '?')
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    $('#aviso').append(link)
  } finally {
    if (consulta === seq) {
      botaoCEP.disabled = false
      texto('#form-cep button', 'Calcular')
      atualizar()
    }
  }
}

checkout.oninput = () => {
  idPedido = null
  metodo = checkout.elements.metodo.value
  texto('#erro-pedido', '')
  atualizar()
}
function bloquear(valor) {
  emPagamento = valor
  $('#pedido .close').disabled = valor
  $('#review').inert = valor
  atualizar()
}
checkout.onsubmit = async e => {
  e.preventDefault()
  if (emPagamento) return
  if (!entrega) {
    campoCEP.focus()
    $('#form-cep').requestSubmit()
    return
  }
  const { metodo: meio, ...destinatario } = Object.fromEntries(new FormData(checkout))
  idPedido ||= crypto.randomUUID()
  const quantidade = totalUnidades(itens)
  const dados = {
    id: idPedido, metodo: meio, destinatario, itens, quantidade, cep: campoCEP.value,
    servico: entrega.id, total: loja[meio] * quantidade + entrega.centavos, simulacao
  }
  texto('#erro-pedido', '')
  bloquear(true)
  try {
    const p = await api('pedido', dados)
    if (p.url) { location.assign(p.url); return }
    mostrarPagamento(p)
  } catch (erro) {
    if (erro.status === 409 && erro.message.includes('entrega')) {
      invalidar()
      texto('#aviso', mensagem(erro))
      campoCEP.scrollIntoView({ block: 'center' })
    } else texto('#erro-pedido', mensagem(erro))
  } finally { bloquear(false) }
}

const situacoes = {
  pago: 'Pagamento aprovado', pendente: 'Aguardando pagamento', recusado: 'Pagamento recusado',
  cancelado: 'Pagamento cancelado', estornado: 'Pagamento estornado', contestado: 'Pagamento em análise'
}
async function verificar() {
  if (!pagamento || $('#verificar').disabled) return
  const atual = pagamento
  $('#verificar').disabled = true
  try {
    const { situacao, simulacao } = await api('status', { id: atual.id, pagamento: atual.pagamento })
    if (atual !== pagamento) return
    texto('#resultado', (simulacao ? 'Teste · ' : '') + situacoes[situacao])
    if (situacao !== 'pendente') {
      clearInterval(intervalo)
      $('#pix-info').hidden = true
      $('#verificar').hidden = true
      if (situacao === 'pago') {
        itens = {}
        qtdProduto = 1
        salvar()
        atualizar()
        $('#empty').hidden = true
        checkout.reset()
        metodo = 'pix'
      }
      texto('#instrucao', situacao === 'pago' ? 'Obrigado pela compra! Guarde o número do seu pedido.' :
        'Para confirmar os detalhes, fale com o suporte e informe o número do pedido.')
    } else if (atual.validade && Date.parse(atual.validade) < Date.now()) {
      $('#pix-info').hidden = true
      texto('#instrucao', 'O prazo do Pix acabou. Confira o pagamento antes de fazer outro pedido.')
      clearInterval(intervalo)
    }
  } catch (erro) {
    if (atual === pagamento) {
      texto('#resultado', mensagem(erro))
      clearInterval(intervalo)
    }
  } finally { $('#verificar').disabled = false }
}
function mostrarPagamento(p) {
  pagamento = p
  $('#empty').hidden = $('#review').hidden = true
  $('#status').hidden = $('#verificar').hidden = false
  $('#pix-info').hidden = !p.codigo
  texto('#titulo-pedido', p.codigo ? 'Pague com Pix' : 'Seu pedido')
  texto('#referencia', 'Pedido ' + p.id)
  texto('#resultado', (p.simulacao ? 'Teste · ' : '') + 'Aguardando pagamento')
  texto('#instrucao', 'A confirmação pode levar alguns instantes.')
  if (p.codigo) {
    const hora = new Date(p.validade).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    texto('#instrucao', 'No app do seu banco, pague ' + $('#total').textContent + ' até ' + hora + ' usando o QR Code ou o código Pix.')
    $('#qr').hidden = !p.imagem
    if (p.imagem) $('#qr').src = 'data:image/png;base64,' + p.imagem
    $('#codigo').value = p.codigo
    texto('#copiar', 'Copiar código Pix')
  }
  if (!carrinho.open) carrinho.showModal()
  carrinho.scrollTop = 0
  clearInterval(intervalo)
  let tentativas = 0
  intervalo = setInterval(() => {
    if (++tentativas >= 90) clearInterval(intervalo)
    if (!document.hidden) verificar()
  }, 10000)
  if (!p.codigo) verificar()
}
$('#verificar').onclick = verificar
$('#copiar').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('#codigo').value)
    texto('#copiar', 'Código copiado')
  } catch {
    $('#codigo').select()
    texto('#copiar', 'Selecione e copie o código acima')
  }
}

atualizar()
const query = new URLSearchParams(location.search)
if (query.get('pedido')) {
  const numero = query.get('payment_id') || query.get('collection_id')
  mostrarPagamento({ id: query.get('pedido'), pagamento: /^\d+$/.test(numero) ? numero : null })
}
