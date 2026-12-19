/* ═══════════════════════════════════════════
   SAFEGATE — dashboard-buyer.js
   Buyer dashboard — card-based feed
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
let sellerCache     = {}  // seller_id → { name, verification_status, created_at }
let disputeCache    = {}  // transaction_id → most recent dispute row
let ratingCache     = {}  // transaction_id → this buyer's own rating row, if any
let activeFilter    = 'all'
let confirmTargetId = null
let disputeTargetId = null
let ratingTargetId  = null
let ratingStars     = 0
let selectedReason  = null
let disputeEvidenceFile = null

// ── INSPECTION WINDOW / AUTO-COMPLETE ────────────────────
// Once the seller marks an item shipped, the buyer gets a fixed window to
// inspect it and either confirm delivery or report an issue. If they do
// nothing, a scheduled job flips the transaction to 'completed' so the seller
// isn't left waiting forever on a silent buyer.
// Keep AUTO_COMPLETE_DAYS in sync with supabase/auto_complete_shipped.sql —
// if the two disagree, the UI promises one deadline and the DB enforces another.
const AUTO_COMPLETE_DAYS = 7

function autoCompleteAt(t) {
  if (!t.shipped_at) return null
  return new Date(new Date(t.shipped_at).getTime() + AUTO_COMPLETE_DAYS * 86400000)
}

function daysUntil(date) {
  return Math.ceil((date.getTime() - Date.now()) / 86400000)
}

// Short line for the card / status block
function autoCompleteNote(t) {
  const due = autoCompleteAt(t)
  if (!due) return ''
  const left = daysUntil(due)
  if (left <= 0) return 'Inspection window closed — funds are being released to the seller.'
  return `${left} day${left === 1 ? '' : 's'} left to confirm or report an issue — completes automatically on ${formatDate(due)}.`
}

// ── DISPUTE SLA ───────────────────────────────────────────
// Mirrors supabase/dispute_sla.sql — change one, change all three JS files
// that reference these constants (buyer, seller, admin-disputes) plus the SQL.
const SELLER_RESPONSE_SLA_HOURS = 24
const AUTO_RESOLVE_HOURS        = 48

// What the buyer should see about an open dispute, given the underlying
// transaction never got a tracking number — that's the one case SafeGate
// will resolve on its own if the seller stays silent (see dispute_sla.sql).
function disputeStatusNote(t) {
  const d = disputeCache[t.id]
  if (!d) return "We'll review this as soon as the seller responds."

  const filed = new Date(d.created_at)
  const eligible = !t.shipped_at && !t.tracking_info
  const respondDeadline = new Date(filed.getTime() + SELLER_RESPONSE_SLA_HOURS * 3600000)

  if (d.seller_response) return "The seller has responded — SafeGate is reviewing both sides now."

  if (Date.now() < respondDeadline.getTime()) {
    const hrs = Math.max(1, Math.ceil((respondDeadline.getTime() - Date.now()) / 3600000))
    return `Waiting on the seller — they have ${hrs} hour${hrs === 1 ? '' : 's'} left to respond.`
  }

  if (eligible) {
    const autoAt = new Date(filed.getTime() + AUTO_RESOLVE_HOURS * 3600000)
    if (Date.now() < autoAt.getTime()) {
      return `The seller missed their response window. If nothing changes, this refunds automatically by ${formatDateTime(autoAt)}.`
    }
    return 'The seller never shipped or responded — this is being refunded automatically.'
  }

  return 'The response window has closed. SafeGate will review and decide shortly.'
}

// ── INIT ─────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  lucide.createIcons()
  initTheme()
  setCurrentDate()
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

function setCurrentDate() {
  const now = new Date()
  const opts = { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }
  document.getElementById('currentDate').textContent = now.toLocaleDateString('en-NG', opts)
}

// ── AUTH GUARD ───────────────────────────────────────────
async function checkAuth() {
  const { data: { session } } = await supabaseClient.auth.getSession()
  if (!session) {
    window.location.href = 'auth.html'
    return
  }

  const { data: profile, error } = await supabaseClient
    .from('users')
    .select('*')
    .eq('auth_id', session.user.id)
    .single()

  if (error || !profile) {
    console.error('[SafeGate] Profile fetch failed:', error)
    alert('Could not load your profile. Check the console.')
    return
  }

  if (profile.role !== 'buyer') {
    if (profile.role === 'seller') window.location.href = 'dashboard-seller.html'
    else if (profile.role === 'admin') window.location.href = 'admin.html'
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
  setGreeting(profile)
  await loadTransactions()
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
  document.getElementById('sidebarUserName').textContent = profile.name.split(' ')[0]
  refreshAllAvatars(profile.avatar_url || null)
}

// ── GREETING ─────────────────────────────────────────────
const GREET_PHRASES = [
  ['👋', 'Hello'], ['✌️', 'Hey there'], ['☀️', 'Good day'],
  ['🎉', 'Welcome back'], ['😊', 'Hi there'], ['🚀', 'What\'s up']
]
function setGreeting(profile) {
  const [emoji, text] = GREET_PHRASES[Math.floor(Math.random() * GREET_PHRASES.length)]
  document.getElementById('pageGreeting').textContent = `${text}, ${profile.name.split(' ')[0]}`
  const icon = document.getElementById('greetIcon')
  if (icon) icon.textContent = emoji
}

// ══════════════════════════════════════════
// LOAD TRANSACTIONS
// ══════════════════════════════════════════
async function loadTransactions() {
  // Buyer's transactions are matched by buyer_email (case-insensitive —
  // escape ILIKE wildcard chars since emails often contain underscores)
  const escapedEmail = currentProfile.email.replace(/[%_\\]/g, '\\$&')
  const { data: txns, error } = await supabaseClient
    .from('transactions')
    .select('*')
    .ilike('buyer_email', escapedEmail)
    .order('created_at', { ascending: false })

  if (error) {
    console.error('Error loading transactions:', error)
    document.getElementById('cardsFeed').innerHTML = `
      <div class="state-card error-card" style="margin: 0;">
        <p style="color: var(--text-muted);">Failed to load your transactions. Please refresh the page.</p>
      </div>
    `
    return
  }

  allTransactions = txns || []

  // Pre-fetch all unique seller profiles
  const sellerIds = [...new Set(allTransactions.map(t => t.seller_id))]
  if (sellerIds.length > 0) {
    // Seller details come from a safe database function: phone/email are only returned for
    // sellers this buyer actually has a transaction with (see supabase/security_fix_..._part3).
    const { data: sellers } = await supabaseClient
      .rpc('get_sellers_public', { p_ids: sellerIds })

    if (sellers) {
      sellers.forEach(s => { sellerCache[s.id] = s })
    }
  }

  // Pre-fetch the buyer's own disputes — needed both for a live countdown on
  // an open dispute, and so a transaction that *completed via dispute
  // resolution* doesn't get mislabeled as a normal happy-path completion.
  const { data: disputes } = await supabaseClient
    .from('disputes')
    .select('*')
    .eq('raised_by', currentProfile.id)
    .order('created_at', { ascending: false })

  if (disputes) {
    disputes.forEach(d => {
      if (!disputeCache[d.transaction_id]) disputeCache[d.transaction_id] = d
    })
  }

  // Pre-fetch the buyer's own ratings — drives the "already rated" state
  // on completed cards so we don't show a Rate Seller button twice.
  const { data: ratings } = await supabaseClient
    .from('ratings')
    .select('*')
    .eq('buyer_id', currentProfile.id)

  if (ratings) {
    ratings.forEach(r => { ratingCache[r.transaction_id] = r })
  }

  updateStats()
  renderFeed()
  updatePageSubtitle()
  lucide.createIcons()
  wireBuyerStatCards()
  renderBuyerNotifications()
}

// ══════════════════════════════════════════
// UPDATE STATS
// ══════════════════════════════════════════
function updateStats() {
  const active = allTransactions.filter(t =>
    ['pending', 'paid', 'shipped'].includes(t.status)
  )
  const needsAction = allTransactions.filter(t =>
    t.status === 'shipped' || t.status === 'pending'
  )
  const completed = allTransactions.filter(t => t.status === 'completed')
  const totalSpent = allTransactions
    .filter(t => ['paid', 'shipped', 'completed'].includes(t.status))
    .reduce((sum, t) => sum + parseFloat(t.total || 0), 0)

  // Active stat
  const paid = active.filter(t => t.status === 'paid').length
  const shipped = active.filter(t => t.status === 'shipped').length
  animateCount('statActive', active.length)
  document.getElementById('statActiveTrend').textContent =
    active.length === 0 ? 'All clear' :
    `${paid} paid • ${shipped} shipped`

  // Needs action stat
  animateCount('statAction', needsAction.length)
  document.getElementById('statActionTrend').textContent =
    needsAction.length === 0 ? 'Nothing pending' :
    needsAction.length === 1 ? '1 transaction pending' :
    `${needsAction.length} transactions pending`

  // Total spent
  if (totalSpent === 0) {
    document.getElementById('statSpent').textContent = '₦0'
  } else {
    animateCountCurrency('statSpent', totalSpent)
  }
  document.getElementById('statSpentTrend').textContent =
    completed.length === 0 ? 'No completed yet' :
    `${completed.length} completed`

  // Sidebar nav counts
  if (active.length > 0) {
    const navActive = document.getElementById('navActiveCount')
    navActive.style.display = 'inline-flex'
    navActive.textContent = active.length
  }

  const disputes = allTransactions.filter(t => t.status === 'dispute').length
  if (disputes > 0) {
    const navDispute = document.getElementById('navDisputeCount')
    navDispute.style.display = 'inline-flex'
    navDispute.textContent = disputes
  }

  // Notif dot if any pending action
  if (needsAction.length > 0) {
    document.getElementById('notifDot').classList.add('visible')
    document.getElementById('notifDot').style.display = 'block'
  }

  // Wire stat cards
  wireBuyerStatCards()
}

function wireBuyerStatCards() {
  const configs = [
    { idx: 1, filter: ['pending','paid','shipped'],        label: 'Active Transactions' },
    { idx: 2, filter: ['shipped','pending'],               label: 'Needs Your Action' },
    { idx: 3, filter: ['paid','shipped','completed'],      label: 'Total Spent' },
  ]

  configs.forEach(({ idx, filter, label }) => {
    const el = document.querySelector(`.b-stat-card:nth-child(${idx})`)
    if (!el) return
    // Remove any existing listener by cloning
    const clone = el.cloneNode(true)
    el.parentNode.replaceChild(clone, el)
    clone.style.cursor = 'pointer'
    clone.addEventListener('click', (e) => {
      e.stopPropagation()
      openBuyerStatModal(filter, label)
    })
  })
}

function openBuyerStatModal(filter, label) {
  const txns = filter
    ? allTransactions.filter(t => filter.includes(t.status))
    : allTransactions

  const modal = document.getElementById('buyerStatModalBackdrop')
  const title = document.getElementById('buyerStatModalTitle')
  const count = document.getElementById('buyerStatModalCount')
  const body  = document.getElementById('buyerStatModalBody')

  title.textContent = label
  count.textContent = txns.length

  if (txns.length === 0) {
    body.innerHTML = `
      <div style="text-align:center;padding:40px 20px;color:var(--text-muted)">
        <i data-lucide="inbox" width="36" height="36" style="opacity:0.4;margin-bottom:12px;display:block"></i>
        No transactions here
      </div>`
  } else {
    body.innerHTML = txns.map(t => {
      const seller = sellerCache[t.seller_id] || { name: 'Unknown Seller' }
      return `
        <div class="stat-modal-row" onclick="closeBuyerStatModal();openDetailModal('${t.id}')">
          <div class="stat-modal-row-left">
            <div class="stat-modal-product">${escHtml(t.product_name)}</div>
            <div class="stat-modal-meta">${escHtml(seller.name.split(' ')[0])} · ${formatDate(t.created_at)}</div>
          </div>
          <div class="stat-modal-row-right">
            <span class="stat-modal-amount">${formatCurrency(t.total)}</span>
            ${statusBadge(t.status)}
          </div>
        </div>
      `
    }).join('')
  }

  modal.setAttribute('aria-hidden', 'false')
  modal.classList.add('visible')
  document.body.style.overflow = 'hidden'
  lucide.createIcons()
}

function closeBuyerStatModal() {
  const modal = document.getElementById('buyerStatModalBackdrop')
  modal.setAttribute('aria-hidden', 'true')
  modal.classList.remove('visible')
  document.body.style.overflow = ''
}

window.closeBuyerStatModal = closeBuyerStatModal

function updatePageSubtitle() {
  const active = allTransactions.filter(t =>
    ['pending', 'paid', 'shipped'].includes(t.status)
  ).length

  let subtitle
  if (allTransactions.length === 0) {
    subtitle = 'No transactions yet — your activity will show here.'
  } else if (active === 0) {
    subtitle = 'No active transactions right now. Everything is up to date.'
  } else {
    subtitle = active === 1
      ? 'You have 1 active transaction.'
      : `You have ${active} active transactions.`
  }
  document.getElementById('pageSubtitle').textContent = subtitle
}

// ── COUNT ANIMATIONS ─────────────────────────────────────
function animateCount(elId, target) {
  const el = document.getElementById(elId)
  if (!el) return
  const dur = 800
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
  const el = document.getElementById(elId)
  if (!el) return
  const dur = 800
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

// ══════════════════════════════════════════
// RENDER FEED
// ══════════════════════════════════════════
function renderFeed() {
  const feed = document.getElementById('cardsFeed')
  const empty = document.getElementById('emptyState')

  // Filter
  let filtered = allTransactions
  if (activeFilter === 'active') {
    filtered = allTransactions.filter(t => ['pending', 'paid', 'shipped'].includes(t.status))
  } else if (activeFilter === 'completed') {
    filtered = allTransactions.filter(t => t.status === 'completed')
  } else if (activeFilter !== 'all') {
    filtered = allTransactions.filter(t => t.status === activeFilter)
  }

  // Update chip counts
  document.getElementById('chipCountAll').textContent = allTransactions.length

  if (filtered.length === 0) {
    feed.innerHTML = ''
    feed.style.display = 'none'
    empty.style.display = 'flex'

    if (activeFilter === 'all') {
      document.getElementById('emptyTitle').textContent = 'No transactions yet'
      document.getElementById('emptyMessage').textContent = 'When a seller sends you a payment link, your transactions will appear here.'
    } else {
      document.getElementById('emptyTitle').textContent = `No ${activeFilter} transactions`
      document.getElementById('emptyMessage').textContent = 'Try a different filter to see your other transactions.'
    }
    lucide.createIcons()
    return
  }

  empty.style.display = 'none'
  feed.style.display = 'flex'

  feed.innerHTML = filtered.map((t, i) => renderCard(t, i)).join('')
  lucide.createIcons()
}

// ══════════════════════════════════════════
// RENDER ONE CARD
// ══════════════════════════════════════════
function renderCard(t, index) {
  const seller = sellerCache[t.seller_id] || { name: 'Unknown Seller', verification_status: 'unverified' }
  const initials = seller.name.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase()
  const nameParts = seller.name.trim().split(' ')
  const displayName = nameParts.length > 1
    ? `${nameParts[0]} ${nameParts[nameParts.length - 1][0]}.`
    : nameParts[0]

  const needsAction = t.status === 'shipped' || t.status === 'pending'
  const cardClass = needsAction ? 'txn-card-buyer needs-action txn-row-clickable' : 'txn-card-buyer txn-row-clickable'
  const animDelay = `style="animation-delay: ${index * 0.05}s"`

  return `
    <div class="${cardClass}" ${animDelay} onclick="openDetailModal('${t.id}')">

      <!-- Top row -->
      <div class="card-top">
        ${statusBadge(t.status)}
        <div class="card-meta">
          <span class="card-id">${shortId(t.id)}</span>
          <span class="card-date">${formatDate(t.created_at)}</span>
        </div>
      </div>

      <!-- Seller -->
      <div class="card-seller">
        <div class="card-seller-avatar">${initials}</div>
        <div class="card-seller-info">
          <span class="card-seller-label">Paying</span>
          <span class="card-seller-name">
            ${escHtml(displayName)}
            ${seller.verification_status === 'verified' ? `
              <span class="verified-badge" title="Verified seller">
                <i data-lucide="badge-check" width="14" height="14"></i>
              </span>` : ''}
          </span>
        </div>
      </div>

      <!-- Product -->
      <div class="card-product">
        <span class="card-product-name">${escHtml(t.product_name)}</span>
        ${t.product_description ? `<span class="card-product-desc">${escHtml(t.product_description)}</span>` : ''}
      </div>

      <!-- Amount -->
      <div class="card-amount">
        <span class="card-amount-total">${formatCurrency(t.total)}</span>
        <span class="card-amount-breakdown">${formatCurrency(t.amount)} item + ${formatCurrency(t.fee)} fee</span>
      </div>

      <!-- Status tracker -->
      ${renderTracker(t.status)}

      <!-- Status info -->
      ${renderStatusInfo(t)}

      <!-- Actions -->
      <div class="card-actions" onclick="event.stopPropagation()">
        ${renderActions(t, seller)}
      </div>
    </div>
  `
}

// ══════════════════════════════════════════
// STATUS BADGE
// ══════════════════════════════════════════
function statusBadge(status) {
  const map = {
    pending:   'Awaiting Payment',
    paid:      'Payment Held',
    shipped:   'Awaiting Delivery',
    completed: 'Completed',
    dispute:   'Disputed',
    frozen:    'On Hold',
    expired:   'Link Expired',
  }
  return `<span class="badge badge-${status}"><span class="badge-dot-sm"></span>${map[status] || status}</span>`
}

// ══════════════════════════════════════════
// 5-STEP STATUS TRACKER
// ══════════════════════════════════════════
function renderTracker(status) {
  const steps = [
    { key: 'created',   label: 'Created',   icon: 'plus-circle' },
    { key: 'paid',      label: 'Paid',      icon: 'credit-card' },
    { key: 'shipped',   label: 'Shipped',   icon: 'truck' },
    { key: 'delivered', label: 'Delivered', icon: 'package-check' },
    { key: 'completed', label: 'Completed', icon: 'check-circle' },
  ]

  const stateMap = {
    pending:   0,  // Created done, waiting at Paid
    paid:      1,  // Created+Paid done, waiting at Shipped
    shipped:   2,  // Created+Paid+Shipped done, waiting at Delivered
    completed: 4,  // Everything done
    dispute:   2,  // Show disputed at delivered step
    frozen:    1,  // Frozen at paid stage
    expired:   0,  // Never got paid, link died
  }

  const activeIdx = stateMap[status] !== undefined ? stateMap[status] : 0
  const isDispute = status === 'dispute'

  let html = '<div class="status-tracker"><div class="tracker-steps">'

  steps.forEach((step, i) => {
    let className = 'tr-step'
    if (i < activeIdx) className += ' done'
    else if (i === activeIdx) {
      if (isDispute && i === 3) className += ' dispute'
      else if (status === 'completed') className += ' done'
      else className += ' active'
    }

    html += `
      <div class="${className}">
        <div class="tr-step-icon">
          <i data-lucide="${step.icon}" width="14" height="14"></i>
        </div>
        <span class="tr-step-label">${step.label}</span>
      </div>
    `

    // Connector
    if (i < steps.length - 1) {
      const lineClass = i < activeIdx ? 'tr-line done' : 'tr-line'
      html += `<div class="${lineClass}"></div>`
    }
  })

  html += '</div></div>'
  return html
}

// ══════════════════════════════════════════
// STATUS INFO BLOCK
// ══════════════════════════════════════════
function renderStatusInfo(t) {
  let icon, title, sub, cls
  let extra = ''

  switch (t.status) {
    case 'pending':
      icon = 'credit-card'; cls = 'pending'
      title = 'Payment required'
      sub = 'Click "Pay Now" below to complete your payment'
      break
    case 'paid':
      icon = 'shield-check'; cls = 'paid'
      title = 'Payment held safely in escrow'
      sub = `Paid on ${formatDateTime(t.paid_at)}. Seller will ship soon.`
      break
    case 'shipped':
      icon = 'truck'; cls = 'shipped'
      title = 'Item dispatched'
      sub = t.tracking_info
        ? `Tracking: ${escHtml(t.tracking_info)}`
        : 'Confirm delivery once you receive the item'
      extra = autoCompleteNote(t)
      break
    case 'completed':
      icon = 'check-circle-2'; cls = 'completed'
      title = 'Transaction complete'
      // A resolved dispute also leaves the transaction as 'completed' — check
      // that first, or a refund/release reads as a normal happy-path finish.
      {
        const resolvedDispute = disputeCache[t.id]
        if (resolvedDispute && resolvedDispute.outcome && resolvedDispute.outcome !== 'pending') {
          sub = resolvedDispute.outcome === 'refund_buyer'
            ? `Resolved on ${formatDateTime(resolvedDispute.resolved_at)} — you were refunded.${resolvedDispute.auto_resolved ? ' The seller never shipped or responded, so this closed automatically.' : ''}`
            : `Resolved on ${formatDateTime(resolvedDispute.resolved_at)} — SafeGate found in the seller's favor.`
        } else if (t.auto_completed) {
          // auto_completed is set by the inspection-window sweep, not by the buyer —
          // saying "thanks for confirming" to someone who never confirmed reads as
          // a system that isn't paying attention.
          sub = `Completed automatically on ${formatDateTime(t.completed_at)} — the ${AUTO_COMPLETE_DAYS}-day inspection window closed without a response.`
        } else {
          sub = `Completed on ${formatDateTime(t.completed_at)}. Thanks for using SafeGate!`
        }
      }
      break
    case 'dispute':
      icon = 'alert-triangle'; cls = 'dispute'
      title = 'Under review'
      sub = disputeStatusNote(t)
      break
    case 'frozen':
      icon = 'pause-circle'; cls = 'frozen'
      title = 'Transaction on hold'
      sub = 'SafeGate has paused this transaction. Contact support.'
      break
    case 'expired':
      icon = 'x-circle'; cls = 'expired'
      title = 'Payment link expired'
      sub = 'This link expired 48 hours after it was created without payment. Contact the seller for a new one.'
      break
    default:
      return ''
  }

  return `
    <div class="status-info ${cls}">
      <div class="status-info-icon">
        <i data-lucide="${icon}" width="16" height="16"></i>
      </div>
      <div class="status-info-text">
        <strong>${title}</strong>
        <span>${sub}</span>
        ${extra ? `<span class="status-info-deadline">${extra}</span>` : ''}
      </div>
    </div>
  `
}

// ══════════════════════════════════════════
// ACTION BUTTONS
// ══════════════════════════════════════════
function renderActions(t, seller) {
  const buttons = []

  // View details — always shown
  buttons.push(`
    <button class="card-btn" onclick="openDetailModal('${t.id}')">
      <i data-lucide="eye" width="13" height="13"></i> View Details
    </button>
  `)

  // Pay Now if pending
  if (t.status === 'pending') {
    const payUrl = `pay.html?id=${t.unique_link}`
    buttons.push(`
      <a href="${payUrl}" target="_blank" class="card-btn primary">
        <i data-lucide="credit-card" width="13" height="13"></i> Pay Now
      </a>
    `)
  }

  // Confirm Delivery — only once shipped
  if (t.status === 'shipped') {
    buttons.push(`
      <button class="card-btn success" onclick="openConfirmModal('${t.id}')">
        <i data-lucide="check" width="13" height="13"></i> Confirm Delivery
      </button>
    `)
  }

  // Report Issue — available once paid, even if seller hasn't shipped yet
  // (previously this only appeared after shipping, leaving buyers stuck if a
  // seller took payment and went silent)
  if (t.status === 'paid' || t.status === 'shipped') {
    buttons.push(`
      <button class="card-btn danger" onclick="openDisputeModal('${t.id}')">
        <i data-lucide="flag" width="13" height="13"></i> Report Issue
      </button>
    `)
  }

  // Rate Seller — once completed, once per transaction
  if (t.status === 'completed') {
    const existing = ratingCache[t.id]
    if (existing) {
      buttons.push(`
        <span class="rating-pill" title="You rated this seller">
          <i data-lucide="star" width="13" height="13"></i> You rated ${existing.stars}/5
        </span>
      `)
    } else {
      buttons.push(`
        <button class="card-btn primary" onclick="openRatingModal('${t.id}')">
          <i data-lucide="star" width="13" height="13"></i> Rate Seller
        </button>
      `)
    }
  }

  // Contact seller via WhatsApp (if paid or shipped, and seller has phone)
  if ((t.status === 'paid' || t.status === 'shipped') && seller.phone) {
    const phoneClean = seller.phone.replace(/\D/g, '').replace(/^0/, '234')
    const message = encodeURIComponent(`Hi! This is about my SafeGate order: ${t.product_name} (${shortId(t.id)})`)
    buttons.push(`
      <a href="https://wa.me/${phoneClean}?text=${message}" target="_blank" class="card-btn whatsapp">
        <i data-lucide="message-circle" width="13" height="13"></i> Contact Seller
      </a>
    `)
  }

  return buttons.join('')
}

// ══════════════════════════════════════════
// DETAIL MODAL
// ══════════════════════════════════════════
function openDetailModal(txnId) {
  const t = allTransactions.find(x => x.id === txnId)
  if (!t) return
  const seller = sellerCache[t.seller_id] || { name: 'Unknown' }

  document.getElementById('detailModalId').textContent = shortId(t.id)

  // Build timeline
  const dispute = disputeCache[t.id]
  const disputeResolved = dispute && dispute.outcome && dispute.outcome !== 'pending'

  let completedLabel = 'You confirmed delivery'
  if (disputeResolved) completedLabel = dispute.outcome === 'refund_buyer' ? 'Dispute resolved — refunded' : 'Dispute resolved — released to seller'
  else if (t.auto_completed) completedLabel = 'Completed automatically'

  const timeline = [
    { key: 'created', icon: 'plus-circle', label: 'Transaction created', date: t.created_at, done: true },
    { key: 'paid',    icon: 'credit-card', label: 'Payment received',    date: t.paid_at,    done: !!t.paid_at },
    { key: 'shipped', icon: 'truck',       label: 'Seller shipped item', date: t.shipped_at, done: !!t.shipped_at },
  ]

  if (dispute) {
    timeline.push({ key: 'disputed', icon: 'alert-triangle', label: 'You filed a dispute', date: dispute.created_at, done: true })
  }

  timeline.push({
    key: 'completed', icon: 'check-circle', label: completedLabel,
    date: t.completed_at, done: !!t.completed_at,
  })

  // While the item is in transit, show the buyer exactly when the inspection
  // window closes — an invisible deadline is the same as no deadline.
  const autoDue = t.status === 'shipped' ? autoCompleteAt(t) : null
  if (autoDue) {
    timeline.push({
      key: 'auto', icon: 'clock', label: 'Completes automatically', date: autoDue, done: false,
    })
  }

  // Same idea while a dispute is open and still eligible for the no-response
  // auto-refund — see disputeStatusNote() for the eligibility rule.
  if (dispute && !disputeResolved && !dispute.seller_response && !t.shipped_at && !t.tracking_info) {
    const autoResolveAt = new Date(new Date(dispute.created_at).getTime() + AUTO_RESOLVE_HOURS * 3600000)
    if (autoResolveAt.getTime() > Date.now()) {
      timeline.push({ key: 'disputeAuto', icon: 'clock', label: 'Refunds automatically if seller stays silent', date: autoResolveAt, done: false })
    }
  }

  document.getElementById('detailBody').innerHTML = `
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
        <span class="modal-detail-label">Seller</span>
        <span class="modal-detail-value">${escHtml(seller.name.split(' ')[0])} ${seller.name.split(' ').length > 1 ? seller.name.split(' ').pop()[0] + '.' : ''}</span>
      </div>
      <div class="modal-detail-item">
        <span class="modal-detail-label">Total Paid</span>
        <span class="modal-detail-value large">${formatCurrency(t.total)}</span>
      </div>
      <div class="modal-detail-item">
        <span class="modal-detail-label">Item Amount</span>
        <span class="modal-detail-value">${formatCurrency(t.amount)}</span>
      </div>
      <div class="modal-detail-item">
        <span class="modal-detail-label">Escrow Fee</span>
        <span class="modal-detail-value">${formatCurrency(t.fee)}</span>
      </div>
      ${autoDue ? `
      <div class="modal-detail-item" style="grid-column: 1 / -1;">
        <span class="modal-detail-label">Inspection Window</span>
        <span class="modal-detail-value" style="font-size:0.85rem">${autoCompleteNote(t)}</span>
      </div>` : ''}
      ${t.payment_reference ? `
      <div class="modal-detail-item" style="grid-column: 1 / -1;">
        <span class="modal-detail-label">Payment Reference</span>
        <span class="modal-detail-value" style="font-family: monospace; font-size: 0.8rem">${escHtml(t.payment_reference)}</span>
      </div>` : ''}
      ${t.shipping_details ? `<div class="modal-detail-item" style="grid-column: 1 / -1;"><span class="modal-detail-label" style="margin-bottom:8px">Shipping details</span>${ShipForm.renderDetails(t)}</div>` : (t.tracking_info ? `
      <div class="modal-detail-item" style="grid-column: 1 / -1;">
        <span class="modal-detail-label">Tracking Info</span>
        <span class="modal-detail-value">${escHtml(t.tracking_info)}</span>
      </div>` : '')}
      ${t.dispatch_proof_url ? `
      <div class="modal-detail-item" style="grid-column: 1 / -1;">
        <span class="modal-detail-label">Proof of Dispatch</span>
        <a href="${t.dispatch_proof_url}" target="_blank" rel="noopener">
          <img src="${t.dispatch_proof_url}" alt="Proof of dispatch" style="max-width:160px;border-radius:10px;border:1px solid var(--border);margin-top:6px;display:block"/>
        </a>
      </div>` : ''}
      ${t.product_description ? `
      <div class="modal-detail-item" style="grid-column: 1 / -1;">
        <span class="modal-detail-label">Description</span>
        <span class="modal-detail-value" style="white-space:pre-wrap;font-size:0.85rem">${escHtml(t.product_description)}</span>
      </div>` : ''}
    </div>

    <div class="modal-divider"></div>

    <div style="display:flex;flex-direction:column;gap:8px">
      <span class="modal-detail-label">Timeline</span>
      <div class="timeline">
        ${timeline.map(s => `
          <div class="tl-row ${s.done ? 'done' : ''}">
            <div class="tl-marker">
              <i data-lucide="${s.done ? 'check' : s.icon}" width="11" height="11"></i>
            </div>
            <div class="tl-content">
              <strong>${s.label}</strong>
              <span>${s.date ? formatDateTime(s.date) : 'Pending'}</span>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `

  // Footer buttons
  const footer = document.getElementById('detailFooter')
  footer.innerHTML = ''

  if (t.status === 'shipped') {
    const confirmBtn = document.createElement('button')
    confirmBtn.className = 'btn-success'
    confirmBtn.innerHTML = '<i data-lucide="check" width="14" height="14"></i><span class="btn-text">Confirm Delivery</span><div class="btn-spinner"></div>'
    confirmBtn.onclick = () => { closeModal('detailBackdrop'); openConfirmModal(t.id) }
    footer.appendChild(confirmBtn)
  }

  const closeBtn = document.createElement('button')
  closeBtn.className = 'btn-secondary'
  closeBtn.textContent = 'Close'
  closeBtn.onclick = () => closeModal('detailBackdrop')
  footer.appendChild(closeBtn)

  openModal('detailBackdrop')
  lucide.createIcons()
}

// ══════════════════════════════════════════
// CONFIRM DELIVERY MODAL
// ══════════════════════════════════════════
function openConfirmModal(txnId) {
  const t = allTransactions.find(x => x.id === txnId)
  if (!t) return

  confirmTargetId = txnId
  document.getElementById('confirmTxnId').textContent = shortId(t.id)
  document.getElementById('confirmProduct').textContent = t.product_name
  document.getElementById('confirmAmount').textContent = formatCurrency(t.total)
  openModal('confirmBackdrop')
  lucide.createIcons()
}

// ══════════════════════════════════════════
// RATE SELLER MODAL
// ══════════════════════════════════════════
function openRatingModal(txnId) {
  const t = allTransactions.find(x => x.id === txnId)
  if (!t) return

  ratingTargetId = txnId
  ratingStars    = 0
  document.getElementById('ratingProduct').textContent = t.product_name
  document.getElementById('ratingComment').value = ''
  document.querySelectorAll('#ratingStarPicker .star-btn').forEach(b => b.classList.remove('active'))
  document.getElementById('ratingSubmit').disabled = true
  openModal('ratingBackdrop')
  lucide.createIcons()
}

function setRatingStars(n) {
  ratingStars = n
  document.querySelectorAll('#ratingStarPicker .star-btn').forEach(b => {
    b.classList.toggle('active', Number(b.dataset.star) <= n)
  })
  document.getElementById('ratingSubmit').disabled = n === 0
}

document.addEventListener('DOMContentLoaded', () => {
  // ── Confirm delivery action ──
  document.getElementById('confirmYes')?.addEventListener('click', async () => {
    if (!confirmTargetId) return
    const btn = document.getElementById('confirmYes')
    btn.classList.add('loading')
    btn.disabled = true

    const { error } = await supabaseClient
      .from('transactions')
      .update({
        status:       'completed',
        completed_at: new Date().toISOString(),
      })
      .eq('id', confirmTargetId)

    btn.classList.remove('loading')
    btn.disabled = false

    if (error) {
      console.error('Confirm error:', error)
      showToast('Failed to confirm delivery. Try again.')
      return
    }

    // Update local state
    const idx = allTransactions.findIndex(t => t.id === confirmTargetId)
    if (idx !== -1) {
      allTransactions[idx].status       = 'completed'
      allTransactions[idx].completed_at = new Date().toISOString()
    }

    closeModal('confirmBackdrop')
    showToast('Delivery confirmed! Seller has been notified.')
    // Send buyer_confirmed email to seller + admin
    try {
      const sess = await supabaseClient.auth.getSession()
      const confTxn = allTransactions.find(t => t.id === confirmTargetId)
      const seller = sellerCache[confTxn?.seller_id] || {}
      const { data: adm } = await supabaseClient.from('users').select('email').eq('role','admin').single()
      if (confTxn) {
        await sendEmailNotification('buyer_confirmed', {
          seller_email: seller.email || '',
          admin_email:  adm?.email || '',
          seller_name:  seller.name || 'Seller',
          buyer_name:   currentProfile.name,
          product_name: confTxn.product_name,
          amount:       confTxn.amount,
          txn_id:       'TXN-' + confTxn.id.slice(0,8).toUpperCase(),
        }, sess.data.session.access_token)
      }
    } catch(e) { console.warn('Email failed:', e) }

    updateStats()
    renderFeed()
    updatePageSubtitle()
  })

  // ── Rate Seller: star picker ──
  document.querySelectorAll('#ratingStarPicker .star-btn').forEach(btn => {
    btn.addEventListener('click', () => setRatingStars(Number(btn.dataset.star)))
  })

  // ── Rate Seller: submit ──
  document.getElementById('ratingSubmit')?.addEventListener('click', async () => {
    if (!ratingTargetId || ratingStars === 0) return
    const t = allTransactions.find(x => x.id === ratingTargetId)
    if (!t) return

    const btn = document.getElementById('ratingSubmit')
    btn.classList.add('loading')
    btn.disabled = true

    const comment = document.getElementById('ratingComment').value.trim()
    const { data, error } = await supabaseClient
      .from('ratings')
      .insert({
        transaction_id: ratingTargetId,
        seller_id:      t.seller_id,
        buyer_id:       currentProfile.id,
        stars:          ratingStars,
        comment:        comment || null,
      })
      .select()
      .single()

    btn.classList.remove('loading')
    btn.disabled = false

    if (error) {
      console.error('Rating submit error:', error)
      showToast('Failed to submit rating. Try again.')
      return
    }

    ratingCache[ratingTargetId] = data
    closeModal('ratingBackdrop')
    showToast('Thanks for rating your seller!')
    renderFeed()
  })

  // ── Evidence file picker ──
  document.getElementById('disputeEvidenceInput')?.addEventListener('change', (e) => {
    const file = e.target.files[0]
    const zone = document.getElementById('disputeEvidenceDropzone')
    if (!file) {
      disputeEvidenceFile = null
      zone.classList.remove('has-file')
      zone.innerHTML = '<i data-lucide="camera" width="18" height="18"></i><span id="disputeEvidenceLabel">Add a photo or short video — wrong item, damage, or an unboxing clip</span>'
      lucide.createIcons()
      return
    }
    if (file.size > 15 * 1024 * 1024) {
      showToast('File must be under 15MB.')
      e.target.value = ''
      return
    }
    disputeEvidenceFile = file
    zone.classList.add('has-file')
    if (file.type.startsWith('image/')) {
      const previewUrl = URL.createObjectURL(file)
      zone.innerHTML = `<img class="evidence-thumb" src="${previewUrl}" alt=""/><span>${escHtml(file.name)}</span>`
    } else {
      zone.innerHTML = `<i data-lucide="video" width="18" height="18"></i><span>${escHtml(file.name)}</span>`
      lucide.createIcons()
    }
  })

  // ── Submit dispute ──
  document.getElementById('disputeSubmit')?.addEventListener('click', async () => {
    const text = document.getElementById('disputeText').value.trim()

    if (!selectedReason) {
      showToast('Please select a reason')
      return
    }
    if (text.length < 10) {
      showToast('Please describe the issue (min 10 characters)')
      return
    }

    const btn = document.getElementById('disputeSubmit')
    btn.classList.add('loading')
    btn.disabled = true

    // Insert dispute
    const reasonLabels = {
      not_received: 'Item not received',
      wrong_item:   'Wrong item delivered',
      damaged:      'Item damaged',
      other:        'Other issue',
    }

    const fullIssue = `[${reasonLabels[selectedReason]}]\n\n${text}`

    const { data: newDispute, error: disputeErr } = await supabaseClient
      .from('disputes')
      .insert({
        transaction_id: disputeTargetId,
        raised_by:      currentProfile.id,
        issue:          fullIssue,
      })
      .select('id')
      .single()

    if (disputeErr) {
      console.error('Dispute insert error:', disputeErr)
      btn.classList.remove('loading')
      btn.disabled = false
      showToast('Failed to submit dispute. Try again.')
      return
    }

    // Best-effort evidence upload — a failed upload should never block
    // the dispute itself from being filed
    if (disputeEvidenceFile) {
      const ext = disputeEvidenceFile.name.split('.').pop()
      const path = `${newDispute.id}/${Date.now()}.${ext}`
      const { error: uploadErr } = await supabaseClient
        .storage
        .from('dispute-evidence')
        .upload(path, disputeEvidenceFile, { contentType: disputeEvidenceFile.type })

      if (uploadErr) {
        console.warn('Evidence upload failed:', uploadErr)
        showToast('Dispute filed, but evidence upload failed. You can try again from the transaction.')
      } else {
        const { data: urlData } = supabaseClient.storage.from('dispute-evidence').getPublicUrl(path)
        await supabaseClient.from('disputes').update({ evidence_url: urlData.publicUrl }).eq('id', newDispute.id)
      }
    }

    // Update transaction status
    const { error: updateErr } = await supabaseClient
      .from('transactions')
      .update({ status: 'dispute' })
      .eq('id', disputeTargetId)

    btn.classList.remove('loading')
    btn.disabled = false

    if (updateErr) {
      console.error('Status update error:', updateErr)
    }

    // Update local state
    const idx = allTransactions.findIndex(t => t.id === disputeTargetId)
    if (idx !== -1) allTransactions[idx].status = 'dispute'

    closeModal('disputeBackdrop')
    showToast('Dispute submitted. SafeGate will review within 24 hours.')
    // Send dispute_raised email to seller + admin
    try {
      const sess = await supabaseClient.auth.getSession()
      const dispTxn = allTransactions.find(t => t.id === disputeTargetId)
      const seller = sellerCache[dispTxn?.seller_id] || {}
      const { data: adm } = await supabaseClient.from('users').select('email').eq('role','admin').single()
      if (dispTxn) {
        await sendEmailNotification('dispute_raised', {
          seller_email: seller.email || '',
          admin_email:  adm?.email || '',
          seller_name:  seller.name || 'Seller',
          buyer_name:   currentProfile.name,
          product_name: dispTxn.product_name,
          issue:        document.getElementById('disputeText').value.trim(),
          txn_id:       'TXN-' + dispTxn.id.slice(0,8).toUpperCase(),
        }, sess.data.session.access_token)
      }
    } catch(e) { console.warn('Email failed:', e) }

    updateStats()
    renderFeed()
  })
})

// ══════════════════════════════════════════
// DISPUTE MODAL
// ══════════════════════════════════════════
function openDisputeModal(txnId) {
  const t = allTransactions.find(x => x.id === txnId)
  if (!t) return

  disputeTargetId = txnId
  selectedReason = null

  document.getElementById('disputeTxnId').textContent = shortId(t.id)
  document.getElementById('disputeText').value = ''
  document.getElementById('disputeCount').textContent = '0 / 1000'

  disputeEvidenceFile = null
  document.getElementById('disputeEvidenceInput').value = ''
  const evZone = document.getElementById('disputeEvidenceDropzone')
  evZone.classList.remove('has-file')
  evZone.innerHTML = '<i data-lucide="camera" width="18" height="18"></i><span id="disputeEvidenceLabel">Add a photo or short video — wrong item, damage, or an unboxing clip</span>'

  // Reset reason buttons
  document.querySelectorAll('.reason-btn').forEach(b => b.classList.remove('selected'))

  // "Wrong item" / "Damaged" only make sense once something has actually
  // arrived — hide them if the seller hasn't shipped yet
  const notYetShipped = t.status !== 'shipped'
  document.querySelectorAll('.reason-btn[data-reason="wrong_item"], .reason-btn[data-reason="damaged"]')
    .forEach(b => { b.style.display = notYetShipped ? 'none' : '' })

  document.querySelector('.dispute-intro').textContent = notYetShipped
    ? "Paid but the seller hasn't shipped, or you can't reach them? Let us know and SafeGate will step in."
    : "Tell us what went wrong. SafeGate will review the case and resolve it within 24 hours."

  openModal('disputeBackdrop')
  lucide.createIcons()
}

// ══════════════════════════════════════════
// EVENT LISTENERS
// ══════════════════════════════════════════

// ── NOTIFICATION BELL ────────────────────────────────────
function initNotifications() {
  const btn = document.getElementById('notifBtn')
  const dropdown = document.getElementById('notifDropdown')
  if (!btn || !dropdown) return

  btn.addEventListener('click', (e) => {
    e.stopPropagation()
    const isOpen = dropdown.style.display === 'flex'
    dropdown.style.display = isOpen ? 'none' : 'flex'
    if (!isOpen) renderBuyerNotifications()
  })

  document.addEventListener('click', (e) => {
    if (!dropdown.contains(e.target) && e.target !== btn) {
      dropdown.style.display = 'none'
    }
  })

  document.getElementById('notifMarkRead')?.addEventListener('click', () => {
    localStorage.setItem('sg-buyer-notif-read', Date.now())
    document.getElementById('notifDot').style.display = 'none'
    renderBuyerNotifications()
  })
}

function renderBuyerNotifications() {
  const list = document.getElementById('notifList')
  if (!list) return

  const events = []
  const lastRead = parseInt(localStorage.getItem('sg-buyer-notif-read') || '0')

  allTransactions.forEach(t => {
    if (t.paid_at) events.push({
      icon: 'shield-check', color: '#5E68E6',
      title: 'Payment secured in escrow',
      sub: t.product_name,
      amount: formatCurrency(t.total),
      time: t.paid_at,
    })
    if (t.status === 'shipped' && t.shipped_at) events.push({
      icon: 'truck', color: '#5E68E6',
      title: 'Item dispatched',
      sub: t.product_name + ' — confirm when received',
      amount: formatCurrency(t.total),
      time: t.shipped_at,
    })
    if (t.status === 'completed' && t.completed_at) events.push({
      icon: 'check-circle', color: '#2ECC8A',
      title: 'Transaction completed',
      sub: t.product_name,
      amount: formatCurrency(t.total),
      time: t.completed_at,
    })
    if (t.status === 'dispute') events.push({
      icon: 'alert-triangle', color: '#E5534B',
      title: 'Dispute under review',
      sub: t.product_name + ' — admin reviewing',
      amount: formatCurrency(t.total),
      time: t.created_at,
    })
  })

  events.sort((a, b) => new Date(b.time) - new Date(a.time))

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
      <div style="display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid var(--border);background:${isNew ? 'rgba(94,104,230,0.04)' : 'transparent'}"
           onmouseover="this.style.background='var(--bg-subtle)'"
           onmouseout="this.style.background='${isNew ? 'rgba(94,104,230,0.04)' : 'transparent'}'">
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

  // Sidebar toggle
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

  // Refresh
  document.getElementById('refreshBtn').addEventListener('click', async () => {
    const btn = document.getElementById('refreshBtn')
    btn.style.transform = 'rotate(360deg)'
    btn.style.transition = 'transform 0.6s ease'
    await loadTransactions()
    setTimeout(() => {
      btn.style.transform = ''
      btn.style.transition = ''
    }, 600)
    showToast('Refreshed!')
  })

  // Filter chips
  document.querySelectorAll('.chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.chip').forEach(c => c.classList.remove('active'))
      chip.classList.add('active')
      activeFilter = chip.dataset.filter
      renderFeed()
    })
  })

  // Sidebar filter links
  document.querySelectorAll('.sidebar-nav .nav-item[data-filter]').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault()
      const filter = link.dataset.filter
      document.querySelectorAll('.sidebar-nav .nav-item').forEach(n => n.classList.remove('active'))
      link.classList.add('active')

      // Update chip too if matching
      const matchChip = document.querySelector(`.chip[data-filter="${filter}"]`)
      if (matchChip) {
        document.querySelectorAll('.chip').forEach(c => c.classList.remove('active'))
        matchChip.classList.add('active')
      }

      activeFilter = filter
      renderFeed()
      closeSidebar()
    })
  })

  // Bottom nav filters
  document.querySelectorAll('.bottom-nav-item[data-filter]').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault()
      const filter = link.dataset.filter
      document.querySelectorAll('.bottom-nav-item').forEach(n => n.classList.remove('active'))
      link.classList.add('active')
      activeFilter = filter

      const matchChip = document.querySelector(`.chip[data-filter="${filter}"]`)
      if (matchChip) {
        document.querySelectorAll('.chip').forEach(c => c.classList.remove('active'))
        matchChip.classList.add('active')
      }
      renderFeed()
      window.scrollTo({ top: 0, behavior: 'smooth' })
    })
  })

  // Modal closers
  document.getElementById('detailClose')?.addEventListener('click', () => closeModal('detailBackdrop'))
  document.getElementById('confirmClose')?.addEventListener('click', () => closeModal('confirmBackdrop'))
  document.getElementById('confirmCancel')?.addEventListener('click', () => closeModal('confirmBackdrop'))
  document.getElementById('disputeClose')?.addEventListener('click', () => closeModal('disputeBackdrop'))
  document.getElementById('disputeCancel')?.addEventListener('click', () => closeModal('disputeBackdrop'))
  document.getElementById('ratingCancel')?.addEventListener('click', () => closeModal('ratingBackdrop'));

  // Click backdrop to close
  ['detailBackdrop', 'confirmBackdrop', 'disputeBackdrop', 'ratingBackdrop'].forEach(id => {
    document.getElementById(id)?.addEventListener('click', (e) => {
      if (e.target === document.getElementById(id)) closeModal(id)
    })
  })

  // Reason buttons
  document.querySelectorAll('.reason-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.reason-btn').forEach(b => b.classList.remove('selected'))
      btn.classList.add('selected')
      selectedReason = btn.dataset.reason
    })
  })

  // Dispute textarea char count
  const dt = document.getElementById('disputeText')
  if (dt) {
    dt.addEventListener('input', () => {
      const len = dt.value.length
      const el = document.getElementById('disputeCount')
      el.textContent = `${len} / 1000`
      el.className = len >= 900 ? 'char-count warn' : 'char-count'
    })
  }

  // Escape closes
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal('detailBackdrop')
      closeModal('confirmBackdrop')
      closeModal('disputeBackdrop')
      closeBuyerStatModal()
      closeSidebar()
    }
  })

  // Buyer stat modal backdrop click & close btn
  document.getElementById('buyerStatModalBackdrop')?.addEventListener('click', (e) => {
    if (e.target === document.getElementById('buyerStatModalBackdrop')) closeBuyerStatModal()
  })
  document.getElementById('buyerStatModalClose')?.addEventListener('click', closeBuyerStatModal)
}

function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open')
  document.getElementById('sidebarOverlay').classList.remove('visible')
  document.body.style.overflow = ''
}

// ══════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════
function formatCurrency(n) {
  const num = parseFloat(n) || 0
  return '₦' + num.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function formatNumber(n) {
  return n.toLocaleString('en-NG')
}

function formatDate(str) {
  if (!str) return '—'
  return new Date(str).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })
}

function formatDateTime(str) {
  if (!str) return '—'
  return new Date(str).toLocaleDateString('en-NG', {
    day:    'numeric',
    month:  'short',
    year:   'numeric',
    hour:   'numeric',
    minute: 'numeric',
  })
}

function shortId(id) {
  return 'TXN-' + id.slice(0, 8).toUpperCase()
}

function escHtml(str) {
  if (!str) return ''
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#039;')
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

  const drop   = document.getElementById('avDrop')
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

function showToast(msg) {
  const toast = document.getElementById('toast')
  document.getElementById('toastMsg').textContent = msg
  toast.classList.add('show')
  setTimeout(() => toast.classList.remove('show'), 3000)
}

function openModal(id) {
  const el = document.getElementById(id)
  el.setAttribute('aria-hidden', 'false')
  el.classList.add('visible')
  document.body.style.overflow = 'hidden'
}

function closeModal(id) {
  const el = document.getElementById(id)
  el.setAttribute('aria-hidden', 'true')
  el.classList.remove('visible')
  document.body.style.overflow = ''
}

// Expose for inline onclicks
window.openDetailModal  = openDetailModal
window.openConfirmModal = openConfirmModal
window.openDisputeModal = openDisputeModal
window.closeModal       = closeModal
