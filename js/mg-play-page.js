import { tools } from './mg-tools-common.js'

// The play page: a branded rail of choices beside the engine's board, which
// runs in an iframe through the Tools SDK. The page address carries the game
// (?family=chess&variant=almost-chess) so a link, or a redirect from an older
// site, opens the board it names.

const RULES_SITE = 'https://rules.moddable.games'

const familySelect = document.getElementById('play-family')
const variantSelect = document.getElementById('play-variant')
const difficultySelect = document.getElementById('play-difficulty')
const difficultyGroup = document.getElementById('play-difficulty-group')
const statusLine = document.getElementById('play-status')
const statusBar = document.getElementById('play-bar')
const gameName = document.getElementById('play-game-name')
const againButton = document.getElementById('play-again')
const rulesLink = document.getElementById('play-rules')
const boardWrap = document.getElementById('play-board')

const params = new URLSearchParams(location.search)
let family = params.get('family') || 'chess'
let variant = params.get('variant') || 'standard'

// The variant a family opens on when the address does not name one. Most
// families have a 'standard'; these do not, and their first variant
// alphabetically is not the game most people mean.
const OPENING_VARIANT = {
  draughts: 'english',
  mancala: 'kalah',
  morris: 'nine-mens-morris',
}

function openingVariant(slugs) {
  const preferred = [OPENING_VARIANT[family], 'standard'].find(slug => slugs.includes(slug))
  return preferred || slugs[0] || 'standard'
}

function labelFor(slug) {
  return slug
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[-_]/g, ' ')
    .replace(/^\w/, c => c.toUpperCase())
}

function fillSelect(select, options, selected) {
  select.replaceChildren(...options.map(({ value, label }) => {
    const option = document.createElement('option')
    option.value = value
    option.textContent = label
    option.selected = value === selected
    return option
  }))
  select.disabled = false
}

// Keep the address in step with the board, so it can be copied and shared.
function rememberChoice() {
  const next = new URLSearchParams()
  next.set('family', family)
  if (variant !== 'standard') next.set('variant', variant)
  history.replaceState(null, '', `${location.pathname}?${next}`)
  rulesLink.href = `${RULES_SITE}/${encodeURIComponent(family)}/variants/${encodeURIComponent(variant)}/`
  gameName.textContent = variantSelect.selectedOptions[0]?.textContent || labelFor(variant)
}

// The bar on the board says whose move it is; when a game ends it changes
// colour, gives the result and offers the next game.
function showStatus(text, gameOver) {
  statusLine.textContent = text
  statusBar.classList.toggle('is-over', gameOver)
  againButton.hidden = !gameOver
}

function newGame() {
  showStatus('', false)
  embed.newGame()
}

function opponent() {
  return document.querySelector('input[name="opponent"]:checked').value
}

// The engine's embed can change variant in place but not family, so a new
// family loads a fresh board carrying the current choices. The new board
// loads out of sight on top of the old one and replaces it once it reports
// ready, so a change of game never shows a half-loaded page.
let embed
function mountBoard() {
  showStatus('', false)
  // A board still loading from an earlier choice is no longer wanted.
  boardWrap.querySelectorAll('.play-board__frame.is-loading').forEach(stale => stale.remove())
  const frame = document.createElement('div')
  frame.className = 'play-board__frame is-loading'
  boardWrap.append(frame)
  const next = tools.embed.play(frame, {
    params: { family, variant, difficulty: difficultySelect.value, opponent: opponent() },
    title: 'Moddable.Games board',
    height: 620,
    onReady: () => {
      if (embed !== next) return
      boardWrap.querySelectorAll('.play-board__frame').forEach(old => { if (old !== frame) old.remove() })
      frame.classList.remove('is-loading')
      boardWrap.classList.add('is-ready')
    },
  })
  embed = next
}
mountBoard()

async function loadVariants() {
  const result = await tools.play.listVariants({ family })
  const variants = (result.result || result).variants || []
  const slugs = variants.map(v => v.slug || v.name)
  if (!slugs.includes(variant)) variant = openingVariant(slugs)
  fillSelect(variantSelect, variants.map(v => {
    const value = v.slug || v.name
    return { value, label: v.label || labelFor(value) }
  }), variant)
}

async function loadFamilies() {
  const result = await tools.play.listFamilies()
  const families = (result.result || result).families || []
  if (!families.some(f => f.name === family)) family = 'chess'
  fillSelect(familySelect, families.map(f => ({
    value: f.name,
    label: `${f.label} (${f.variants})`,
  })), family)
  await loadVariants()
  rememberChoice()
}

familySelect.addEventListener('change', async () => {
  family = familySelect.value
  variant = ''
  await loadVariants()
  mountBoard()
  rememberChoice()
})

variantSelect.addEventListener('change', () => {
  variant = variantSelect.value
  embed.setVariant(variant)
  rememberChoice()
})

difficultySelect.addEventListener('change', () => embed.setDifficulty(difficultySelect.value))

document.querySelectorAll('input[name="opponent"]').forEach(input => {
  input.addEventListener('change', () => {
    embed.send('game:setOpponent', { opponent: input.value })
    difficultyGroup.hidden = input.value !== 'ai'
  })
})

// Fullscreen shows only the table. Browsers without element fullscreen
// (iPhone Safari) get the panel stretched over the window instead.
const exitButton = document.getElementById('play-exit')

document.getElementById('play-fullscreen').addEventListener('click', () => {
  if (boardWrap.requestFullscreen) {
    boardWrap.requestFullscreen().catch(() => boardWrap.classList.add('is-expanded'))
  } else {
    boardWrap.classList.add('is-expanded')
  }
  exitButton.focus()
})

exitButton.addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen()
  boardWrap.classList.remove('is-expanded')
})

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && boardWrap.classList.contains('is-expanded')) boardWrap.classList.remove('is-expanded')
})

document.getElementById('play-new').addEventListener('click', newGame)
againButton.addEventListener('click', newGame)
document.getElementById('play-undo').addEventListener('click', () => embed.undo())
document.getElementById('play-flip').addEventListener('click', () => embed.flip())

// The board reports whose turn it is and how a game ended.
window.addEventListener('message', event => {
  const data = event.data
  if (!data || data.type !== 'game:status' || typeof data.text !== 'string') return
  showStatus(data.text, Boolean(data.gameOver))
})

loadFamilies().catch(() => {
  statusLine.textContent = 'The game list could not load. The board still plays chess; refresh to try again.'
})
