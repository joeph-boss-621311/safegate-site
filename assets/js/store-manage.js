/* ═══════════════════════════════════════════
   SAFEGATE — store-manage.js
   Seller store builder: store settings + product CRUD
═══════════════════════════════════════════ */

const supabaseClient = window.supabase.createClient(
  'https://wrhwppgboydcsljnkwtm.supabase.co',
  'sb_publishable_bskOb6jJOZqsFEmlXkhwiw_8QVyUmhb'
)

// TESTING MODE — set to false once sellers are expected to verify before
// opening a store (mirrors the same flag in dashboard-seller-new.js).
// When TRUE: any seller can build a store (bypass lock)
const BYPASS_VERIFICATION = true

const AMOUNT_MIN = 500
const AMOUNT_MAX = 10_000_000
const MAX_PRODUCT_IMAGES = 6

let currentUser    = null
let currentProfile = null
let currentStore    = null
let products         = []
let bannerFile        = null
let bannerPreviewUrl  = null
let editingProductId  = null
let productImages     = [] // { file: File|null, url: string, isExisting: bool }
let categories         = [] // store's category names, e.g. ["Shoes", "Bags"]
let productSearchQuery = ''
let productSortMode    = 'newest'
let selectMode         = false
let selectedProductIds = new Set()

// ── INIT ─────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  lucide.createIcons()
  initTheme()
  await checkAuth()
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

// ── AUTH GUARD ───────────────────────────────────────────
async function checkAuth() {
  const { data: { session } } = await supabaseClient.auth.getSession()
  if (!session) { window.location.href = 'auth.html'; return }

  const { data: profile, error } = await supabaseClient
    .from('users').select('*').eq('auth_id', session.user.id).single()

  if (error || !profile) { window.location.href = 'auth.html'; return }

  if (profile.role !== 'seller') {
    window.location.href = profile.role === 'buyer' ? 'dashboard-buyer.html' : 'admin.html'
    return
  }
  if (profile.is_banned) {
    await supabaseClient.auth.signOut()
    window.location.href = 'auth.html?banned=1'
    return
  }

  currentUser    = session.user
  currentProfile = profile
  populateSidebarUser(profile)

  const isVerified = BYPASS_VERIFICATION || profile.nin_status === 'verified'
  if (!isVerified) {
    showLockScreen()
  } else {
    await Promise.all([loadStore(), loadProducts()])
    computeStats() // loadStore()/loadProducts() run in parallel — re-run once both have landed
    showForm()
    initListeners()
  }

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await supabaseClient.auth.signOut()
    window.location.href = 'auth.html'
  })

  lucide.createIcons()
}

function populateSidebarUser(profile) {
  const initials = profile.name.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase()
  const av = document.getElementById('sidebarAvatar')
  if (profile.avatar_url) {
    av.innerHTML = `<img src="${profile.avatar_url}" alt="avatar" class="avatar-img">`
    av.classList.add('has-photo')
  } else {
    av.textContent = initials
    av.classList.remove('has-photo')
  }
  document.getElementById('sidebarUserName').textContent = profile.name.split(' ')[0]
}

function showLockScreen() {
  document.getElementById('lockScreen').style.display  = 'flex'
  document.getElementById('pageContent').style.display = 'none'
}
function showForm() {
  document.getElementById('lockScreen').style.display  = 'none'
  document.getElementById('pageContent').style.display = 'flex'
}

// ── STORE ────────────────────────────────────────────────
async function loadStore() {
  const { data } = await supabaseClient
    .from('stores').select('*').eq('seller_id', currentProfile.id).maybeSingle()
  currentStore = data || null

  if (currentStore) {
    document.getElementById('storeName').value = currentStore.store_name || ''
    document.getElementById('storeSlug').value = currentStore.store_slug || ''
    document.getElementById('storeBio').value  = currentStore.bio || ''
    document.getElementById('storeActiveToggle').checked = currentStore.is_active
    categories = Array.isArray(currentStore.categories) ? currentStore.categories : []
    if (currentStore.banner_url) {
      bannerPreviewUrl = currentStore.banner_url
      renderBannerPreview(currentStore.banner_url)
    }
  }
  renderCategoryChips()
  renderSharePanel()
}

function renderCategoryChips() {
  const list = document.getElementById('categoryChipList')
  list.innerHTML = categories.map((cat, i) => `
    <span class="category-chip">
      ${escHtml(cat)}
      <button type="button" class="category-chip-remove" data-idx="${i}" aria-label="Remove ${escHtml(cat)}">
        <i data-lucide="x" width="10" height="10"></i>
      </button>
    </span>
  `).join('')

  list.querySelectorAll('.category-chip-remove').forEach(btn => {
    btn.addEventListener('click', () => {
      categories.splice(Number(btn.dataset.idx), 1)
      renderCategoryChips()
    })
  })
  lucide.createIcons()
}

function addCategory() {
  const input = document.getElementById('categoryInput')
  const name = input.value.trim()
  if (!name) return
  if (categories.some(c => c.toLowerCase() === name.toLowerCase())) {
    showToast('That category already exists.')
    return
  }
  categories.push(name)
  input.value = ''
  renderCategoryChips()
}

// .global-error is display:none until the 'visible' class is added — setting
// only textContent (as every call site here used to) left it invisible even
// when an error genuinely fired, which looked like "nothing happens".
function showFieldMsg(el, msg) {
  el.textContent = msg
  el.classList.toggle('visible', !!msg)
}

function slugify(str) {
  return (str || '').toLowerCase().trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 60)
}

function renderBannerPreview(url) {
  document.getElementById('bannerDropInner').innerHTML = `<img src="${url}" alt="Store banner">`
}

async function saveStore() {
  const errEl = document.getElementById('storeErr')
  showFieldMsg(errEl, '')

  const storeName = document.getElementById('storeName').value.trim()
  let storeSlug   = slugify(document.getElementById('storeSlug').value)
  const bio       = document.getElementById('storeBio').value.trim()
  const isActive  = document.getElementById('storeActiveToggle').checked

  if (!storeName || storeName.length < 2) { showFieldMsg(errEl, 'Enter a store name (2 characters minimum).'); return }
  if (!storeSlug || storeSlug.length < 3) { showFieldMsg(errEl, 'Enter a shop link (3 characters minimum, letters/numbers/dashes).'); return }

  const btn = document.getElementById('saveStoreBtn')
  btn.disabled = true
  btn.classList.add('loading')

  try {
    // slug uniqueness check
    const { data: clash } = await supabaseClient
      .from('stores').select('id').eq('store_slug', storeSlug).maybeSingle()
    if (clash && (!currentStore || clash.id !== currentStore.id)) {
      showFieldMsg(errEl, 'That shop link is already taken — try another.')
      return
    }

    let bannerUrl = currentStore?.banner_url || null
    if (bannerFile) {
      const ext  = bannerFile.name.split('.').pop().toLowerCase()
      const path = `${currentUser.id}/banner.${ext}`
      const { error: upErr } = await supabaseClient.storage
        .from('product-images').upload(path, bannerFile, { upsert: true, cacheControl: '3600' })
      if (upErr) throw upErr
      const { data: { publicUrl } } = supabaseClient.storage.from('product-images').getPublicUrl(path)
      bannerUrl = publicUrl
    }

    const payload = {
      seller_id: currentProfile.id,
      store_name: storeName,
      store_slug: storeSlug,
      bio: bio || null,
      banner_url: bannerUrl,
      is_active: isActive,
      categories,
    }

    if (currentStore) {
      const { data, error } = await supabaseClient
        .from('stores').update(payload).eq('id', currentStore.id).select().single()
      if (error) throw error
      currentStore = data
    } else {
      const { data, error } = await supabaseClient
        .from('stores').insert(payload).select().single()
      if (error) throw error
      currentStore = data
    }

    bannerFile = null
    renderSharePanel()
    showToast('Store saved!')
  } catch (err) {
    console.error('Save store:', err)
    showFieldMsg(errEl, err.message || 'Could not save store — try again.')
  } finally {
    btn.disabled = false
    btn.classList.remove('loading')
  }
}

function renderSharePanel() {
  const panel = document.getElementById('sharePanel')
  if (!currentStore) { panel.style.display = 'none'; return }

  const shopUrl = `${window.location.origin}${window.location.pathname.replace(/[^/]*$/, '')}store.html?slug=${currentStore.store_slug}`
  panel.style.display = 'block'
  document.getElementById('shopLinkText').textContent = shopUrl
  document.getElementById('viewShopBtn').href = shopUrl

  document.getElementById('copyShopLinkBtn').onclick = () => {
    navigator.clipboard.writeText(shopUrl).then(() => {
      document.getElementById('copyShopBtnText').textContent = 'Copied!'
      showToast('Shop link copied!')
      setTimeout(() => { document.getElementById('copyShopBtnText').textContent = 'Copy' }, 2000)
    })
  }
  document.getElementById('shareShopWhatsappBtn').onclick = () => {
    const message = `Check out my shop on SafeGate — ${currentStore.store_name}. Everything is protected by escrow, your money is only released to me after you confirm delivery: ${shopUrl}`
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank')
  }
}

// ── PRODUCTS ─────────────────────────────────────────────
async function loadProducts() {
  const { data } = await supabaseClient
    .from('products').select('*').eq('seller_id', currentProfile.id).order('created_at', { ascending: false })
  products = data || []
  renderProducts()
}

function formatCurrency(n) {
  const num = parseFloat(n) || 0
  return '₦' + num.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function computeStats() {
  document.getElementById('statTotal').textContent = products.length
  document.getElementById('statActive').textContent = products.filter(p => p.is_active).length
  document.getElementById('statHidden').textContent = products.filter(p => !p.is_active).length
  document.getElementById('statCategories').textContent = categories.length
}

function getFilteredSortedProducts() {
  let list = products
  if (productSearchQuery) {
    const q = productSearchQuery.toLowerCase()
    list = list.filter(p => p.name.toLowerCase().includes(q))
  }
  list = [...list]
  if (productSortMode === 'name') list.sort((a, b) => a.name.localeCompare(b.name))
  else if (productSortMode === 'price-asc') list.sort((a, b) => a.price - b.price)
  else if (productSortMode === 'price-desc') list.sort((a, b) => b.price - a.price)
  // 'newest' — products is already ordered by created_at desc from loadProducts()
  return list
}

function renderProducts() {
  const grid  = document.getElementById('productGrid')
  const empty = document.getElementById('productsEmpty')

  computeStats()
  const list = getFilteredSortedProducts()

  if (list.length === 0) {
    grid.innerHTML = ''
    empty.style.display = 'block'
    empty.querySelector('p').textContent = products.length === 0
      ? 'No products yet — add your first one to get your shop live.'
      : 'No products match your search.'
    return
  }
  empty.style.display = 'none'

  grid.innerHTML = list.map(p => {
    const cover = (p.images && p.images[0]) || null
    const onSale = p.compare_at_price && p.compare_at_price > p.price
    const checked = selectedProductIds.has(p.id)
    return `
      <div class="product-card ${selectMode ? 'select-mode' : ''}" data-id="${p.id}">
        <input type="checkbox" class="product-card-select" data-id="${p.id}" ${checked ? 'checked' : ''} aria-label="Select ${escHtml(p.name)}">
        <div class="product-card-img">
          ${!p.is_active ? '<span class="product-card-inactive-tag">Hidden</span>' : ''}
          ${onSale ? '<span class="product-card-sale-tag">Sale</span>' : ''}
          ${cover ? `<img src="${cover}" alt="${escHtml(p.name)}">` : '<i data-lucide="image" width="28" height="28"></i>'}
          <label class="product-card-quick-toggle" title="${p.is_active ? 'Hide from shop' : 'Show in shop'}">
            <span class="switch"><input type="checkbox" class="product-quick-toggle-input" data-id="${p.id}" ${p.is_active ? 'checked' : ''}><span class="switch-track"></span></span>
          </label>
          <button type="button" class="product-card-duplicate-btn" data-id="${p.id}" title="Duplicate product" aria-label="Duplicate">
            <i data-lucide="copy" width="13" height="13"></i>
          </button>
        </div>
        <div class="product-card-body">
          ${p.category ? `<span class="product-card-category">${escHtml(p.category)}</span>` : ''}
          <span class="product-card-name">${escHtml(p.name)}</span>
          <span class="product-card-price ${onSale ? 'on-sale' : ''}">
            ${formatCurrency(p.price)}
            ${onSale ? `<span class="product-card-compare-price">${formatCurrency(p.compare_at_price)}</span>` : ''}
          </span>
        </div>
      </div>`
  }).join('')

  grid.querySelectorAll('.product-card').forEach(card => {
    card.addEventListener('click', () => {
      const id = card.dataset.id
      if (selectMode) { toggleProductSelected(id); return }
      const p = products.find(x => x.id === id)
      if (p) openProductModal(p)
    })
  })
  grid.querySelectorAll('.product-card-select').forEach(cb => {
    cb.addEventListener('click', e => e.stopPropagation())
    cb.addEventListener('change', () => toggleProductSelected(cb.dataset.id))
  })
  grid.querySelectorAll('.product-quick-toggle-input').forEach(cb => {
    cb.addEventListener('click', e => e.stopPropagation())
    cb.addEventListener('change', () => toggleProductActive(cb.dataset.id, cb.checked))
  })
  grid.querySelectorAll('.product-card-duplicate-btn').forEach(btn => {
    btn.addEventListener('click', e => { e.stopPropagation(); duplicateProduct(btn.dataset.id) })
  })
  lucide.createIcons()
}

async function toggleProductActive(id, isActive) {
  const product = products.find(p => p.id === id)
  if (product) product.is_active = isActive // optimistic
  try {
    const { error } = await supabaseClient.from('products').update({ is_active: isActive }).eq('id', id)
    if (error) throw error
    showToast(isActive ? 'Product is now visible in your shop.' : 'Product hidden from your shop.')
  } catch (err) {
    console.error('Toggle active:', err)
    if (product) product.is_active = !isActive // revert
    showToast('Could not update — try again.')
  }
  renderProducts()
}

async function duplicateProduct(id) {
  const original = products.find(p => p.id === id)
  if (!original) return
  try {
    const newId = crypto.randomUUID()
    const payload = {
      id: newId,
      seller_id: currentProfile.id,
      name: `${original.name} (copy)`,
      description: original.description,
      price: original.price,
      compare_at_price: original.compare_at_price,
      category: original.category,
      images: original.images || [],
      is_active: original.is_active,
    }
    const { error } = await supabaseClient.from('products').insert(payload)
    if (error) throw error
    await loadProducts()
    showToast('Product duplicated!')
    const copy = products.find(p => p.id === newId)
    if (copy) openProductModal(copy)
  } catch (err) {
    console.error('Duplicate product:', err)
    showToast('Could not duplicate — try again.')
  }
}

function toggleProductSelected(id) {
  if (selectedProductIds.has(id)) selectedProductIds.delete(id)
  else selectedProductIds.add(id)
  updateBulkBar()
  renderProducts()
}

function toggleSelectMode() {
  selectMode = !selectMode
  selectedProductIds.clear()
  document.getElementById('toggleSelectModeBtn').textContent = selectMode ? 'Cancel' : 'Select'
  updateBulkBar()
  renderProducts()
}

function updateBulkBar() {
  const bar = document.getElementById('bulkActionBar')
  const count = selectedProductIds.size
  if (selectMode && count > 0) {
    bar.style.display = 'flex'
    document.getElementById('bulkSelectedCount').textContent = `${count} selected`
  } else {
    bar.style.display = 'none'
  }
}

async function bulkSetActive(isActive) {
  const ids = [...selectedProductIds]
  if (ids.length === 0) return
  try {
    const { error } = await supabaseClient.from('products').update({ is_active: isActive }).in('id', ids)
    if (error) throw error
    showToast(`${ids.length} product${ids.length === 1 ? '' : 's'} ${isActive ? 'activated' : 'deactivated'}.`)
    await loadProducts()
  } catch (err) {
    console.error('Bulk set active:', err)
    showToast('Could not update selected products.')
  }
}

async function bulkDelete() {
  const ids = [...selectedProductIds]
  if (ids.length === 0) return
  if (!confirm(`Delete ${ids.length} product${ids.length === 1 ? '' : 's'}? This cannot be undone.`)) return
  try {
    const { error } = await supabaseClient.from('products').delete().in('id', ids)
    if (error) throw error
    showToast('Selected products deleted.')
    selectedProductIds.clear()
    await loadProducts()
  } catch (err) {
    console.error('Bulk delete:', err)
    showToast('Could not delete selected products.')
  }
}

function escHtml(str) {
  if (str === null || str === undefined) return ''
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;')
}

function openProductModal(product) {
  editingProductId = product ? product.id : null
  productImages = product && product.images
    ? product.images.map(url => ({ file: null, url, isExisting: true }))
    : []

  document.getElementById('productModalTitle').textContent = product ? 'Edit Product' : 'Add Product'
  document.getElementById('productNameInput').value  = product ? product.name : ''
  document.getElementById('productDescInput').value  = product ? (product.description || '') : ''
  document.getElementById('productPriceInput').value = product ? product.price : ''
  document.getElementById('productCompareAtInput').value = product && product.compare_at_price ? product.compare_at_price : ''
  document.getElementById('productActiveInput').checked = product ? product.is_active : true
  document.getElementById('deleteProductBtn').style.display = product ? 'inline-flex' : 'none'
  showFieldMsg(document.getElementById('productErr'), '')

  const categorySelect = document.getElementById('productCategoryInput')
  categorySelect.innerHTML = '<option value="">Uncategorized</option>' +
    categories.map(c => `<option value="${escHtml(c)}">${escHtml(c)}</option>`).join('')
  categorySelect.value = product && product.category ? product.category : ''

  renderImageStrip()
  openModal('productBackdrop')
  lucide.createIcons()
}

function closeProductModalFn() {
  closeModal('productBackdrop')
  editingProductId = null
  productImages = []
}

function renderImageStrip() {
  const strip = document.getElementById('productImageStrip')
  strip.innerHTML = productImages.map((img, i) => `
    <div class="product-thumb" data-idx="${i}">
      <img src="${img.url}" alt="Product photo ${i + 1}">
      ${i === 0 ? '<span class="product-thumb-cover-tag">Cover</span>' : ''}
      <button type="button" class="product-thumb-remove" data-idx="${i}" aria-label="Remove photo">
        <i data-lucide="x" width="11" height="11"></i>
      </button>
    </div>
  `).join('')

  strip.querySelectorAll('.product-thumb-remove').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation()
      productImages.splice(Number(btn.dataset.idx), 1)
      renderImageStrip()
    })
  })

  document.getElementById('productImageDrop').style.display =
    productImages.length >= MAX_PRODUCT_IMAGES ? 'none' : 'flex'

  lucide.createIcons()
}

function handleProductImageFiles(files) {
  const allowed = ['image/jpeg', 'image/png', 'image/webp']
  const remaining = MAX_PRODUCT_IMAGES - productImages.length
  const toAdd = Array.from(files).slice(0, remaining)

  toAdd.forEach(file => {
    if (!allowed.includes(file.type)) { showToast('Only JPG, PNG or WebP allowed.'); return }
    if (file.size > 3 * 1024 * 1024) { showToast('Each image must be under 3 MB.'); return }
    const reader = new FileReader()
    reader.onload = e => {
      productImages.push({ file, url: e.target.result, isExisting: false })
      renderImageStrip()
    }
    reader.readAsDataURL(file)
  })
}

async function saveProduct() {
  const errEl = document.getElementById('productErr')
  showFieldMsg(errEl, '')

  const name       = document.getElementById('productNameInput').value.trim()
  const description = document.getElementById('productDescInput').value.trim()
  const category   = document.getElementById('productCategoryInput').value || null
  const priceRaw   = document.getElementById('productPriceInput').value.replace(/,/g, '')
  const price      = parseFloat(priceRaw)
  const compareAtRaw = document.getElementById('productCompareAtInput').value.replace(/,/g, '')
  const compareAtPrice = compareAtRaw ? parseFloat(compareAtRaw) : null
  const isActive   = document.getElementById('productActiveInput').checked

  if (!name || name.length < 2) { showFieldMsg(errEl, 'Enter a product name.'); return }
  if (!priceRaw || isNaN(price) || price < AMOUNT_MIN || price > AMOUNT_MAX) {
    showFieldMsg(errEl, `Enter a valid price between ₦${AMOUNT_MIN.toLocaleString()} and ₦${AMOUNT_MAX.toLocaleString()}.`)
    return
  }
  if (compareAtRaw && (isNaN(compareAtPrice) || compareAtPrice <= price)) {
    showFieldMsg(errEl, 'Compare-at price must be a number greater than the price.')
    return
  }

  const btn = document.getElementById('saveProductBtn')
  btn.disabled = true
  btn.classList.add('loading')

  try {
    const productId = editingProductId || crypto.randomUUID()

    const finalImages = []
    for (let i = 0; i < productImages.length; i++) {
      const img = productImages[i]
      if (img.isExisting) {
        finalImages.push(img.url)
      } else {
        const ext  = (img.file.name.split('.').pop() || 'jpg').toLowerCase()
        const path = `${currentUser.id}/${productId}/${Date.now()}-${i}.${ext}`
        const { error: upErr } = await supabaseClient.storage
          .from('product-images').upload(path, img.file, { upsert: true, cacheControl: '3600' })
        if (upErr) throw upErr
        const { data: { publicUrl } } = supabaseClient.storage.from('product-images').getPublicUrl(path)
        finalImages.push(publicUrl)
      }
    }

    const payload = {
      seller_id: currentProfile.id,
      name, description: description || null, price,
      category, compare_at_price: compareAtPrice,
      images: finalImages,
      is_active: isActive,
    }

    if (editingProductId) {
      const { error } = await supabaseClient.from('products').update(payload).eq('id', editingProductId)
      if (error) throw error
    } else {
      const { error } = await supabaseClient.from('products').insert({ id: productId, ...payload })
      if (error) throw error
    }

    closeProductModalFn()
    await loadProducts()
    showToast('Product saved!')
  } catch (err) {
    console.error('Save product:', err)
    showFieldMsg(errEl, err.message || 'Could not save product — try again.')
  } finally {
    btn.disabled = false
    btn.classList.remove('loading')
  }
}

async function deleteProduct() {
  if (!editingProductId) return
  if (!confirm('Delete this product? This cannot be undone.')) return

  try {
    const { error } = await supabaseClient.from('products').delete().eq('id', editingProductId)
    if (error) throw error
    closeProductModalFn()
    await loadProducts()
    showToast('Product deleted.')
  } catch (err) {
    console.error('Delete product:', err)
    showToast('Could not delete product.')
  }
}

// ── MODAL HELPERS ────────────────────────────────────────
function openModal(backdropId) {
  const el = document.getElementById(backdropId)
  el.setAttribute('aria-hidden', 'false')
  el.classList.add('visible')
  document.body.style.overflow = 'hidden'
}
function closeModal(backdropId) {
  const el = document.getElementById(backdropId)
  el.setAttribute('aria-hidden', 'true')
  el.classList.remove('visible')
  document.body.style.overflow = ''
}

// ── TOAST ────────────────────────────────────────────────
function showToast(msg) {
  const toast = document.getElementById('toast')
  document.getElementById('toastMsg').textContent = msg
  toast.classList.add('show')
  setTimeout(() => toast.classList.remove('show'), 3000)
}

// ── LISTENERS ────────────────────────────────────────────
function initListeners() {
  document.getElementById('menuToggle').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('open')
    document.getElementById('sidebarOverlay').classList.toggle('visible')
  })
  document.getElementById('sidebarOverlay').addEventListener('click', () => {
    document.getElementById('sidebar').classList.remove('open')
    document.getElementById('sidebarOverlay').classList.remove('visible')
  })

  document.getElementById('bannerDrop').addEventListener('click', () => document.getElementById('bannerFile').click())
  document.getElementById('bannerFile').addEventListener('change', e => {
    const file = e.target.files[0]
    if (!file) return
    const allowed = ['image/jpeg', 'image/png', 'image/webp']
    if (!allowed.includes(file.type)) { showToast('Only JPG, PNG or WebP allowed.'); return }
    if (file.size > 3 * 1024 * 1024) { showToast('Image must be under 3 MB.'); return }
    bannerFile = file
    const reader = new FileReader()
    reader.onload = ev => renderBannerPreview(ev.target.result)
    reader.readAsDataURL(file)
  })

  let slugTouched = false
  document.getElementById('storeSlug').addEventListener('input', () => { slugTouched = true })
  document.getElementById('storeName').addEventListener('input', e => {
    if (!slugTouched) document.getElementById('storeSlug').value = slugify(e.target.value)
  })

  document.getElementById('saveStoreBtn').addEventListener('click', saveStore)

  document.getElementById('addCategoryBtn').addEventListener('click', addCategory)
  document.getElementById('categoryInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); addCategory() }
  })

  document.getElementById('addProductBtn').addEventListener('click', () => openProductModal(null))

  document.getElementById('productSearchInput').addEventListener('input', e => {
    productSearchQuery = e.target.value.trim()
    renderProducts()
  })
  document.getElementById('productSortInput').addEventListener('change', e => {
    productSortMode = e.target.value
    renderProducts()
  })
  document.getElementById('toggleSelectModeBtn').addEventListener('click', toggleSelectMode)
  document.getElementById('bulkActivateBtn').addEventListener('click', () => bulkSetActive(true))
  document.getElementById('bulkDeactivateBtn').addEventListener('click', () => bulkSetActive(false))
  document.getElementById('bulkDeleteBtn').addEventListener('click', bulkDelete)
  document.getElementById('closeProductModal').addEventListener('click', closeProductModalFn)
  document.getElementById('cancelProductBtn').addEventListener('click', closeProductModalFn)
  document.getElementById('saveProductBtn').addEventListener('click', saveProduct)
  document.getElementById('deleteProductBtn').addEventListener('click', deleteProduct)

  document.getElementById('productImageDrop').addEventListener('click', () => document.getElementById('productImageFile').click())
  document.getElementById('productImageFile').addEventListener('change', e => {
    handleProductImageFiles(e.target.files)
    e.target.value = ''
  })

  document.getElementById('productBackdrop').addEventListener('click', e => {
    if (e.target.id === 'productBackdrop') closeProductModalFn()
  })
}
