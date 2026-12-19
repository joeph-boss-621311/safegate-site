/* ═══════════════════════════════════════════
   SAFEGATE — dashboard-seller-new.js
   Create Transaction page — form + live preview + insert
═══════════════════════════════════════════ */

// ── SUPABASE CLIENT ──────────────────────────────────────
// IMPORTANT: Use the SAME values you put in auth.js
const supabaseClient = window.supabase.createClient(
  'https://wrhwppgboydcsljnkwtm.supabase.co', 
  'sb_publishable_bskOb6jJOZqsFEmlXkhwiw_8QVyUmhb'
)

// ══════════════════════════════════════════
// TESTING MODE — set to false when verification page is built
// When TRUE: any seller can create transactions (bypass lock)
// When FALSE: only verified sellers can create transactions
// ══════════════════════════════════════════
const BYPASS_VERIFICATION = false

// ── FEE CONFIG ───────────────────────────────────────────
// The real fee/total charged is decided server-side by the
// apply_transaction_fee() trigger (supabase/free_seller_transactions.sql) —
// these are only for the price preview shown before the seller submits.
// Keep FREE_TRANSACTIONS_CAP/FEE_PERCENT/FEE_MINIMUM in sync with that file.
const FEE_PERCENT = 0.015   // 1.5%
const FEE_MINIMUM = 200      // ₦200
const FREE_TRANSACTIONS_CAP = 10
const AMOUNT_MIN  = 500
const AMOUNT_MAX  = 10_000_000

// ── STATE ────────────────────────────────────────────────
let currentUser    = null
let currentProfile = null
let freeTransactionsRemaining = 0

// ── INIT ─────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  lucide.createIcons()
  initTheme()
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
    window.location.href = 'auth.html'
    return
  }

  if (profile.role !== 'seller') {
    if (profile.role === 'buyer') window.location.href = 'dashboard-buyer.html'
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

  // Show lock screen OR form based on verification
  const isVerified = BYPASS_VERIFICATION || profile.nin_status === 'verified'

  if (!isVerified) {
    showLockScreen()
  } else {
    showForm()
    await checkBankDetails(profile)
    await checkFreeTransactions(profile)
    initForm()
  }

  initSharedListeners()
  lucide.createIcons()
}

// ── POPULATE SIDEBAR USER ────────────────────────────────
function populateSidebarUser(profile) {
  const initials = profile.name
    .split(' ')
    .map(w => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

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

// ── SHOW SCREENS ─────────────────────────────────────────
function showLockScreen() {
  document.getElementById('lockScreen').style.display   = 'flex'
  document.getElementById('pageContent').style.display  = 'none'
}

function showForm() {
  document.getElementById('lockScreen').style.display  = 'none'
  document.getElementById('pageContent').style.display = 'flex'
}

// ── CHECK BANK DETAILS ───────────────────────────────────
async function checkBankDetails(profile) {
  // Check bank_accounts table (not users table)
  const { data: banks } = await supabaseClient
    .from('bank_accounts')
    .select('id')
    .eq('user_id', profile.id)
    .limit(1)

  if (!banks || banks.length === 0) {
    document.getElementById('bankWarn').style.display = 'flex'
  }
}

// ── CHECK FREE-TRANSACTIONS PROMO ────────────────────────
// Display-only: mirrors the eligibility check the DB trigger
// (apply_transaction_fee) makes authoritatively on insert, so the price
// preview doesn't quote a fee the server won't actually charge.
async function checkFreeTransactions(profile) {
  const { count } = await supabaseClient
    .from('transactions')
    .select('id', { count: 'exact', head: true })
    .eq('seller_id', profile.id)
    .eq('status', 'completed')

  freeTransactionsRemaining = Math.max(0, FREE_TRANSACTIONS_CAP - (count || 0))

  const feeNote = document.getElementById('feeNote')
  if (feeNote && freeTransactionsRemaining > 0) {
    feeNote.textContent = `🎉 New seller promo: your next ${freeTransactionsRemaining} completed transaction${freeTransactionsRemaining === 1 ? '' : 's'} — no escrow fee.`
  }
}

// ══════════════════════════════════════════
// LIVE PREVIEW + FORM LOGIC
// ══════════════════════════════════════════
function initForm() {

  // ── Elements ──
  const nameInput   = document.getElementById('productName')
  const descInput   = document.getElementById('productDesc')
  const amountInput = document.getElementById('productAmount')
  const emailInput  = document.getElementById('buyerEmail')
  const phoneInput  = document.getElementById('buyerPhone')
  const form        = document.getElementById('createTxnForm')

  // Preview elements
  const prevProduct    = document.getElementById('prevProduct')
  const prevAmount     = document.getElementById('prevAmount')
  const prevFee        = document.getElementById('prevFee')
  const prevTotal      = document.getElementById('prevTotal')
  const prevSellerGets = document.getElementById('prevSellerGets')

  // Char count for description
  descInput.addEventListener('input', () => {
    const len  = descInput.value.length
    const el   = document.getElementById('descCount')
    el.textContent = `${len} / 1000`
    el.className = 'char-count'
    if (len >= 900 && len < 1000) el.classList.add('warn')
    if (len >= 1000) el.classList.add('over')
  })

  // ── Product name live preview ──
  nameInput.addEventListener('input', () => {
    const val = nameInput.value.trim()
    if (val) {
      prevProduct.textContent = val
      prevProduct.classList.remove('placeholder')
    } else {
      prevProduct.textContent = 'Your product name'
      prevProduct.classList.add('placeholder')
    }
    clearFieldError('productName', 'productNameErr')
  })

  // ── Amount formatting + live calculation ──
  amountInput.addEventListener('input', (e) => {
    // Strip non-digits except decimal point
    let val = e.target.value.replace(/[^\d.]/g, '')
    // Only one decimal point
    const parts = val.split('.')
    if (parts.length > 2) val = parts[0] + '.' + parts.slice(1).join('')
    // Limit to 2 decimal places
    if (parts[1]?.length > 2) val = parts[0] + '.' + parts[1].slice(0, 2)

    // Format integer portion with commas
    const [intPart, decPart] = val.split('.')
    const formatted = intPart
      ? parseInt(intPart, 10).toLocaleString('en-NG') + (decPart !== undefined ? '.' + decPart : '')
      : ''

    e.target.value = formatted
    updatePreview()
    clearFieldError('productAmount', 'productAmountErr')
  })

  emailInput.addEventListener('input', () => clearFieldError('buyerEmail', 'buyerEmailErr'))
  phoneInput.addEventListener('input', () => clearFieldError('buyerPhone', 'buyerPhoneErr'))

  function updatePreview() {
    const amount = parseFloat(amountInput.value.replace(/,/g, '')) || 0
    const fee    = calculateFee(amount)
    const total  = amount + fee

    prevAmount.textContent     = formatCurrency(amount)
    prevFee.textContent        = amount > 0 ? formatCurrency(fee) : '₦0.00'
    prevTotal.textContent      = formatCurrency(total)
    prevSellerGets.textContent = formatCurrency(amount)
  }

  // ── Submit handler ──
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    clearGlobalError()

    const productName   = nameInput.value.trim()
    const productDesc   = descInput.value.trim()
    const amountRaw     = amountInput.value.replace(/,/g, '')
    const amount        = parseFloat(amountRaw)
    const buyerEmail    = emailInput.value.trim().toLowerCase()
    const buyerPhone    = phoneInput.value.trim()

    // ── Validate ──
    let valid = true
    clearFieldError('productName',   'productNameErr')
    clearFieldError('productAmount', 'productAmountErr')
    clearFieldError('buyerEmail',    'buyerEmailErr')
    clearFieldError('buyerPhone',    'buyerPhoneErr')

    if (productName.length < 3) {
      showFieldError('productName', 'productNameErr')
      valid = false
    }

    if (!amountRaw || isNaN(amount) || amount < AMOUNT_MIN || amount > AMOUNT_MAX) {
      showFieldError('productAmount', 'productAmountErr')
      valid = false
    }

    if (!isValidEmail(buyerEmail)) {
      showFieldError('buyerEmail', 'buyerEmailErr')
      valid = false
    }

    if (!isValidPhone(buyerPhone)) {
      showFieldError('buyerPhone', 'buyerPhoneErr')
      valid = false
    }

    if (!valid) return

    // ── Submit to Supabase ──
    const submitBtn = document.getElementById('submitBtn')
    submitBtn.classList.add('loading')
    submitBtn.disabled = true

    const fee    = calculateFee(amount)
    const total  = amount + fee

    // Generate unique link ID (separate UUID for public /pay link)
    const uniqueLink = crypto.randomUUID()

    const { data, error } = await supabaseClient
      .from('transactions')
      .insert({
        seller_id:           currentProfile.id,
        buyer_email:         buyerEmail,
        buyer_phone:         buyerPhone,
        product_name:        productName,
        product_description: productDesc || null,
        amount:              amount,
        fee:                 fee,
        total:               total,
        status:              'pending',
        unique_link:         uniqueLink,
      })
      .select()
      .single()

    submitBtn.classList.remove('loading')
    submitBtn.disabled = false

    if (error) {
      console.error('Insert error:', error)
      showGlobalError('Failed to create transaction. Please try again.')
      return
    }

    // Show success modal with the link
    // Send transaction_created email to buyer
    try {
      const { data: { session } } = await supabaseClient.auth.getSession()
      const payUrl = window.location.origin + window.location.pathname.replace(/[^/]*$/, '') + 'pay.html?id=' + uniqueLink
      await sendEmailNotification('transaction_created', {
        buyer_email:  buyerEmail,
        buyer_name:   '',
        seller_name:  currentProfile.name,
        product_name: productName,
        amount:       data.amount,
        fee:          data.fee,
        total:        data.total,
        pay_url:      payUrl,
        txn_id:       'TXN-' + data.id.slice(0,8).toUpperCase(),
      }, session.access_token)
    } catch(e) { console.warn('Email failed:', e) }

    showSuccessModal(data)
  })
}

// ══════════════════════════════════════════
// SUCCESS MODAL
// ══════════════════════════════════════════
function showSuccessModal(txn) {
  document.getElementById('successProduct').textContent = txn.product_name
  document.getElementById('successTotal').textContent   = formatCurrency(txn.total)
  document.getElementById('successAmount').textContent  = formatCurrency(txn.amount)

  const payUrl = `${window.location.origin}${window.location.pathname.replace(/[^/]*$/, '')}pay.html?id=${txn.unique_link}`
  document.getElementById('successLink').textContent = payUrl

  // Copy button
  document.getElementById('copyLinkBtn').onclick = () => copyToClipboard(payUrl, document.getElementById('copyLinkBtn'))

  // WhatsApp share
  document.getElementById('shareWhatsappBtn').onclick = () => {
    const phoneClean = txn.buyer_phone.replace(/\D/g, '').replace(/^0/, '234')
    const message = `Hi! You can securely pay for *${txn.product_name}* (${formatCurrency(txn.total)}) via SafeGate escrow. Your payment is protected — we only release funds to me when you confirm delivery. Pay here: ${payUrl}`
    const waUrl = `https://wa.me/${phoneClean}?text=${encodeURIComponent(message)}`
    window.open(waUrl, '_blank')
  }

  // Email share
  document.getElementById('shareEmailBtn').onclick = () => {
    const subject = `Payment link for ${txn.product_name} — SafeGate`
    const body    = `Hi,\n\nYou can securely pay for "${txn.product_name}" (${formatCurrency(txn.total)}) via SafeGate escrow. Your payment is protected — funds are released to me only when you confirm delivery.\n\nPay here: ${payUrl}\n\nThanks!`
    window.location.href = `mailto:${txn.buyer_email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
  }

  // Create another → reload page
  document.getElementById('createAnotherBtn').onclick = () => {
    window.location.reload()
  }

  // Open modal
  openModal('successBackdrop')
  lucide.createIcons()
}

function copyToClipboard(text, btn) {
  navigator.clipboard.writeText(text)
    .then(() => {
      btn.classList.add('copied')
      document.getElementById('copyBtnText').textContent = 'Copied!'
      showToast('Payment link copied!')
      setTimeout(() => {
        btn.classList.remove('copied')
        document.getElementById('copyBtnText').textContent = 'Copy'
      }, 2000)
    })
    .catch(() => {
      // Fallback
      const el = document.createElement('textarea')
      el.value = text
      document.body.appendChild(el)
      el.select()
      document.execCommand('copy')
      document.body.removeChild(el)
      showToast('Payment link copied!')
    })
}

// ══════════════════════════════════════════
// SHARED LISTENERS
// ══════════════════════════════════════════
function initSharedListeners() {
  // Sidebar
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

  // Escape closes modal / sidebar
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal('successBackdrop')
      closeSidebar()
    }
  })

  // Click backdrop to close success modal
  document.getElementById('successBackdrop').addEventListener('click', (e) => {
    if (e.target === document.getElementById('successBackdrop')) closeModal('successBackdrop')
  })
}

function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open')
  document.getElementById('sidebarOverlay').classList.remove('visible')
  document.body.style.overflow = ''
}

// ══════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════
function calculateFee(amount) {
  if (!amount || amount <= 0) return 0
  if (freeTransactionsRemaining > 0) return 0
  return Math.max(amount * FEE_PERCENT, FEE_MINIMUM)
}

function formatCurrency(n) {
  const num = parseFloat(n) || 0
  return '₦' + num.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function isValidEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
}

function isValidPhone(v) {
  return /^(\+?234|0)[789]\d{9}$/.test(v.replace(/\s/g, ''))
}

function showFieldError(inputId, errId) {
  const input = document.getElementById(inputId)
  const err   = document.getElementById(errId)
  if (input) input.classList.add('error')
  if (err)   err.classList.add('visible')
}

function clearFieldError(inputId, errId) {
  const input = document.getElementById(inputId)
  const err   = document.getElementById(errId)
  if (input) input.classList.remove('error')
  if (err)   err.classList.remove('visible')
}

function showGlobalError(msg) {
  const el = document.getElementById('globalErr')
  if (!el) return
  el.textContent = msg
  el.classList.add('visible')
}

function clearGlobalError() {
  const el = document.getElementById('globalErr')
  if (!el) return
  el.textContent = ''
  el.classList.remove('visible')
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
