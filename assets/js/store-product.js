/* ═══════════════════════════════════════════
   SAFEGATE — store-product.js
   Individual product page: image gallery, qty, add to cart / buy now
═══════════════════════════════════════════ */

const supabaseClient = window.supabase.createClient(
  'https://wrhwppgboydcsljnkwtm.supabase.co',
  'sb_publishable_bskOb6jJOZqsFEmlXkhwiw_8QVyUmhb'
)

let store   = null
let product = null
let slug    = null
let qty     = 1

document.addEventListener('DOMContentLoaded', async () => {
  lucide.createIcons()
  initTheme()

  const params = new URLSearchParams(window.location.search)
  slug = params.get('slug')
  const productId = params.get('product')

  if (!slug || !productId) { showError("This product link isn't valid."); return }

  await loadProduct(productId)
})

function initTheme() {
  const saved = localStorage.getItem('sg-theme')
  setTheme(saved || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))
  document.getElementById('themeToggle').addEventListener('click', () => {
    setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark')
  })
}
function setTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme)
  document.getElementById('themeIconSun').style.display  = theme === 'dark' ? 'none'  : 'block'
  document.getElementById('themeIconMoon').style.display = theme === 'dark' ? 'block' : 'none'
  localStorage.setItem('sg-theme', theme)
}

function showError(msg) {
  document.getElementById('loadingState').style.display = 'none'
  document.getElementById('errorState').style.display = 'block'
  document.getElementById('errorMessage').textContent = msg
}

function formatCurrency(n) {
  return '₦' + (parseFloat(n) || 0).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
function escHtml(str) {
  if (str === null || str === undefined) return ''
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;')
}

async function loadProduct(productId) {
  const { data: productRow, error: pErr } = await supabaseClient
    .from('products').select('*').eq('id', productId).eq('is_active', true).maybeSingle()

  if (pErr || !productRow) { showError("This product doesn't exist or is no longer available."); return }
  product = productRow

  const { data: storeRow, error: sErr } = await supabaseClient
    .from('stores').select('*').eq('store_slug', slug).eq('is_active', true).maybeSingle()

  if (sErr || !storeRow || storeRow.seller_id !== product.seller_id) {
    showError("This product doesn't exist or is no longer available.")
    return
  }
  store = storeRow

  renderProduct()
  document.getElementById('loadingState').style.display = 'none'
  document.getElementById('productView').style.display = 'grid'

  initCartUI(slug)
  initListeners()
}

function renderProduct() {
  document.title = `${product.name} — ${store.store_name} — SafeGate`

  document.getElementById('pdShopLink').href = `store.html?slug=${encodeURIComponent(slug)}`
  document.getElementById('pdShopName').textContent = `Back to ${store.store_name}`

  const categoryTag = document.getElementById('pdCategoryTag')
  if (product.category) {
    categoryTag.textContent = product.category
    categoryTag.href = `store.html?slug=${encodeURIComponent(slug)}&category=${encodeURIComponent(product.category)}`
    categoryTag.style.display = 'inline-block'
  }

  document.getElementById('pdName').textContent = product.name

  const priceEl = document.getElementById('pdPrice')
  const onSale = product.compare_at_price && product.compare_at_price > product.price
  document.getElementById('pdPriceCurrent').textContent = formatCurrency(product.price)
  priceEl.classList.toggle('on-sale', !!onSale)
  if (onSale) {
    const compareEl = document.getElementById('pdPriceCompare')
    compareEl.textContent = formatCurrency(product.compare_at_price)
    compareEl.style.display = 'inline'
  }

  // Savings (only when the seller really set a higher "was" price)
  if (onSale) {
    const was = parseFloat(product.compare_at_price), now = parseFloat(product.price)
    const pct = Math.round((1 - now / was) * 100)
    const saveEl = document.getElementById('pdSave')
    saveEl.textContent = `You save ${formatCurrency(was - now)}${pct > 0 ? ` (${pct}% off)` : ''}`
    saveEl.style.display = 'inline-block'
  }
  updateTotalNote()

  // Description: lines starting with - * or a bullet become highlights; the rest stays as text
  if (product.description) {
    const lines = String(product.description).split(/\r?\n/).map(l => l.trim()).filter(Boolean)
    const isB = l => /^[-*\u2022]\s+/.test(l)
    const text = lines.filter(l => !isB(l)).join('\n')
    const bullets = lines.filter(isB).map(l => l.replace(/^[-*\u2022]\s+/, ''))
    const d = document.getElementById('pdDesc')
    if (text) { d.textContent = text; d.style.display = 'block' }
    if (bullets.length) {
      document.getElementById('pdHighlights').innerHTML = bullets.map(b => `<li>${escHtml(b)}</li>`).join('')
      document.getElementById('pdHighlights').style.display = 'block'
    }
  }
  document.getElementById('pdStickyPrice').textContent = formatCurrency(product.price)
  loadSellerTrust()

  const images = (product.images && product.images.length > 0) ? product.images : []
  renderGallery(images, 0)
}

function renderGallery(images, activeIdx) {
  const main = document.getElementById('pdGalleryMain')
  const counter = document.getElementById('pdCounter')
  if (counter) {
    counter.textContent = `${activeIdx + 1} / ${images.length}`
    counter.style.display = images.length > 1 ? 'block' : 'none'
  }
  if (images.length > 0) {
    main.innerHTML = `<img src="${images[activeIdx]}" alt="${escHtml(product.name)}">`
    main.onclick = () => openPdLightbox(images[activeIdx])
  } else {
    main.innerHTML = '<i data-lucide="image" width="40" height="40"></i>'
  }

  const thumbs = document.getElementById('pdThumbs')
  thumbs.innerHTML = images.map((url, i) => `
    <div class="pd-thumb ${i === activeIdx ? 'active' : ''}" data-idx="${i}">
      <img src="${url}" alt="${escHtml(product.name)} photo ${i + 1}">
    </div>
  `).join('')

  thumbs.querySelectorAll('.pd-thumb').forEach(t => {
    t.addEventListener('click', () => renderGallery(images, Number(t.dataset.idx)))
  })
  lucide.createIcons()
}

function updateQtyDisplay() {
  document.getElementById('pdQtyValue').textContent = qty
  updateTotalNote()
}

// Same fee formula the server uses (1.5%, minimum ₦200): show the real total up front, no surprise at checkout
function updateTotalNote() {
  const el = document.getElementById('pdTotalNote')
  if (!el || !product) return
  const subtotal = parseFloat(product.price) * qty
  const fee = Math.max(subtotal * 0.015, 200)
  el.innerHTML = `Total at checkout <b>${formatCurrency(subtotal + fee)}</b> <span>incl. ${formatCurrency(fee)} escrow fee</span>`
}

// Seller trust: only real numbers (no rating shown when there are none)
async function loadSellerTrust() {
  const box = document.getElementById('pdSeller')
  try {
    const [s, b, r] = await Promise.all([
      supabaseClient.rpc('get_sellers_public', { p_ids: [store.seller_id] }),
      supabaseClient.rpc('get_seller_badge_info', { p_seller_id: store.seller_id }),
      supabaseClient.rpc('get_seller_rating_info', { p_seller_id: store.seller_id }),
    ])
    const seller = s.data && s.data[0]
    const bi = Array.isArray(b.data) ? b.data[0] : b.data
    const ri = Array.isArray(r.data) ? r.data[0] : r.data
    const done = (bi && bi.completed_count) || 0
    const parts = []
    parts.push(`<b>${escHtml((seller && seller.name) || store.store_name)}</b>`)
    if (bi && bi.is_verified) parts.push('<span class="pd-verified">Verified Vendor</span>')
    if (ri && ri.rating_count > 0) parts.push(`<span>${Number(ri.avg_rating).toFixed(1)} \u2605 (${ri.rating_count} rating${ri.rating_count === 1 ? '' : 's'})</span>`)
    else parts.push('<span>New seller, no ratings yet</span>')
    if (done > 0) parts.push(`<span>${done} completed order${done === 1 ? '' : 's'}</span>`)
    box.innerHTML = '<span class="pd-seller-label">Sold by</span> ' + parts.join('<i>\u00B7</i>')
    box.style.display = 'block'
  } catch (e) { /* non-critical: page works without it */ }
}

function openPdLightbox(src) {
  const lb = document.getElementById('pdLightbox')
  document.getElementById('pdLightboxImg').src = src
  lb.classList.add('open'); lb.setAttribute('aria-hidden', 'false')
}
function closePdLightbox() {
  const lb = document.getElementById('pdLightbox')
  lb.classList.remove('open'); lb.setAttribute('aria-hidden', 'true')
}

function showToast(msg) {
  const toast = document.getElementById('toast')
  document.getElementById('toastMsg').textContent = msg
  toast.classList.add('show')
  setTimeout(() => toast.classList.remove('show'), 2200)
}

function initListeners() {
  document.getElementById('pdQtyDec').addEventListener('click', () => {
    if (qty > 1) { qty--; updateQtyDisplay() }
  })
  document.getElementById('pdQtyInc').addEventListener('click', () => {
    qty++; updateQtyDisplay()
  })

  document.getElementById('pdAddToCartBtn').addEventListener('click', () => {
    addToCart(slug, product, qty)
    showToast(`${product.name} added to cart`)
  })

  document.getElementById('pdBuyNowBtn').addEventListener('click', () => {
    addToCart(slug, product, qty)
    document.getElementById('cartBackdrop').classList.add('open')
  })

  // photo zoom
  document.getElementById('pdLightbox').addEventListener('click', closePdLightbox)
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closePdLightbox() })

  // sticky buy bar: appears when the main buttons are off screen
  const sticky = document.getElementById('pdSticky')
  document.getElementById('pdStickyBuy').addEventListener('click', () => document.getElementById('pdBuyNowBtn').click())
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([en]) => {
      const show = !en.isIntersecting && en.boundingClientRect.top < 0
      sticky.classList.toggle('show', show); sticky.setAttribute('aria-hidden', show ? 'false' : 'true')
    }).observe(document.getElementById('pdActions') || document.getElementById('pdBuyNowBtn'))
  }
}
