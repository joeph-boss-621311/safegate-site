/* ═══════════════════════════════════════════
   SAFEGATE — dashboard-seller.js
   Full Supabase integration — auth guard + real data
═══════════════════════════════════════════ */

// ── SUPABASE CLIENT ──────────────────────────────────────
// IMPORTANT: Use the SAME values you put in auth.js
const supabaseClient = window.supabase.createClient(
  'https://wrhwppgboydcsljnkwtm.supabase.co', 
  'sb_publishable_bskOb6jJOZqsFEmlXkhwiw_8QVyUmhb'
)

// ── STATE ────────────────────────────────────────────────
let currentUser     = null
let currentProfile  = null
let allTransactions = []
let filtered        = []
let currentPage     = 1
const PAGE_SIZE     = 10
let shipTargetId    = null

// Keep in sync with supabase/free_seller_transactions.sql (the DB trigger
// that actually decides the fee) and dashboard-seller-new.js.
const FREE_TRANSACTIONS_CAP = 10

// ── INIT ─────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  lucide.createIcons()
  initTheme()
  setCurrentDate()
  setGreeting()
  await checkAuth()
})

// ── THEME ────────────────────────────────────────────────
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

// ── DATE & GREETING ──────────────────────────────────────
function setCurrentDate() {
  const now = new Date()
  const opts = { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }
  document.getElementById('currentDate').textContent = now.toLocaleDateString('en-NG', opts)
}

const GREET_PHRASES = [
  ['👋', 'Hello'], ['✌️', 'Hey there'], ['☀️', 'Good day'],
  ['🎉', 'Welcome back'], ['😊', 'Hi there'], ['🚀', 'What\'s up']
]
function setGreeting() {
  const [emoji, text] = GREET_PHRASES[Math.floor(Math.random() * GREET_PHRASES.length)]
  document.getElementById('pageGreeting').textContent = text
  const icon = document.getElementById('greetIcon')
  if (icon) icon.textContent = emoji
}

// ── AUTH GUARD ───────────────────────────────────────────
async function checkAuth() {
  const { data: { session } } = await supabaseClient.auth.getSession()

  if (!session) {
    console.log('[SafeGate] No session, redirecting to auth')
    window.location.href = 'auth.html'
    return
  }

  // Get user profile
  const { data: profile, error } = await supabaseClient
    .from('users')
    .select('*')
    .eq('auth_id', session.user.id)
    .single()

  if (error || !profile) {
    console.error('[SafeGate] Profile fetch failed:', error)
    console.log('[SafeGate] Session user ID:', session.user.id)
    // Don't redirect immediately — show an error message instead
    alert('Could not load your profile. Check the console for details.')
    return
  }

  // Role check — only sellers allowed
  if (profile.role !== 'seller') {
    console.log('[SafeGate] User is not a seller, role:', profile.role)
    if (profile.role === 'buyer') window.location.href = 'dashboard-buyer.html'
    else if (profile.role === 'admin') window.location.href = 'admin.html'
    return
  }

  // Banned check
  if (profile.is_banned) {
    await supabaseClient.auth.signOut()
    window.location.href = 'auth.html?banned=1'
    return
  }

  currentUser    = session.user
  currentProfile = profile

  populateSidebarUser(profile)
  checkVerification(profile)
  loadVendorBadge(profile.id)
  loadRatingChip(profile.id)
  await loadDashboard()
  initEventListeners()
}

// ── AVATAR HELPERS ───────────────────────────────────────
function getInitials(name) {
  return name.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase()
}

function formatBytes(b) {
  return b < 1048576 ? Math.round(b / 1024) + ' KB' : (b / 1048576).toFixed(1) + ' MB'
}

function refreshAllAvatars(url) {
  const initials = getInitials(currentProfile.name)
  document.querySelectorAll('.sidebar-avatar, .topbar-avatar').forEach(el => {
    if (url) {
      el.innerHTML = `<img src="${url}" alt="avatar" class="avatar-img">`
      el.classList.add('has-photo')
    } else {
      el.textContent = initials
      el.classList.remove('has-photo')
    }
  })
}

// ── POPULATE SIDEBAR USER ────────────────────────────────
function populateSidebarUser(profile) {
  const initials = getInitials(profile.name)

  document.getElementById('sidebarUserName').textContent = profile.name.split(' ')[0]
  refreshAllAvatars(profile.avatar_url || null)

  // Update greeting with name
  const [emoji, text] = GREET_PHRASES[Math.floor(Math.random() * GREET_PHRASES.length)]
  document.getElementById('pageGreeting').textContent = `${text}, ${profile.name.split(' ')[0]}`
  const icon = document.getElementById('greetIcon')
  if (icon) icon.textContent = emoji
}

// ── VERIFICATION BANNER ──────────────────────────────────
function checkVerification(profile) {
  const banner = document.getElementById('verifyBanner')
  if (profile.nin_status !== 'verified') {
    banner.style.display = 'block'
    lucide.createIcons()
  }
}

// ── FREE-TRANSACTIONS PROMO BANNER ───────────────────────
// Display-only, mirrors the same completed-count check the DB trigger
// (apply_transaction_fee) makes authoritatively — reuses the transactions
// already fetched for the stats cards instead of a separate query.
function updatePromoBanner(completedCount) {
  const banner = document.getElementById('promoBanner')
  const remaining = FREE_TRANSACTIONS_CAP - completedCount
  if (remaining > 0) {
    document.getElementById('promoBannerText').textContent =
      `🎉 New seller promo: your next ${remaining} completed transaction${remaining === 1 ? '' : 's'} — no escrow fee.`
    banner.style.display = 'block'
    lucide.createIcons()
  } else {
    banner.style.display = 'none'
  }
}

// ── VERIFIED VENDOR BADGE (track record, not identity) ───
// Same RPC pay.js uses for buyers viewing this seller — one source of
// truth for the 5-completed-transactions threshold (see
// supabase/verified_vendor_badge.sql). Fire-and-toggle, non-blocking.
function loadVendorBadge(sellerId) {
  supabaseClient
    .rpc('get_seller_badge_info', { p_seller_id: sellerId })
    .then(({ data, error }) => {
      if (error) throw error
      const info = Array.isArray(data) ? data[0] : data
      if (!info) return
      if (info.is_verified) {
        document.getElementById('vendorBadgeChip').style.display = 'inline-flex'
        lucide.createIcons()
      } else {
        const remaining = 5 - info.completed_count
        document.getElementById('vendorProgressLine').textContent =
          `${remaining} more to Verified Vendor status`
      }
    })
    .catch(err => console.warn('[SafeGate] Vendor badge check failed (non-critical):', err))
}

// ── STAR RATING CHIP (average of ratings buyers left this seller) ──
// Hidden until there's at least one rating — "0 ratings" reads as a bad
// sign to a seller, not a neutral one, so we just don't show it yet.
function loadRatingChip(sellerId) {
  supabaseClient
    .rpc('get_seller_rating_info', { p_seller_id: sellerId })
    .then(({ data, error }) => {
      if (error) throw error
      const info = Array.isArray(data) ? data[0] : data
      if (info?.rating_count > 0) {
        document.getElementById('sellerRatingChipValue').textContent =
          `${info.avg_rating} (${info.rating_count})`
        document.getElementById('sellerRatingChip').style.display = 'inline-flex'
        lucide.createIcons()
      }
    })
    .catch(err => console.warn('[SafeGate] Rating fetch failed (non-critical):', err))
}

// ── LOAD DASHBOARD DATA ──────────────────────────────────
async function loadDashboard() {
  showLoading(true)

  const { data: txns, error } = await supabaseClient
    .from('transactions')
    .select('*')
    .eq('seller_id', currentProfile.id)
    .order('created_at', { ascending: false })

  showLoading(false)

  if (error) {
    console.error('Error loading transactions:', error)
    showEmpty(true)
    return
  }

  allTransactions = txns || []
  filtered        = [...allTransactions]

  updateStats(allTransactions)
  renderTable()
}

// ── UPDATE STATS ─────────────────────────────────────────
function updateStats(txns) {
  const total     = txns.length
  const pending   = txns.filter(t => t.status === 'pending' || t.status === 'paid').length
  const completed = txns.filter(t => t.status === 'completed').length
  const earned    = txns
    .filter(t => t.status === 'completed')
    .reduce((sum, t) => sum + parseFloat(t.amount || 0), 0)

  animateCount('statTotal',     total)
  animateCount('statPending',   pending)
  animateCount('statCompleted', completed)

  updatePromoBanner(completed)

  // Animate earnings
  const earnEl = document.getElementById('statEarned')
  if (earned === 0) {
    earnEl.textContent = '₦0'
  } else {
    animateCountCurrency('statEarned', earned)
  }

  // Trend labels
  document.getElementById('statTotalTrend').textContent     = total     > 0 ? `${total} total`     : 'No transactions yet'
  document.getElementById('statPendingTrend').textContent   = pending   > 0 ? `${pending} active`  : 'All clear'
  document.getElementById('statCompletedTrend').textContent = completed > 0 ? `${completed} done`  : 'None yet'

  document.getElementById('tableCount').textContent = total

  // Make stat cards clickable
  wireStatCards()
}

// ── STAT CARD CLICKS ─────────────────────────────────────
function wireStatCards() {
  const cards = [
    { el: document.querySelector('.stat-card-1'), filter: null,        label: 'All Transactions' },
    { el: document.querySelector('.stat-card-2'), filter: ['pending','paid'], label: 'Active Transactions' },
    { el: document.querySelector('.stat-card-3'), filter: ['completed'],      label: 'Completed Transactions' },
    { el: document.querySelector('.stat-card-4'), filter: ['completed'],      label: 'Earnings Breakdown' },
  ]

  cards.forEach(({ el, filter, label }) => {
    if (!el) return
    el.style.cursor = 'pointer'
    el.onclick = () => openStatModal(filter, label)
  })
}

function openStatModal(filter, label) {
  const txns = filter
    ? allTransactions.filter(t => filter.includes(t.status))
    : allTransactions

  const modal  = document.getElementById('statModalBackdrop')
  const title  = document.getElementById('statModalTitle')
  const count  = document.getElementById('statModalCount')
  const body   = document.getElementById('statModalBody')

  title.textContent = label
  count.textContent = txns.length

  if (txns.length === 0) {
    body.innerHTML = `
      <div style="text-align:center;padding:40px 20px;color:var(--text-muted)">
        <i data-lucide="inbox" width="36" height="36" style="opacity:0.4;margin-bottom:12px;display:block"></i>
        No transactions here yet
      </div>`
  } else {
    body.innerHTML = txns.map(t => `
      <div class="stat-modal-row" onclick="closeStatModal();openTxnModal('${t.id}')">
        <div class="stat-modal-row-left">
          <div class="stat-modal-product">${escHtml(t.product_name)}</div>
          <div class="stat-modal-meta">${shortId(t.id)} · ${formatDate(t.created_at)}</div>
        </div>
        <div class="stat-modal-row-right">
          <span class="stat-modal-amount">${formatCurrency(t.amount)}</span>
          ${statusBadge(t.status)}
        </div>
      </div>
    `).join('')
  }

  modal.setAttribute('aria-hidden', 'false')
  modal.classList.add('visible')
  document.body.style.overflow = 'hidden'
  lucide.createIcons()
}

function closeStatModal() {
  const modal = document.getElementById('statModalBackdrop')
  modal.setAttribute('aria-hidden', 'true')
  modal.classList.remove('visible')
  document.body.style.overflow = ''
}

window.closeStatModal = closeStatModal

// ── COUNT ANIMATIONS ─────────────────────────────────────
function animateCount(elId, target) {
  const el  = document.getElementById(elId)
  if (!el) return
  const dur = 900
  const start = performance.now()

  function step(now) {
    const p = Math.min((now - start) / dur, 1)
    const e = 1 - Math.pow(1 - p, 3)
    el.textContent = Math.round(e * target)
    if (p < 1) requestAnimationFrame(step)
    else el.textContent = target
  }
  requestAnimationFrame(step)
}

function animateCountCurrency(elId, target) {
  const el  = document.getElementById(elId)
  if (!el) return
  const dur = 900
  const start = performance.now()

  function step(now) {
    const p = Math.min((now - start) / dur, 1)
    const e = 1 - Math.pow(1 - p, 3)
    el.textContent = '₦' + formatNumber(Math.round(e * target))
    if (p < 1) requestAnimationFrame(step)
    else el.textContent = '₦' + formatNumber(target)
  }
  requestAnimationFrame(step)
}

function formatNumber(n) {
  return n.toLocaleString('en-NG')
}

function formatCurrency(n) {
  return '₦' + parseFloat(n).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function formatDate(str) {
  if (!str) return '—'
  return new Date(str).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })
}

function shortId(id) {
  return 'TXN-' + id.slice(0, 8).toUpperCase()
}

// ── INSPECTION WINDOW / AUTO-COMPLETE ────────────────────
// The buyer has a fixed window after dispatch to confirm delivery or report an
// issue. If they go silent, a scheduled job completes the transaction so the
// seller isn't blocked forever. Keep this in sync with
// supabase/auto_complete_shipped.sql and dashboard-buyer.js.
const AUTO_COMPLETE_DAYS = 7

function autoCompleteAt(t) {
  if (!t.shipped_at) return null
  return new Date(new Date(t.shipped_at).getTime() + AUTO_COMPLETE_DAYS * 86400000)
}

function autoCompleteNote(t) {
  const due = autoCompleteAt(t)
  if (!due) return ''
  const left = Math.ceil((due.getTime() - Date.now()) / 86400000)
  if (left <= 0) return 'Buyer window closed — completing automatically.'
  return `${formatDate(due)} (${left} day${left === 1 ? '' : 's'}) if the buyer doesn't respond`
}

function formatDateTime(str) {
  if (!str) return '—'
  return new Date(str).toLocaleDateString('en-NG', {
    day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: 'numeric',
  })
}

// ── DISPUTE SLA ───────────────────────────────────────────
// Mirrors supabase/dispute_sla.sql — keep in sync with dashboard-buyer.js
// and admin-disputes.js if this interval ever changes.
const SELLER_RESPONSE_SLA_HOURS = 24
const AUTO_RESOLVE_HOURS        = 48

// The one case SafeGate will close without a human: this seller never
// shipped, never responded, and 48 hours passed. Everything else — an item
// that did ship, or any response already on record — stays with admin.
function disputeSlaNote(dispute, t) {
  const filed = new Date(dispute.created_at)
  const eligible = !t.shipped_at && !t.tracking_info
  const respondDeadline = new Date(filed.getTime() + SELLER_RESPONSE_SLA_HOURS * 3600000)

  if (Date.now() < respondDeadline.getTime()) {
    const hrs = Math.max(1, Math.ceil((respondDeadline.getTime() - Date.now()) / 3600000))
    return { level: 'amber', text: `Respond within ${hrs} hour${hrs === 1 ? '' : 's'} (by ${formatDateTime(respondDeadline)}) — after that, admin decides without your input.` }
  }

  if (eligible) {
    const autoAt = new Date(filed.getTime() + AUTO_RESOLVE_HOURS * 3600000)
    if (Date.now() < autoAt.getTime()) {
      return { level: 'red', text: `You missed the response window. If you don't ship or respond by ${formatDateTime(autoAt)}, this refunds the buyer automatically.` }
    }
    return { level: 'red', text: 'The response window closed and no shipment was on record — this is being refunded to the buyer automatically.' }
  }

  return { level: 'amber', text: 'The response window has closed. An admin will review and decide shortly.' }
}

// ── RENDER TABLE ─────────────────────────────────────────
function renderTable() {
  const start = (currentPage - 1) * PAGE_SIZE
  const page  = filtered.slice(start, start + PAGE_SIZE)

  if (filtered.length === 0) {
    showEmpty(true)
    document.getElementById('pagination').style.display = 'none'
    return
  }

  showEmpty(false)
  renderDesktopTable(page)
  renderMobileCards(page)
  renderPagination()
  lucide.createIcons()
}

function renderDesktopTable(txns) {
  const tbody = document.getElementById('txnTableBody')
  tbody.innerHTML = txns.map(t => `
    <tr class="txn-row-clickable" onclick="openTxnModal('${t.id}')" title="Click to view details">
      <td><span class="txn-id">${shortId(t.id)}</span></td>
      <td><span class="txn-product" title="${escHtml(t.product_name)}">${escHtml(t.product_name)}</span></td>
      <td>${escHtml(t.buyer_email)}</td>
      <td><span class="txn-amount">${formatCurrency(t.amount)}</span></td>
      <td>${statusBadge(t.status)}</td>
      <td>${formatDate(t.created_at)}</td>
      <td>
        <div class="action-btns" onclick="event.stopPropagation()">
          <button class="action-btn" title="View details" onclick="openTxnModal('${t.id}')">
            <i data-lucide="eye" width="14" height="14"></i>
          </button>
          <button class="action-btn" title="Copy payment link" onclick="copyLink('${t.unique_link}')">
            <i data-lucide="link" width="14" height="14"></i>
          </button>
          ${t.status === 'paid' ? `
          <button class="action-btn" title="Mark as shipped" onclick="openShipModal('${t.id}')">
            <i data-lucide="truck" width="14" height="14"></i>
          </button>` : ''}
        </div>
      </td>
    </tr>
  `).join('')
}

function renderMobileCards(txns) {
  const container = document.getElementById('txnCards')
  container.innerHTML = txns.map(t => `
    <div class="txn-card-item" data-txn-id="${t.id}">
      <div class="txn-card-header" onclick="toggleCard('${t.id}')">
        <div class="txn-card-icon-wrap">
          <i data-lucide="shopping-bag" width="18" height="18"></i>
        </div>
        <div class="txn-card-content">
          <div class="txn-card-row1">
            <span class="txn-card-product">${escHtml(t.product_name)}</span>
            <span class="txn-card-price">${formatCurrency(t.amount)}</span>
          </div>
          <div class="txn-card-row2">
            <span class="txn-card-buyer-email">${escHtml(t.buyer_email)}</span>
            <div class="txn-card-row2-right">
              ${statusBadge(t.status)}
              <i data-lucide="chevron-down" width="16" height="16" class="txn-card-chevron"></i>
            </div>
          </div>
        </div>
      </div>
      <div class="txn-card-body">
        ${renderProgressBar(t.status)}
        <div class="txn-detail-grid">
          <div class="txn-detail-item">
            <span class="txn-detail-label">Transaction ID</span>
            <span class="txn-detail-value mono">${shortId(t.id)}</span>
          </div>
          <div class="txn-detail-item">
            <span class="txn-detail-label">Product Price</span>
            <span class="txn-detail-value">${formatCurrency(t.amount)}</span>
          </div>
          <div class="txn-detail-item">
            <span class="txn-detail-label">SafeGate Fee</span>
            <span class="txn-detail-value">${formatCurrency(t.fee)}</span>
          </div>
          <div class="txn-detail-item">
            <span class="txn-detail-label">Buyer Pays</span>
            <span class="txn-detail-value">${formatCurrency(t.total)}</span>
          </div>
          <div class="txn-detail-item">
            <span class="txn-detail-label">Created</span>
            <span class="txn-detail-value">${formatDate(t.created_at)}</span>
          </div>
          <div class="txn-detail-item">
            <span class="txn-detail-label">Tracking</span>
            <span class="txn-detail-value">${escHtml(t.tracking_info || '—')}</span>
          </div>
          ${t.status === 'shipped' ? `
          <div class="txn-detail-item" style="grid-column: 1 / -1;">
            <span class="txn-detail-label">Auto-Completes</span>
            <span class="txn-detail-value">${autoCompleteNote(t)}</span>
          </div>` : ''}
        </div>
        <div class="txn-card-actions" onclick="event.stopPropagation()">
          ${t.status === 'paid' ? `
          <button class="txn-action-btn ship" onclick="openShipModal('${t.id}')">
            <i data-lucide="truck" width="13" height="13"></i> Ship Now
          </button>` : ''}
          <button class="txn-action-btn copy" onclick="copyLink('${t.unique_link}')">
            <i data-lucide="link" width="13" height="13"></i> Copy Link
          </button>
        </div>
      </div>
    </div>
  `).join('')
}

function renderProgressBar(status) {
  const steps  = ['pending', 'paid', 'shipped', 'completed']
  const labels = ['CREATED', 'PAID', 'SHIPPED', 'DELIVERED']
  const activeIdx = Math.max(0, steps.indexOf(status))

  let html = '<div class="progress-steps">'
  steps.forEach((s, i) => {
    const done   = i <= activeIdx
    const active = i === activeIdx
    html += `<div class="progress-step${done ? ' done' : ''}${active ? ' active' : ''}">
      <div class="progress-dot"></div>
      <span class="progress-label">${labels[i]}</span>
    </div>`
    if (i < steps.length - 1) {
      html += `<div class="progress-connector${i < activeIdx ? ' done' : ''}"></div>`
    }
  })
  html += '</div>'
  return html
}

function toggleCard(txnId) {
  document.querySelectorAll('.txn-card-item').forEach(c => {
    if (c.dataset.txnId === txnId) {
      c.classList.toggle('expanded')
    } else {
      c.classList.remove('expanded')
    }
  })
  lucide.createIcons()
}
window.toggleCard = toggleCard

function renderPagination() {
  const totalPages = Math.ceil(filtered.length / PAGE_SIZE)
  const pag = document.getElementById('pagination')

  if (totalPages <= 1) {
    pag.style.display = 'none'
    return
  }

  pag.style.display = 'flex'
  document.getElementById('pageInfo').textContent = `Page ${currentPage} of ${totalPages}`
  document.getElementById('prevPage').disabled = currentPage === 1
  document.getElementById('nextPage').disabled = currentPage === totalPages
}

// ── STATUS BADGE ─────────────────────────────────────────
function statusBadge(status) {
  const map = {
    pending:   'Pending',
    paid:      'Paid',
    shipped:   'Shipped',
    completed: 'Completed',
    dispute:   'Dispute',
    frozen:    'Frozen',
    expired:   'Expired',
  }
  const label = map[status] || status
  return `<span class="badge badge-${status}"><span class="badge-dot-sm"></span>${label}</span>`
}

// ── SHOW/HIDE STATES ─────────────────────────────────────
function showLoading(show) {
  const mobile = window.innerWidth <= 768
  document.getElementById('loadingState').style.display = show ? 'flex' : 'none'
  document.getElementById('tableWrap').style.display    = (show || mobile) ? 'none' : 'block'
  document.getElementById('txnCards').style.display     = show ? 'none' : 'block'
}

function showEmpty(show) {
  const mobile = window.innerWidth <= 768
  document.getElementById('emptyState').style.display   = show ? 'flex' : 'none'
  document.getElementById('tableWrap').style.display    = (show || mobile) ? 'none' : 'block'
  document.getElementById('txnCards').style.display     = show ? 'none' : 'block'
}

// ── TRANSACTION DETAIL MODAL ─────────────────────────────
function openTxnModal(txnId) {
  const t = allTransactions.find(x => x.id === txnId)
  if (!t) return

  document.getElementById('modalTxnId').textContent = shortId(t.id)

  const payLink = `${window.location.origin}${window.location.pathname.replace(/[^/]*$/, '')}pay.html?id=${t.unique_link}`

  document.getElementById('modalBody').innerHTML = `
    <div class="modal-detail-grid">
      <div class="modal-detail-item">
        <span class="modal-detail-label">Product</span>
        <span class="modal-detail-value">${escHtml(t.product_name)}</span>
      </div>
      <div class="modal-detail-item">
        <span class="modal-detail-label">Status</span>
        <span class="modal-detail-value">${statusBadge(t.status)}</span>
      </div>
      <div class="modal-detail-item">
        <span class="modal-detail-label">Buyer Email</span>
        <span class="modal-detail-value">${escHtml(t.buyer_email)}</span>
      </div>
      <div class="modal-detail-item">
        <span class="modal-detail-label">Buyer Phone</span>
        <span class="modal-detail-value">${escHtml(t.buyer_phone || '—')}</span>
      </div>
      <div class="modal-detail-item">
        <span class="modal-detail-label">Product Amount</span>
        <span class="modal-detail-value large">${formatCurrency(t.amount)}</span>
      </div>
      <div class="modal-detail-item">
        <span class="modal-detail-label">Buyer Pays Total</span>
        <span class="modal-detail-value large">${formatCurrency(t.total)}</span>
      </div>
      <div class="modal-detail-item">
        <span class="modal-detail-label">Escrow Fee</span>
        <span class="modal-detail-value">${formatCurrency(t.fee)}</span>
      </div>
      <div class="modal-detail-item">
        <span class="modal-detail-label">Date Created</span>
        <span class="modal-detail-value">${formatDate(t.created_at)}</span>
      </div>
      ${t.paid_at ? `
      <div class="modal-detail-item">
        <span class="modal-detail-label">Paid At</span>
        <span class="modal-detail-value">${formatDate(t.paid_at)}</span>
      </div>` : ''}
      ${t.shipped_at ? `
      <div class="modal-detail-item">
        <span class="modal-detail-label">Shipped At</span>
        <span class="modal-detail-value">${formatDate(t.shipped_at)}</span>
      </div>` : ''}
      ${t.status === 'shipped' ? `
      <div class="modal-detail-item" style="grid-column: 1 / -1;">
        <span class="modal-detail-label">Auto-Completes</span>
        <span class="modal-detail-value" style="font-size:0.85rem">${autoCompleteNote(t)}</span>
      </div>` : ''}
    </div>
    ${t.line_items && t.line_items.length > 0 ? `
    <div class="modal-divider"></div>
    <div class="modal-detail-item" style="margin-bottom:16px">
      <span class="modal-detail-label">Items (${t.line_items.length})</span>
      <div style="display:flex;flex-direction:column;gap:6px;margin-top:6px">
        ${t.line_items.map(i => `
          <div style="display:flex;justify-content:space-between;font-size:0.85rem">
            <span class="modal-detail-value">${escHtml(i.name)} <span style="color:var(--text-muted)">× ${i.qty}</span></span>
            <span class="modal-detail-value">${formatCurrency(i.price * i.qty)}</span>
          </div>
        `).join('')}
      </div>
    </div>` : ''}
    ${t.product_description ? `
    <div class="modal-divider"></div>
    <div class="modal-detail-item" style="margin-bottom:16px">
      <span class="modal-detail-label">Description</span>
      <span class="modal-detail-value" style="white-space:pre-wrap;font-size:0.85rem">${escHtml(t.product_description)}</span>
    </div>` : ''}
    ${t.shipping_details ? ShipForm.detailBlock(t) : (t.tracking_info ? `
    <div class="modal-detail-item" style="margin-bottom:16px">
      <span class="modal-detail-label">Tracking / Shipping Info</span>
      <span class="modal-detail-value">${escHtml(t.tracking_info)}</span>
    </div>` : '')}
    ${ShipForm.addrBox(t.id, t.status)}
    ${t.status === 'dispute' ? `
    <div class="modal-divider"></div>
    <div id="disputeSection">
      <p class="field-hint">Loading dispute details…</p>
    </div>` : ''}
    <div class="modal-divider"></div>
    <div class="modal-detail-item">
      <span class="modal-detail-label" style="margin-bottom:8px">Payment Link</span>
      <div class="modal-link-box">
        <span class="modal-link-text">${payLink}</span>
        <button class="modal-copy-btn" onclick="copyLink('${t.unique_link}')">
          <i data-lucide="copy" width="13" height="13"></i> Copy
        </button>
      </div>
    </div>
  `

  // Footer actions
  const footer = document.getElementById('modalFooter')
  footer.innerHTML = ''

  if (t.status === 'paid') {
    const shipBtn = document.createElement('button')
    shipBtn.className = 'btn-primary'
    shipBtn.innerHTML = '<i data-lucide="truck" width="15" height="15"></i><span class="btn-text">Mark as Shipped</span><div class="btn-spinner"></div>'
    shipBtn.onclick = () => { closeModal('modalBackdrop'); openShipModal(t.id) }
    footer.appendChild(shipBtn)
  }

  const closeBtn = document.createElement('button')
  closeBtn.className = 'btn-secondary'
  closeBtn.textContent = 'Close'
  closeBtn.onclick = () => closeModal('modalBackdrop')
  footer.appendChild(closeBtn)

  openModal('modalBackdrop')
  lucide.createIcons()

  if (t.status === 'dispute') loadDisputeSection(t.id)
}

// ── DISPUTE RESPONSE (inside txn modal) ──────────────────
function renderDisputeEvidence(url) {
  return window.SGEvidence ? SGEvidence.html(url, 220) : ''
}

async function loadDisputeSection(txnId) {
  const { data: dispute, error } = await supabaseClient
    .from('disputes')
    .select('*')
    .eq('transaction_id', txnId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  const section = document.getElementById('disputeSection')
  if (!section) return

  if (error || !dispute) {
    section.innerHTML = `<p class="field-hint">Could not load dispute details. Try reopening this transaction.</p>`
    return
  }

  const t = allTransactions.find(x => x.id === txnId)
  const sla = !dispute.seller_response && t ? disputeSlaNote(dispute, t) : null
  const slaColor = sla?.level === 'red' ? 'var(--danger-red)' : 'var(--amber)'
  const slaBg     = sla?.level === 'red' ? 'rgba(229,83,75,0.08)' : 'rgba(205,135,60,0.08)'
  const slaBorder = sla?.level === 'red' ? 'rgba(229,83,75,0.25)' : 'rgba(205,135,60,0.25)'

  section.innerHTML = `
    ${sla ? `
    <div class="modal-detail-item" style="grid-column:1/-1;margin-bottom:16px;background:${slaBg};border:1px solid ${slaBorder};border-radius:var(--radius-md);padding:12px">
      <strong style="font-size:0.82rem;color:${slaColor}">${sla.level === 'red' ? 'Response window closed' : 'Response needed'}</strong>
      <p style="font-size:0.8rem;color:var(--text-muted);margin:4px 0 0">${sla.text}</p>
    </div>` : ''}
    <div class="modal-detail-item" style="margin-bottom:16px">
      <span class="modal-detail-label">Buyer's Reported Issue</span>
      <span class="modal-detail-value" style="white-space:pre-wrap;font-size:0.85rem">${escHtml(dispute.issue || '—')}</span>
      ${renderDisputeEvidence(dispute.evidence_url)}
    </div>
    ${dispute.seller_response ? `
    <div class="modal-detail-item">
      <span class="modal-detail-label">Your Response</span>
      <span class="modal-detail-value" style="white-space:pre-wrap;font-size:0.85rem">${escHtml(dispute.seller_response)}</span>
    </div>
    ` : `
    <div class="field">
      <label for="sellerResponseInput">Your response</label>
      <textarea id="sellerResponseInput" rows="4" maxlength="1000" placeholder="Explain your side — what happened, tracking info, anything the buyer might be missing."></textarea>
    </div>
    <p class="field-hint">SafeGate will review both sides before making a decision. Be specific and factual — this is your one chance to respond before admin reviews the case.</p>
    `}
  `

  if (!dispute.seller_response) {
    const footer = document.getElementById('modalFooter')
    const respondBtn = document.createElement('button')
    respondBtn.className = 'btn-primary'
    respondBtn.innerHTML = '<span class="btn-text">Submit Response</span><div class="btn-spinner"></div>'
    respondBtn.onclick = () => submitDisputeResponse(dispute.id, txnId, respondBtn)
    footer.insertBefore(respondBtn, footer.firstChild)
  }
}

async function submitDisputeResponse(disputeId, txnId, btn) {
  const input = document.getElementById('sellerResponseInput')
  const text = input?.value.trim()
  if (!text || text.length < 5) {
    showToast('Please describe your side first.')
    input?.focus()
    return
  }

  btn.classList.add('loading')
  btn.disabled = true

  const { error } = await supabaseClient
    .from('disputes')
    .update({ seller_response: text })
    .eq('id', disputeId)

  btn.classList.remove('loading')
  btn.disabled = false

  if (error) {
    console.error('Seller response error:', error)
    showToast('Failed to submit response. Try again.')
    return
  }

  showToast('Response submitted. SafeGate will review it.')
  closeModal('modalBackdrop')

  // Notify admin (non-blocking)
  try {
    const sess = await supabaseClient.auth.getSession()
    const t = allTransactions.find(x => x.id === txnId)
    const { data: adm } = await supabaseClient.from('users').select('email').eq('role', 'admin').single()
    if (t) {
      await sendEmailNotification('dispute_seller_response', {
        admin_email:     adm?.email || '',
        seller_name:     currentProfile.name,
        product_name:    t.product_name,
        seller_response: text,
        txn_id:          'TXN-' + t.id.slice(0, 8).toUpperCase(),
      }, sess.data.session.access_token)
    }
  } catch (e) { console.warn('Email failed:', e) }
}

// ── SHIP MODAL ───────────────────────────────────────────
let dispatchProofFile = null

// Shrink big phone photos before upload (max 1600px, JPEG 0.82). Falls back to the original file if anything goes wrong.
async function compressProof(file) {
  try {
    if (file.size < 700 * 1024) return file
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale)
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height)
    const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.82))
    if (!blob || blob.size >= file.size) return file
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch (e) { return file }
}

function openShipModal(txnId) {
  shipTargetId = txnId
  const t = allTransactions.find(x => x.id === txnId)
  document.getElementById('shipModalTxnId').textContent = t ? shortId(t.id) : '--'
  ShipForm.mount(document.getElementById('shipFormMount')); ShipForm.reset()
  dispatchProofFile = null
  document.getElementById('dispatchProofInput').value = ''
  const zone = document.getElementById('dispatchProofDropzone')
  zone.classList.remove('has-file')
  zone.innerHTML = '<i data-lucide="camera" width="18" height="18"></i><span id="dispatchProofLabel">Upload a photo of the packaged item or courier receipt</span>'
  lucide.createIcons()
  openModal('shipModalBackdrop')
}

document.getElementById('dispatchProofInput').addEventListener('change', (e) => {
  const file = e.target.files[0]
  const zone = document.getElementById('dispatchProofDropzone')
  if (!file) {
    dispatchProofFile = null
    zone.classList.remove('has-file')
    zone.innerHTML = '<i data-lucide="camera" width="18" height="18"></i><span id="dispatchProofLabel">Upload a photo of the packaged item or courier receipt</span>'
    lucide.createIcons()
    return
  }
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
    showToast('Use a JPG, PNG or WebP photo.')
    e.target.value = ''
    return
  }
  if (file.size > 5 * 1024 * 1024) {
    showToast('Image must be under 5MB.')
    e.target.value = ''
    return
  }
  dispatchProofFile = file
  zone.classList.add('has-file')
  const previewUrl = URL.createObjectURL(file)
  zone.innerHTML = `<img class="dispatch-proof-thumb" src="${previewUrl}" alt=""/><span>${escHtml(file.name)}</span>`
})

document.getElementById('shipConfirmBtn').addEventListener('click', async () => {
  const sf = ShipForm.collect()
  if (!sf.ok) return
  const tracking = sf.summary
  if (!dispatchProofFile) {
    showToast('Please upload a photo of the packaged item or courier receipt.')
    return
  }

  const btn = document.getElementById('shipConfirmBtn')
  btn.classList.add('loading')
  btn.disabled = true

  const proofToUpload = await compressProof(dispatchProofFile)
  const ext = proofToUpload.name.split('.').pop().toLowerCase()
  const path = `${shipTargetId}/${Date.now()}.${ext}`
  const { error: uploadErr } = await supabaseClient
    .storage
    .from('dispatch-proof')
    .upload(path, proofToUpload, { contentType: proofToUpload.type })

  if (uploadErr) {
    btn.classList.remove('loading')
    btn.disabled = false
    showToast('Failed to upload proof photo. Please try again.')
    return
  }

  const { data: urlData } = supabaseClient.storage.from('dispatch-proof').getPublicUrl(path)
  const proofUrl = urlData.publicUrl

  const { error } = await supabaseClient
    .from('transactions')
    .update({
      status:             'shipped',
      tracking_info:      tracking,
      shipping_details:   sf.details,
      shipping_method:    sf.method,
      waybill_number:     sf.waybill,
      dispatch_proof_url: proofUrl,
      shipped_at:         new Date().toISOString(),
    })
    .eq('id', shipTargetId)
    .eq('seller_id', currentProfile.id)

  btn.classList.remove('loading')
  btn.disabled = false

  if (error) {
    showToast('Failed to update. Please try again.')
    return
  }

  // Update local state
  const idx = allTransactions.findIndex(t => t.id === shipTargetId)
  if (idx !== -1) {
    allTransactions[idx].status             = 'shipped'
    allTransactions[idx].tracking_info      = tracking
    allTransactions[idx].shipping_details   = sf.details
    allTransactions[idx].shipping_method    = sf.method
    allTransactions[idx].waybill_number     = sf.waybill
    allTransactions[idx].dispatch_proof_url = proofUrl
    allTransactions[idx].shipped_at         = new Date().toISOString()
  }

  closeModal('shipModalBackdrop')
  showToast('Shipment confirmed! Buyer has been notified.')
  // Send seller_shipped email to buyer
  try {
    const sess = await supabaseClient.auth.getSession()
    const shippedTxn = allTransactions.find(t => t.id === shipTargetId)
    if (shippedTxn) {
      await sendEmailNotification('seller_shipped', {
        buyer_email:   shippedTxn.buyer_email,
        buyer_name:    '',
        seller_name:   currentProfile.name,
        product_name:  shippedTxn.product_name,
        tracking_info: tracking,
        shipping_method: sf.method,
        waybill_number:  sf.waybill,
        txn_id:        'TXN-' + shippedTxn.id.slice(0,8).toUpperCase(),
      }, sess.data.session.access_token)
    }
  } catch(e) { console.warn('Email failed:', e) }

  filtered = [...allTransactions]
  applyFilters()
  updateStats(allTransactions)
  lucide.createIcons()
  renderSellerNotifications()
})

// ── COPY LINK ────────────────────────────────────────────
function copyLink(uniqueLink) {
  const url = `${window.location.origin}${window.location.pathname.replace(/[^/]*$/, '')}pay.html?id=${uniqueLink}`
  navigator.clipboard.writeText(url)
    .then(() => showToast('Payment link copied to clipboard!'))
    .catch(() => {
      // Fallback for browsers without clipboard API
      const el = document.createElement('textarea')
      el.value = url
      document.body.appendChild(el)
      el.select()
      document.execCommand('copy')
      document.body.removeChild(el)
      showToast('Payment link copied!')
    })
}

// ── AVATAR UPLOAD MODAL ─────────────────────────────────
let avFile = null

function initAvatarUpload() {
  document.querySelectorAll('.sidebar-avatar, .topbar-avatar').forEach(el => {
    el.addEventListener('click', openAvModal)
  })
  document.getElementById('avBackdrop').addEventListener('click', e => {
    if (e.target.id === 'avBackdrop') closeAvModal()
  })
  document.getElementById('avClose').addEventListener('click', closeAvModal)

  const drop = document.getElementById('avDrop')
  const fileIn = document.getElementById('avFile')

  fileIn.addEventListener('change', e => handleAvFile(e.target.files[0]))
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('drag-over') })
  drop.addEventListener('dragleave', () => drop.classList.remove('drag-over'))
  drop.addEventListener('drop', e => {
    e.preventDefault()
    drop.classList.remove('drag-over')
    handleAvFile(e.dataTransfer.files[0])
  })

  document.getElementById('avSave').addEventListener('click', uploadAvatar)
  document.getElementById('avRemove').addEventListener('click', removeAvatar)
}

function openAvModal() {
  const circle = document.getElementById('avCircle')
  if (currentProfile.avatar_url) {
    circle.innerHTML = `<img src="${currentProfile.avatar_url}" alt="avatar" class="avatar-img">`
    circle.classList.add('has-photo')
  } else {
    circle.textContent = getInitials(currentProfile.name)
    circle.classList.remove('has-photo')
  }
  avFile = null
  document.getElementById('avSave').disabled = true
  document.getElementById('avDropInner').innerHTML = `
    <span class="av-drop-emoji">📸</span>
    <span class="av-drop-text">Drop a photo here</span>
    <span class="av-drop-sub">or click to browse</span>
  `
  document.getElementById('avFile').value = ''
  document.getElementById('avBackdrop').classList.add('open')
  lucide.createIcons()
}

function closeAvModal() {
  document.getElementById('avBackdrop').classList.remove('open')
  avFile = null
}

function handleAvFile(file) {
  if (!file) return
  const allowed = ['image/jpeg', 'image/png', 'image/webp']
  if (!allowed.includes(file.type)) { showToast('Only JPG, PNG or WebP allowed.'); return }
  if (file.size > 2 * 1024 * 1024) { showToast('Image must be under 2 MB.'); return }
  avFile = file
  const reader = new FileReader()
  reader.onload = e => {
    const circle = document.getElementById('avCircle')
    circle.innerHTML = `<img src="${e.target.result}" alt="preview" class="avatar-img">`
    circle.classList.add('has-photo')
    document.getElementById('avDropInner').innerHTML = `
      <span class="av-drop-emoji">✅</span>
      <span class="av-drop-text" style="color:var(--success)">${file.name}</span>
      <span class="av-drop-sub">${formatBytes(file.size)} · click to change</span>
    `
    document.getElementById('avSave').disabled = false
  }
  reader.readAsDataURL(file)
}

async function uploadAvatar() {
  if (!avFile) return
  const btn = document.getElementById('avSave')
  btn.disabled = true
  btn.innerHTML = '<i data-lucide="loader-circle" width="14" height="14" class="spin"></i> Uploading…'
  lucide.createIcons()
  try {
    const ext  = avFile.name.split('.').pop().toLowerCase()
    const path = `${currentUser.id}/avatar.${ext}`
    const { error: upErr } = await supabaseClient.storage
      .from('avatars').upload(path, avFile, { upsert: true, cacheControl: '3600' })
    if (upErr) throw upErr
    const { data: { publicUrl } } = supabaseClient.storage.from('avatars').getPublicUrl(path)
    const { error: dbErr } = await supabaseClient
      .from('users').update({ avatar_url: publicUrl }).eq('id', currentProfile.id)
    if (dbErr) throw dbErr
    currentProfile.avatar_url = publicUrl
    refreshAllAvatars(publicUrl)
    closeAvModal()
    showToast('Profile photo updated!')
  } catch (err) {
    console.error('Avatar upload:', err)
    showToast('Upload failed — ' + (err.message || 'try again'))
    btn.disabled = false
    btn.innerHTML = '<i data-lucide="upload-cloud" width="14" height="14"></i> Save Photo'
    lucide.createIcons()
  }
}

async function removeAvatar() {
  try {
    await supabaseClient.from('users').update({ avatar_url: null }).eq('id', currentProfile.id)
    currentProfile.avatar_url = null
    refreshAllAvatars(null)
    closeAvModal()
    showToast('Profile photo removed.')
  } catch (err) {
    showToast('Could not remove photo.')
  }
}

// ── TOAST ────────────────────────────────────────────────
function showToast(msg) {
  const toast = document.getElementById('toast')
  document.getElementById('toastMsg').textContent = msg
  toast.classList.add('show')
  setTimeout(() => toast.classList.remove('show'), 3000)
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

// ── FILTERS & SEARCH ─────────────────────────────────────
function applyFilters() {
  const search = document.getElementById('searchInput').value.toLowerCase()
  const status = document.getElementById('statusFilter').value

  filtered = allTransactions.filter(t => {
    const matchStatus = status === 'all' || t.status === status
    const matchSearch = !search ||
      t.product_name.toLowerCase().includes(search) ||
      t.buyer_email.toLowerCase().includes(search) ||
      shortId(t.id).toLowerCase().includes(search)
    return matchStatus && matchSearch
  })

  currentPage = 1
  document.getElementById('tableCount').textContent = filtered.length
  renderTable()
  lucide.createIcons()
}

// ── EVENT LISTENERS ──────────────────────────────────────

// ── NOTIFICATION BELL ────────────────────────────────────
function initNotifications() {
  const btn = document.getElementById('notifBtn')
  const dropdown = document.getElementById('notifDropdown')
  if (!btn || !dropdown) return

  btn.addEventListener('click', (e) => {
    e.stopPropagation()
    const isOpen = dropdown.style.display === 'flex'
    dropdown.style.display = isOpen ? 'none' : 'flex'
    if (!isOpen) renderSellerNotifications()
  })

  document.addEventListener('click', (e) => {
    if (!dropdown.contains(e.target) && e.target !== btn) {
      dropdown.style.display = 'none'
    }
  })

  document.getElementById('notifMarkRead')?.addEventListener('click', () => {
    localStorage.setItem('sg-seller-notif-read', Date.now())
    document.getElementById('notifDot').style.display = 'none'
    renderSellerNotifications()
  })
}

function renderSellerNotifications() {
  const list = document.getElementById('notifList')
  if (!list) return

  const events = []
  const lastRead = parseInt(localStorage.getItem('sg-seller-notif-read') || '0')

  allTransactions.forEach(t => {
    if (t.paid_at) events.push({
      icon: 'credit-card', color: '#5E68E6',
      title: 'Payment received',
      sub: t.product_name,
      amount: formatCurrency(t.total),
      time: t.paid_at,
      link: `pay.html?id=${t.unique_link}`,
    })
    if (t.status === 'completed' && t.completed_at) events.push({
      icon: 'check-circle', color: '#2ECC8A',
      title: 'Buyer confirmed delivery',
      sub: t.product_name + ' — awaiting payout',
      amount: formatCurrency(t.amount),
      time: t.completed_at,
      link: null,
    })
    if (t.status === 'dispute') events.push({
      icon: 'alert-triangle', color: '#E5534B',
      title: 'Dispute raised',
      sub: t.product_name,
      amount: formatCurrency(t.total),
      time: t.created_at,
      link: null,
    })
  })

  events.sort((a, b) => new Date(b.time) - new Date(a.time))

  // Show notif dot if new events since last read
  const hasNew = events.some(e => new Date(e.time).getTime() > lastRead)
  const dot = document.getElementById('notifDot')
  if (dot) dot.style.display = hasNew ? 'block' : 'none'

  if (events.length === 0) {
    list.innerHTML = '<div style="padding:32px;text-align:center;color:var(--text-muted);font-size:0.85rem">No notifications yet</div>'
    return
  }

  list.innerHTML = events.slice(0, 15).map(e => {
    const isNew = new Date(e.time).getTime() > lastRead
    return `
      <div style="display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid var(--border);cursor:pointer;transition:background 0.2s;background:${isNew ? 'rgba(94,104,230,0.04)' : 'transparent'}"
           onmouseover="this.style.background='var(--bg-subtle)'"
           onmouseout="this.style.background='${isNew ? 'rgba(94,104,230,0.04)' : 'transparent'}'"
           ${e.link ? `onclick="window.open('${e.link}','_blank')"` : ''}>
        <div style="width:34px;height:34px;border-radius:8px;background:${e.color}20;color:${e.color};display:flex;align-items:center;justify-content:center;flex-shrink:0">
          <i data-lucide="${e.icon}" width="15" height="15"></i>
        </div>
        <div style="flex:1;min-width:0">
          <div style="font-size:0.85rem;font-weight:600;color:var(--text-primary)">${e.title}${isNew ? ' <span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:#5E68E6;vertical-align:middle;margin-left:4px"></span>' : ''}</div>
          <div style="font-size:0.74rem;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${e.sub}</div>
        </div>
        <div style="text-align:right;flex-shrink:0">
          <div style="font-size:0.82rem;font-weight:700;color:var(--text-primary);font-family:var(--font-head)">${e.amount}</div>
          <div style="font-size:0.7rem;color:var(--text-muted)">${getTimeAgo(e.time)}</div>
        </div>
      </div>
    `
  }).join('')

  lucide.createIcons()
}

function getTimeAgo(dateStr) {
  if (!dateStr) return ''
  const diff = Date.now() - new Date(dateStr).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  return `${Math.floor(hrs / 24)}d ago`
}

function initEventListeners() {
  initNotifications()
  initAvatarUpload()

  // Sidebar toggle (mobile)
  document.getElementById('menuToggle').addEventListener('click', () => {
    document.getElementById('sidebar').classList.add('open')
    document.getElementById('sidebarOverlay').classList.add('visible')
    document.body.style.overflow = 'hidden'
  })

  document.getElementById('sidebarOverlay').addEventListener('click', closeSidebar)

  // Logout
  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await supabaseClient.auth.signOut()
    window.location.href = 'auth.html'
  })

  // Search
  document.getElementById('searchInput').addEventListener('input', applyFilters)

  // Filter
  document.getElementById('statusFilter').addEventListener('change', applyFilters)

  // Pagination
  document.getElementById('prevPage').addEventListener('click', () => {
    if (currentPage > 1) { currentPage--; renderTable(); lucide.createIcons() }
  })
  document.getElementById('nextPage').addEventListener('click', () => {
    const total = Math.ceil(filtered.length / PAGE_SIZE)
    if (currentPage < total) { currentPage++; renderTable(); lucide.createIcons() }
  })

  // Modal closes
  document.getElementById('modalClose').addEventListener('click', () => closeModal('modalBackdrop'))
  document.getElementById('shipModalClose').addEventListener('click', () => closeModal('shipModalBackdrop'))
  document.getElementById('shipModalCancel').addEventListener('click', () => closeModal('shipModalBackdrop'))

  // Close modal on backdrop click
  document.getElementById('modalBackdrop').addEventListener('click', (e) => {
    if (e.target === document.getElementById('modalBackdrop')) closeModal('modalBackdrop')
  })
  document.getElementById('shipModalBackdrop').addEventListener('click', (e) => {
    if (e.target === document.getElementById('shipModalBackdrop')) closeModal('shipModalBackdrop')
  })

  // Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal('modalBackdrop')
      closeModal('shipModalBackdrop')
      closeStatModal()
      closeSidebar()
    }
  })

  // Stat modal backdrop click
  document.getElementById('statModalBackdrop')?.addEventListener('click', (e) => {
    if (e.target === document.getElementById('statModalBackdrop')) closeStatModal()
  })

  document.getElementById('statModalClose')?.addEventListener('click', closeStatModal)
}

function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open')
  document.getElementById('sidebarOverlay').classList.remove('visible')
  document.body.style.overflow = ''
}

// ── SECURITY HELPERS ─────────────────────────────────────
function escHtml(str) {
  if (!str) return ''
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

// Expose functions called from inline HTML (table action buttons)
window.openTxnModal  = openTxnModal
window.openShipModal = openShipModal
window.copyLink      = copyLink
