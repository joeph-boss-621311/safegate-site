/* ═══════════════════════════════════════════
   SAFEGATE — settings.js
   Role-aware settings page
═══════════════════════════════════════════ */

// ── SUPABASE CLIENT ──────────────────────────────────────
// IMPORTANT: Use the SAME values you put in auth.js
const supabaseClient = window.supabase.createClient(
  'https://wrhwppgboydcsljnkwtm.supabase.co', 
  'sb_publishable_bskOb6jJOZqsFEmlXkhwiw_8QVyUmhb'
)

// ── STATE ────────────────────────────────────────────────
let currentUser    = null
let currentProfile = null
let bankAccounts   = []
let selectedFile   = null
let editingBankId  = null
let resolveTimeout = null

// Nigerian banks — Paystack codes
// Banks loaded dynamically from Paystack API
let NIGERIAN_BANKS = []

// Brand colors per bank code for the logo circles
const BANK_COLORS = {
  '044': '#E95313',   // Access Bank
  '050': '#0071CE',   // Ecobank
  '070': '#005CB9',   // Fidelity
  '011': '#3D7A1A',   // First Bank
  '214': '#C4001D',   // FCMB
  '058': '#F77F00',   // GTBank
  '082': '#003087',   // Keystone
  '526': '#40196B',   // Kuda
  '50515': '#0C4CA8', // Moniepoint
  '120001': '#3AAB39',// OPay
  '999992': '#06C167',// PalmPay
  '076': '#CF142B',   // Polaris
  '101': '#002F6C',   // Providus
  '221': '#007474',   // Stanbic IBTC
  '232': '#0B6E34',   // Sterling
  '032': '#007AB8',   // Union Bank
  '033': '#E41E26',   // UBA
  '215': '#006C54',   // Unity
  '035': '#7B0EA0',   // Wema
  '057': '#C10000',   // Zenith
}

function getBankColor(code) {
  return BANK_COLORS[code] || '#5E68E6'
}

function getBankInitials(name) {
  const words = name.replace(/[()]/g, '').trim().split(/\s+/)
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[1][0]).toUpperCase()
}

async function loadBanks() {
  try {
    const { data: { session } } = await supabaseClient.auth.getSession()
    const res = await fetch('https://wrhwppgboydcsljnkwtm.supabase.co/functions/v1/get-banks', {
      headers: { 'Authorization': 'Bearer ' + (session?.access_token || '') }
    })
    const data = await res.json()
    if (data.banks && data.banks.length > 0) {
      NIGERIAN_BANKS = data.banks
      console.log('[SafeGate] Loaded ' + NIGERIAN_BANKS.length + ' banks from Paystack')
    } else {
      loadFallbackBanks()
    }
  } catch (e) {
    console.warn('[SafeGate] Bank API failed, using fallback list')
    loadFallbackBanks()
  }
}

function loadFallbackBanks() {
  NIGERIAN_BANKS = [
    { code: '044',    name: 'Access Bank' },
    { code: '050',    name: 'Ecobank Nigeria' },
    { code: '070',    name: 'Fidelity Bank' },
    { code: '011',    name: 'First Bank of Nigeria' },
    { code: '214',    name: 'First City Monument Bank (FCMB)' },
    { code: '058',    name: 'Guaranty Trust Bank (GTB)' },
    { code: '082',    name: 'Keystone Bank' },
    { code: '526',    name: 'Kuda Bank' },
    { code: '50515',  name: 'Moniepoint MFB' },
    { code: '120001', name: 'OPay Digital Services' },
    { code: '999992', name: 'PalmPay' },
    { code: '076',    name: 'Polaris Bank' },
    { code: '101',    name: 'Providus Bank' },
    { code: '221',    name: 'Stanbic IBTC Bank' },
    { code: '232',    name: 'Sterling Bank' },
    { code: '032',    name: 'Union Bank of Nigeria' },
    { code: '033',    name: 'United Bank for Africa (UBA)' },
    { code: '215',    name: 'Unity Bank' },
    { code: '035',    name: 'Wema Bank' },
    { code: '057',    name: 'Zenith Bank' },
  ]
}

// ── INIT ─────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  lucide.createIcons()
  initTheme()
  await checkAuth()
})

// ── THEME ────────────────────────────────────────────────
function initTheme() {
  const saved = localStorage.getItem('sg-theme') || 'dark'
  setTheme(saved)
  document.getElementById('themeToggle').addEventListener('click', () => {
    setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark')
  })
}
function setTheme(t) {
  document.documentElement.setAttribute('data-theme', t)
  document.getElementById('themeIconSun').style.display  = t === 'dark' ? 'none' : 'block'
  document.getElementById('themeIconMoon').style.display = t === 'dark' ? 'block' : 'none'
  localStorage.setItem('sg-theme', t)
}

// ── AUTH ─────────────────────────────────────────────────
async function checkAuth() {
  const { data: { session } } = await supabaseClient.auth.getSession()
  if (!session) { window.location.href = 'auth.html'; return }

  const { data: profile, error } = await supabaseClient
    .from('users').select('*').eq('auth_id', session.user.id).single()

  if (error || !profile) { window.location.href = 'auth.html'; return }
  if (profile.is_banned) {
    await supabaseClient.auth.signOut()
    window.location.href = 'auth.html?banned=1'
    return
  }

  currentUser    = session.user
  currentProfile = profile

  populateSidebar()
  populateUserInfo()
  buildSidebarNav()
  buildSettingsTabs()
  fillProfile()
  fillPhoneVerifySection()

  if (profile.role === 'seller') {
    await loadBanks()
    fillNinSection()
    await loadBankAccounts()
    fillNotifications()
  } else if (profile.role === 'buyer') {
    // Buyers get the same bank-accounts flow as sellers, minus NIN — a
    // refund needs somewhere to land, and right now admin has no way to ask
    // a buyer for their account details except by chasing them down manually.
    await loadBanks()
    await loadBankAccounts()
    fillNotifications()
  }

  initEventListeners()
  handleHashNavigation()
}

function populateUserInfo() {
  const initials = currentProfile.name.split(' ').map(w => w[0]).slice(0,2).join('').toUpperCase()
  const av = document.getElementById('sidebarAvatar')
  if (currentProfile.avatar_url) {
    av.innerHTML = `<img src="${currentProfile.avatar_url}" alt="avatar" class="avatar-img">`
    av.classList.add('has-photo')
  } else {
    av.textContent = initials
    av.classList.remove('has-photo')
  }
  document.getElementById('sidebarUserName').textContent = currentProfile.name.split(' ')[0]
  const roleLabel = { seller: 'Seller', buyer: 'Buyer', admin: 'Admin' }
  document.getElementById('sidebarUserRole').textContent = roleLabel[currentProfile.role] || '—'
  if (currentProfile.role === 'admin') {
    document.getElementById('sidebarAvatar').style.background = 'linear-gradient(135deg, #E5534B, #f08080)'
  }
}

function populateSidebar() {
  // Standard sidebar nav (mirrors existing dashboards)
}

function buildSidebarNav() {
  const nav = document.getElementById('sidebarNav')
  const role = currentProfile.role

  const dashLink = role === 'seller' ? 'dashboard-seller.html'
                : role === 'buyer'  ? 'dashboard-buyer.html'
                                    : 'admin.html'

  let mainItems = [
    { label: 'Dashboard', icon: 'layout-dashboard', href: dashLink },
  ]

  if (role === 'seller') {
    mainItems.push(
      { label: 'New Transaction', icon: 'plus-circle', href: 'dashboard-seller-new.html' },
      { label: 'Transactions',    icon: 'receipt',     href: 'seller-transactions.html' },
      { label: 'Earnings',        icon: 'wallet',      href: 'seller-earnings.html' },
      { label: 'Online Store',    icon: 'store',       href: 'store-manage.html', badge: 'New' },
    )
  } else if (role === 'buyer') {
    mainItems.push(
      { label: 'Explore Shop', icon: 'compass', href: '#', badge: 'Coming Soon', disabled: true },
    )
  }

  const accountItems = [
    { label: 'Settings', icon: 'settings', href: 'settings.html', active: true },
    { label: 'Support',  icon: 'life-buoy', href: 'support.html' },
  ]

  const renderItem = i => `
      <a href="${i.disabled ? '#' : i.href}" class="nav-item ${i.active ? 'active' : ''} ${i.disabled ? 'nav-item-disabled' : ''}" data-tooltip="${i.label}"${i.disabled ? ' onclick="return false"' : ''}>
        <span class="nav-icon"><i data-lucide="${i.icon}" width="18" height="18"></i></span>
        <span class="nav-label">${i.label}</span>
        ${i.badge ? `<span class="nav-badge ${i.disabled ? 'nav-badge-soon' : 'nav-badge-new'}">${i.badge}</span>` : ''}
        ${i.active ? '<span class="nav-active-bar"></span>' : ''}
      </a>`

  nav.innerHTML = `
    <div class="nav-section-label">Main</div>
    ${mainItems.map(renderItem).join('')}
    <div class="nav-section-label" style="margin-top:16px">Account</div>
    ${accountItems.map(renderItem).join('')}
  `
  lucide.createIcons()
}

function buildSettingsTabs() {
  const tabs = document.getElementById('settingsTabs')
  const role = currentProfile.role

  let tabList = [
    { id: 'profile', label: 'Profile', icon: 'user' },
  ]

  const bankSub  = document.getElementById('bankSectionSub')
  const bankHint = document.getElementById('bankHint')

  if (role === 'seller') {
    const ninStatus = currentProfile.nin_status || 'unverified'
    const showWarn = ninStatus === 'unverified' || ninStatus === 'rejected'
    tabList.push({ id: 'identity', label: 'Identity', icon: 'badge-check', warn: showWarn })
    tabList.push({ id: 'bank',     label: 'Bank Accounts', icon: 'banknote' })
    tabList.push({ id: 'notifications', label: 'Notifications', icon: 'bell' })
    if (bankSub) bankSub.textContent = 'Where your funds get released after delivery is confirmed'
    if (bankHint) bankHint.innerHTML = '<i data-lucide="info" width="13" height="13"></i> You can add up to 2 bank accounts. The default account is where SafeGate releases funds.'
  } else if (role === 'buyer') {
    tabList.push({ id: 'bank', label: 'Bank Accounts', icon: 'banknote' })
    tabList.push({ id: 'notifications', label: 'Notifications', icon: 'bell' })
    if (bankSub) bankSub.textContent = "Add an account so SafeGate can refund you quickly if a dispute is resolved in your favor — optional, but it's a good idea"
    if (bankHint) bankHint.innerHTML = '<i data-lucide="info" width="13" height="13"></i> You can add up to 2 bank accounts. This is only ever used to send you a refund.'
  }

  tabs.innerHTML = tabList.map((t, i) => `
    <button class="settings-tab ${i === 0 ? 'active' : ''}" data-section="sec-${t.id}">
      <i data-lucide="${t.icon}" width="16" height="16"></i>
      <span>${t.label}</span>
      ${t.warn ? '<span class="tab-warn" title="Action required"></span>' : ''}
    </button>
  `).join('')

  lucide.createIcons()
}

// ══════════════════════════════════════════
// PROFILE SECTION
// ══════════════════════════════════════════
function fillProfile() {
  document.getElementById('profileName').value  = currentProfile.name || ''
  document.getElementById('profileEmail').value = currentProfile.email || ''
  document.getElementById('profilePhone').value = currentProfile.phone || ''
  // Delivery address is for buyers only (it is where they receive orders); sellers and admins do not need it
  const dc = document.getElementById('deliveryCard')
  if (dc) dc.style.display = currentProfile.role === 'buyer' ? '' : 'none'
  if (currentProfile.role === 'buyer') fillAddress()
}

// ── Delivery address (stored as one private JSON field on the user's own row) ──
const NG_STATES = ['Abia','Adamawa','Akwa Ibom','Anambra','Bauchi','Bayelsa','Benue','Borno','Cross River','Delta','Ebonyi','Edo','Ekiti','Enugu','FCT Abuja','Gombe','Imo','Jigawa','Kaduna','Kano','Katsina','Kebbi','Kogi','Kwara','Lagos','Nasarawa','Niger','Ogun','Ondo','Osun','Oyo','Plateau','Rivers','Sokoto','Taraba','Yobe','Zamfara']
function fillAddress() {
  const sel = document.getElementById('addrState')
  if (sel && sel.options.length <= 1) NG_STATES.forEach(s => sel.add(new Option(s, s)))
  const a = currentProfile.delivery_address || {}
  const set = (id, v) => { const e = document.getElementById(id); if (e) e.value = v || '' }
  set('addrReceiver', a.receiver || currentProfile.name); set('addrPhone', a.phone || currentProfile.phone)
  set('addrLine1', a.line1); set('addrLandmark', a.landmark); set('addrCity', a.city); set('addrState', a.state); set('addrNote', a.note)
}

async function saveAddress() {
  const g = (id) => document.getElementById(id).value.replace(/\s+/g, ' ').trim()
  const addr = { receiver: g('addrReceiver'), phone: g('addrPhone'), line1: g('addrLine1'), landmark: g('addrLandmark'), city: g('addrCity'), state: g('addrState'), note: g('addrNote') }
  if (addr.receiver.length < 2) return showToast("Enter the receiver's name", true)
  if (!/^[+]?[0-9 ()-]{7,16}$/.test(addr.phone)) return showToast("Enter a valid phone number for the receiver", true)
  if (addr.line1.length < 5) return showToast('Enter the street address', true)
  if (!addr.city) return showToast('Enter your city or area', true)
  if (!addr.state) return showToast('Select your state', true)
  Object.keys(addr).forEach(k => !addr[k] && delete addr[k])

  const btn = document.getElementById('saveAddressBtn')
  btn.classList.add('loading'); btn.disabled = true
  const { error } = await supabaseClient.from('users').update({ delivery_address: addr }).eq('id', currentProfile.id)
  btn.classList.remove('loading'); btn.disabled = false
  if (error) { console.error('address save', error); return showToast('Failed to save address', true) }
  currentProfile.delivery_address = addr
  showToast('Delivery address saved!')
}

async function saveProfile() {
  const name  = document.getElementById('profileName').value.trim()
  const phone = document.getElementById('profilePhone').value.trim()

  if (!name || name.length < 2) return showToast('Name is required', true)
  if (phone && !/^(\+234|0)\d{10}$/.test(phone)) return showToast('Invalid Nigerian phone number', true)

  const btn = document.getElementById('saveProfileBtn')
  btn.classList.add('loading'); btn.disabled = true

  const { error } = await supabaseClient
    .from('users')
    .update({ name, phone })
    .eq('id', currentProfile.id)

  btn.classList.remove('loading'); btn.disabled = false

  if (error) return showToast('Failed to save', true)

  currentProfile.name = name
  currentProfile.phone = phone
  populateUserInfo()
  showToast('Profile updated!')
}

// ══════════════════════════════════════════
// PHONE VERIFICATION
// ══════════════════════════════════════════
// Confirms currentProfile.phone is real, via Sendchamp WhatsApp OTP. The
// WhatsApp bot (planned) will trust an incoming WhatsApp number as
// belonging to this account only if it's been through this flow — an
// unverified, self-typed phone number can't safely gate real account
// actions.
function fillPhoneVerifySection() {
  const verifiedDisplay = document.getElementById('phoneVerifiedDisplay')
  const unverifiedState = document.getElementById('phoneUnverifiedState')
  const otpEntryState   = document.getElementById('phoneOtpEntryState')

  if (currentProfile.is_phone_verified) {
    verifiedDisplay.style.display = 'flex'
    unverifiedState.style.display = 'none'
    otpEntryState.style.display   = 'none'
    document.getElementById('phoneVerifiedNumber').textContent = currentProfile.phone || ''
  } else {
    verifiedDisplay.style.display = 'none'
    unverifiedState.style.display = 'block'
    otpEntryState.style.display   = 'none'
  }
  lucide.createIcons()
}

async function sendPhoneOtp() {
  if (!currentProfile.phone) return showToast('Add a phone number to your profile first', true)

  const btn = document.getElementById('sendPhoneOtpBtn')
  btn.classList.add('loading'); btn.disabled = true

  const { data, error } = await supabaseClient.functions.invoke('send-phone-otp')

  btn.classList.remove('loading'); btn.disabled = false

  if (error || data?.error) {
    return showToast(data?.error || 'Failed to send code', true)
  }

  if (data.status === 'already_verified') {
    currentProfile.is_phone_verified = true
    fillPhoneVerifySection()
    return
  }

  document.getElementById('phoneUnverifiedState').style.display = 'none'
  document.getElementById('phoneOtpEntryState').style.display   = 'block'
  document.getElementById('phoneOtpCode').value = ''
  showToast('Code sent! Check your WhatsApp.')
}

async function confirmPhoneOtp() {
  const code = document.getElementById('phoneOtpCode').value.trim()
  const errEl = document.getElementById('phoneOtpError')
  if (!code) return showToast('Enter the code you received', true)

  const btn = document.getElementById('confirmPhoneOtpBtn')
  btn.classList.add('loading'); btn.disabled = true

  const { data, error } = await supabaseClient.functions.invoke('verify-phone-otp', {
    body: { code },
  })

  btn.classList.remove('loading'); btn.disabled = false

  if (error || data?.error) {
    errEl.textContent = data?.error || 'Something went wrong. Please try again.'
    return
  }

  if (data.status === 'invalid') {
    errEl.textContent = data.message || 'Invalid or expired code. Try resending.'
    return
  }

  // status === 'verified' or 'already_verified'
  currentProfile.is_phone_verified = true
  fillPhoneVerifySection()
  showToast('Phone number verified!')
}

async function savePassword() {
  const oldPwd = document.getElementById('oldPassword').value
  const newPwd = document.getElementById('newPassword').value
  const conf   = document.getElementById('confirmPassword').value

  if (!oldPwd || !newPwd) return showToast('All fields required', true)
  if (newPwd.length < 8)   return showToast('New password must be 8+ characters', true)
  if (newPwd !== conf)     return showToast('Passwords do not match', true)

  const btn = document.getElementById('savePasswordBtn')
  btn.classList.add('loading'); btn.disabled = true

  // Verify old password by re-authenticating
  const { error: authErr } = await supabaseClient.auth.signInWithPassword({
    email: currentProfile.email,
    password: oldPwd,
  })

  if (authErr) {
    btn.classList.remove('loading'); btn.disabled = false
    return showToast('Current password is incorrect', true)
  }

  // Update to new password
  const { error: updErr } = await supabaseClient.auth.updateUser({ password: newPwd })

  btn.classList.remove('loading'); btn.disabled = false

  if (updErr) return showToast('Failed to update password', true)

  document.getElementById('oldPassword').value = ''
  document.getElementById('newPassword').value = ''
  document.getElementById('confirmPassword').value = ''
  showToast('Password updated successfully!')
}

// ══════════════════════════════════════════
// IDENTITY VERIFICATION SECTION
// ══════════════════════════════════════════
function fillNinSection() {
  const status = currentProfile.nin_status || 'unverified'
  const banner = document.getElementById('ninStatusBanner')

  // Hide all state cards first
  document.getElementById('ninFormCard').style.display = 'none'
  document.getElementById('ninPendingCard').style.display = 'none'
  document.getElementById('ninVerifiedCard').style.display = 'none'

  if (status === 'unverified') {
    banner.className = 'status-banner amber'
    banner.innerHTML = `
      <i data-lucide="alert-triangle" width="18" height="18"></i>
      <div>
        <strong>Verification required</strong>
        Submit your NIN to start creating transactions. SafeGate verifies every seller for buyer protection.
      </div>
    `
    document.getElementById('ninFormCard').style.display = 'block'
  }
  else if (status === 'rejected') {
    banner.className = 'status-banner red'
    banner.innerHTML = `
      <i data-lucide="x-circle" width="18" height="18"></i>
      <div>
        <strong>Submission rejected</strong>
        ${escHtml(currentProfile.nin_rejection_reason || 'Please review and resubmit your details.')}
      </div>
    `
    // Pre-fill form with old data
    document.getElementById('ninFullName').value = currentProfile.nin_full_name || ''
    document.getElementById('ninDob').value = currentProfile.nin_dob || ''
    document.getElementById('ninFormCard').style.display = 'block'
  }
  else if (status === 'pending') {
    banner.className = 'status-banner amber'
    banner.innerHTML = `
      <i data-lucide="clock" width="18" height="18"></i>
      <div>
        <strong>Under review</strong>
        Your submission is being reviewed. You'll get an email update within 24 hours.
      </div>
    `
    document.getElementById('pendingName').textContent      = currentProfile.nin_full_name || '—'
    document.getElementById('pendingNin').textContent       = maskNin(currentProfile.nin_number)
    document.getElementById('pendingDob').textContent       = currentProfile.nin_dob ? formatDate(currentProfile.nin_dob) : '—'
    document.getElementById('pendingSubmitted').textContent = currentProfile.nin_submitted_at ? formatDateTime(currentProfile.nin_submitted_at) : '—'
    document.getElementById('ninPendingCard').style.display = 'block'
  }
  else if (status === 'verified') {
    banner.className = 'status-banner green'
    banner.innerHTML = `
      <i data-lucide="badge-check" width="18" height="18"></i>
      <div>
        <strong>You're verified</strong>
        Your identity has been confirmed by SafeGate. You can create transactions and receive payments.
      </div>
    `
    document.getElementById('verifiedName').textContent = currentProfile.nin_full_name || '—'
    document.getElementById('verifiedNin').textContent  = maskNin(currentProfile.nin_number)
    document.getElementById('verifiedDate').textContent = currentProfile.nin_verified_at ? formatDate(currentProfile.nin_verified_at) : '—'
    document.getElementById('ninVerifiedCard').style.display = 'block'
  }

  lucide.createIcons()
}

function maskNin(nin) {
  if (!nin) return '—'
  if (nin.length <= 4) return '*'.repeat(nin.length)
  return '*'.repeat(nin.length - 4) + nin.slice(-4)
}

async function submitNin() {
  const fullName = document.getElementById('ninFullName').value.trim()
  const ninNumber = document.getElementById('ninNumber').value.trim().toUpperCase()
  const dob = document.getElementById('ninDob').value

  if (!fullName || fullName.length < 3) return showToast('Enter your full name', true)
  if (!ninNumber) return showToast('NIN is required', true)

  // Validate NIN: either 11 digits or 16 chars
  const isRegularNin = /^\d{11}$/.test(ninNumber)
  const isVNin = /^[A-Z0-9]{16}$/.test(ninNumber)
  if (!isRegularNin && !isVNin) {
    return showToast('NIN must be 11 digits or 16-char vNIN', true)
  }

  if (!dob) return showToast('Date of birth is required', true)
  if (!selectedFile) return showToast('Upload your NIN document', true)

  const btn = document.getElementById('submitNinBtn')
  btn.classList.add('loading'); btn.disabled = true

  try {
    // Upload file to Supabase Storage
    const ext = selectedFile.name.split('.').pop().toLowerCase()
    const filePath = `${currentUser.id}/nin-${Date.now()}.${ext}`

    const { error: upErr } = await supabaseClient.storage
      .from('nin-documents')
      .upload(filePath, selectedFile, {
        cacheControl: '3600',
        upsert: false,
      })

    if (upErr) throw upErr

    // Update user record
    const { error: updErr } = await supabaseClient
      .from('users')
      .update({
        nin_status: 'pending',
        nin_number: ninNumber,
        nin_full_name: fullName,
        nin_dob: dob,
        nin_document_url: filePath,
        nin_submitted_at: new Date().toISOString(),
        nin_rejection_reason: null,
      })
      .eq('id', currentProfile.id)

    if (updErr) throw updErr

    // Refresh profile and re-render
    const { data: refreshed } = await supabaseClient
      .from('users').select('*').eq('id', currentProfile.id).single()
    currentProfile = refreshed

    btn.classList.remove('loading'); btn.disabled = false
    showToast('Submitted! Admin will review within 24 hours.')
    selectedFile = null
    fillNinSection()
    buildSettingsTabs() // Re-render tabs to remove warn dot
    bindTabHandlers()
  } catch (err) {
    btn.classList.remove('loading'); btn.disabled = false
    console.error('NIN submit error:', err)
    showToast('Submission failed: ' + (err.message || 'Try again'), true)
  }
}

// ── Upload zone ──
function initUploadZone() {
  const zone    = document.getElementById('uploadZone')
  const input   = document.getElementById('ninFile')
  const empty   = document.getElementById('uploadEmpty')
  const preview = document.getElementById('uploadPreview')
  const remove  = document.getElementById('uploadRemove')

  if (!zone) return

  zone.addEventListener('click', e => {
    if (e.target.closest('.upload-remove')) return
    input.click()
  })
  input.addEventListener('change', e => handleFile(e.target.files[0]))

  zone.addEventListener('dragover', e => {
    e.preventDefault()
    zone.classList.add('dragover')
  })
  zone.addEventListener('dragleave', () => zone.classList.remove('dragover'))
  zone.addEventListener('drop', e => {
    e.preventDefault()
    zone.classList.remove('dragover')
    if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0])
  })

  remove.addEventListener('click', () => {
    selectedFile = null
    input.value = ''
    empty.style.display = 'flex'
    preview.style.display = 'none'
  })

  function handleFile(file) {
    if (!file) return
    if (file.size > 5 * 1024 * 1024) return showToast('File too large (max 5MB)', true)
    const okTypes = ['image/jpeg', 'image/png', 'image/jpg', 'application/pdf']
    if (!okTypes.includes(file.type)) return showToast('Only JPG, PNG, or PDF allowed', true)

    selectedFile = file
    document.getElementById('uploadFileName').textContent = file.name
    document.getElementById('uploadFileSize').textContent = formatFileSize(file.size)
    empty.style.display = 'none'
    preview.style.display = 'flex'
    lucide.createIcons()
  }
}

function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024*1024) return (bytes/1024).toFixed(1) + ' KB'
  return (bytes/(1024*1024)).toFixed(1) + ' MB'
}

// ══════════════════════════════════════════
// BANK ACCOUNTS SECTION
// ══════════════════════════════════════════
async function loadBankAccounts() {
  const { data, error } = await supabaseClient
    .from('bank_accounts')
    .select('*')
    .eq('user_id', currentProfile.id)
    .order('is_default', { ascending: false })

  if (error) {
    console.error('Bank load error:', error)
    bankAccounts = []
  } else {
    bankAccounts = data || []
  }

  renderBankAccounts()
}

function renderBankAccounts() {
  const list = document.getElementById('bankAccountsList')
  const addBtn = document.getElementById('addAccountBtn')

  if (bankAccounts.length === 0) {
    const emptySub = currentProfile.role === 'buyer'
      ? "Add your account so there's somewhere to send a refund, if you ever need one"
      : 'Add your account to receive funds when buyers confirm delivery'
    list.innerHTML = `
      <div class="bank-empty">
        <i data-lucide="banknote" width="36" height="36"></i>
        <h4>No bank accounts yet</h4>
        <p>${emptySub}</p>
      </div>
    `
  } else {
    list.innerHTML = bankAccounts.map(b => `
      <div class="bank-account-card ${b.is_default ? 'default' : ''}">
        <div class="bank-icon">
          <i data-lucide="building-2" width="20" height="20"></i>
        </div>
        <div class="bank-info">
          <div class="bank-name">
            ${escHtml(b.bank_name)}
            ${b.is_default ? '<span class="bank-default-tag">Default</span>' : ''}
          </div>
          <div class="bank-number">${escHtml(b.account_number)}</div>
          <div class="bank-account-name">${escHtml(b.account_name)}</div>
        </div>
        <div class="bank-actions">
          ${!b.is_default ? `<button class="bank-action set-default" title="Set as default" onclick="setDefaultBank('${b.id}')"><i data-lucide="star" width="14" height="14"></i></button>` : ''}
          <button class="bank-action danger" title="Delete" onclick="confirmDeleteBank('${b.id}')"><i data-lucide="trash-2" width="14" height="14"></i></button>
        </div>
      </div>
    `).join('')
  }

  // Disable add button if at max
  if (bankAccounts.length >= 2) {
    addBtn.disabled = true
    document.getElementById('bankHint').innerHTML = `
      <i data-lucide="info" width="13" height="13"></i>
      You've reached the maximum of 2 bank accounts. Delete one to add another.
    `
  } else {
    addBtn.disabled = false
  }

  lucide.createIcons()
}

function openBankModal() {
  if (bankAccounts.length >= 2) {
    return showToast('Maximum 2 bank accounts allowed', true)
  }

  editingBankId = null
  document.getElementById('bankModalTitle').textContent = 'Add Bank Account'
  const toggleDesc = document.getElementById('defaultToggleDesc')
  if (toggleDesc) {
    toggleDesc.textContent = currentProfile.role === 'buyer'
      ? 'A refund would be sent here, if one is ever needed'
      : 'Funds from buyers will be released here'
  }
  document.getElementById('bankSelect').innerHTML = `
    <option value="">Select your bank...</option>
    ${NIGERIAN_BANKS.map(b => `<option value="${b.code}" data-name="${b.name}">${b.name}</option>`).join('')}
  `
  document.getElementById('accountNumberInput').value = ''
  document.getElementById('accountNameHidden').value = ''
  document.getElementById('setDefaultCheck').checked = bankAccounts.length === 0
  document.getElementById('bankModalSave').disabled = true
  document.getElementById('accountResolveHint').textContent = 'Enter your 10-digit account number'
  document.getElementById('accountResolveHint').style.color = ''
  const counter = document.getElementById('acctCharCount')
  if (counter) { counter.textContent = '0/10'; counter.classList.remove('complete') }
  setAccountNameDisplay('', false)
  setVerifyIcon('')
  initBankPicker()

  openModal('bankModalBackdrop')
}

// ── BANK PICKER ──────────────────────────────────────────

function initBankPicker() {
  const picker   = document.getElementById('bankPicker')
  const trigger  = document.getElementById('bankPickerTrigger')
  const dropdown = document.getElementById('bankPickerDropdown')
  const search   = document.getElementById('bankSearchInput')
  const list     = document.getElementById('bankPickerList')

  picker.classList.remove('open', 'has-value')
  document.getElementById('bankPickerPlaceholder').style.display = ''
  document.getElementById('bankPickerSelected').style.display = 'none'

  renderBankList(NIGERIAN_BANKS)

  trigger.onclick = (e) => {
    e.stopPropagation()
    const isOpen = picker.classList.contains('open')
    closeAllPickers()
    if (!isOpen) {
      picker.classList.add('open')
      search.value = ''
      renderBankList(NIGERIAN_BANKS)
      setTimeout(() => search.focus(), 60)
    }
  }

  search.oninput = () => {
    const q = search.value.trim().toLowerCase()
    renderBankList(q ? NIGERIAN_BANKS.filter(b => b.name.toLowerCase().includes(q)) : NIGERIAN_BANKS)
  }

  search.onkeydown = (e) => { if (e.key === 'Escape') closeAllPickers() }

  document.removeEventListener('click', closeAllPickers)
  document.addEventListener('click', closeAllPickers)
}

function closeAllPickers() {
  document.querySelectorAll('.bank-picker.open').forEach(p => p.classList.remove('open'))
}

function renderBankList(banks) {
  const list = document.getElementById('bankPickerList')
  const currentCode = document.getElementById('bankSelect').value
  if (banks.length === 0) {
    list.innerHTML = '<div style="padding:16px;text-align:center;font-size:0.82rem;color:var(--text-muted)">No banks found</div>'
    return
  }
  list.innerHTML = banks.map(b => `
    <div class="bank-option ${b.code === currentCode ? 'selected' : ''}" onclick="selectBank('${b.code}','${b.name.replace(/'/g,"\\'")}')">
      <div class="bank-logo-circle lg" style="background:${getBankColor(b.code)}">${getBankInitials(b.name)}</div>
      <span class="bank-option-name">${b.name}</span>
      <i data-lucide="check" width="14" height="14" class="bank-option-check"></i>
    </div>
  `).join('')
  lucide.createIcons({ nodes: [list] })
}

function selectBank(code, name) {
  const bankSelect = document.getElementById('bankSelect')
  bankSelect.value = code

  const picker = document.getElementById('bankPicker')
  picker.classList.add('has-value')
  picker.classList.remove('open')

  const logo = document.getElementById('pickerBankLogo')
  logo.textContent = getBankInitials(name)
  logo.style.background = getBankColor(code)

  document.getElementById('pickerBankName').textContent = name
  document.getElementById('bankPickerPlaceholder').style.display = 'none'
  document.getElementById('bankPickerSelected').style.display = 'flex'

  // Reset account fields when bank changes
  document.getElementById('accountNameHidden').value = ''
  document.getElementById('bankModalSave').disabled = true
  setAccountNameDisplay('', false)
  setVerifyIcon('')

  const num = document.getElementById('accountNumberInput').value.trim()
  if (/^\d{10}$/.test(num)) resolveAccount()
}

function setAccountNameDisplay(name, verified) {
  const wrap = document.getElementById('accountNameDisplay')
  const ph   = document.getElementById('accountNamePlaceholder')
  const val  = document.getElementById('accountNameValue')
  const badge= document.getElementById('accountNameBadge')
  if (name) {
    ph.style.display    = 'none'
    val.style.display   = 'inline'
    val.textContent     = name
    badge.style.display = verified ? 'flex' : 'none'
    wrap.classList.toggle('verified', verified)
  } else {
    ph.style.display    = ''
    val.style.display   = 'none'
    badge.style.display = 'none'
    wrap.classList.remove('verified')
  }
}

function setVerifyIcon(state) {
  const icon = document.getElementById('accountVerifyIcon')
  icon.className = 'account-verify-icon'
  icon.innerHTML = ''
  if (state === 'loading') {
    icon.classList.add('spinning')
  } else if (state === 'ok') {
    icon.classList.add('verified')
    icon.innerHTML = '<i data-lucide="check-circle" width="18" height="18"></i>'
    lucide.createIcons({ nodes: [icon] })
  } else if (state === 'error') {
    icon.style.color = 'var(--danger-red)'
    icon.innerHTML = '<i data-lucide="x-circle" width="18" height="18"></i>'
    lucide.createIcons({ nodes: [icon] })
  }
}

async function resolveAccount() {
  const number = document.getElementById('accountNumberInput').value.trim()
  const code = document.getElementById('bankSelect').value
  const hint = document.getElementById('accountResolveHint')
  const saveBtn = document.getElementById('bankModalSave')

  saveBtn.disabled = true
  document.getElementById('accountNameHidden').value = ''
  setAccountNameDisplay('', false)

  if (!code) {
    hint.textContent = 'Select a bank first'
    hint.style.color = 'var(--amber)'
    setVerifyIcon('')
    return
  }
  if (!/^\d{10}$/.test(number)) {
    hint.textContent = 'Enter a 10-digit account number'
    hint.style.color = ''
    setVerifyIcon('')
    return
  }

  hint.textContent = 'Verifying with Paystack…'
  hint.style.color = 'var(--blue)'
  setVerifyIcon('loading')

  try {
    const { data: { session } } = await supabaseClient.auth.getSession()
    const supabaseUrl = supabaseClient.supabaseUrl
    const res = await fetch(`${supabaseUrl}/functions/v1/resolve-account`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ account_number: number, bank_code: code }),
    })

    const data = await res.json()

    if (!data.success) {
      hint.textContent = data.error || 'Could not resolve. Check details.'
      hint.style.color = 'var(--danger-red)'
      setVerifyIcon('error')
      return
    }

    document.getElementById('accountNameHidden').value = data.account_name
    setAccountNameDisplay(data.account_name, true)
    hint.textContent = 'Account verified'
    hint.style.color = 'var(--success)'
    setVerifyIcon('ok')
    saveBtn.disabled = false
  } catch (err) {
    console.error('Resolve error:', err)
    hint.textContent = 'Verification failed. Try again.'
    hint.style.color = 'var(--danger-red)'
    setVerifyIcon('error')
  }
}

async function saveBank() {
  const code = document.getElementById('bankSelect').value
  const bankName = document.getElementById('bankSelect').selectedOptions[0]?.dataset.name
  const number = document.getElementById('accountNumberInput').value.trim()
  const accountName = document.getElementById('accountNameHidden').value.trim()
  const isDefault = document.getElementById('setDefaultCheck').checked

  if (!code || !number || !accountName) return showToast('Complete all fields', true)

  const btn = document.getElementById('bankModalSave')
  btn.classList.add('loading'); btn.disabled = true

  // If this is the first account, force it to be default
  const finalDefault = bankAccounts.length === 0 ? true : isDefault

  const { error } = await supabaseClient
    .from('bank_accounts')
    .insert({
      user_id: currentProfile.id,
      bank_name: bankName,
      bank_code: code,
      account_number: number,
      account_name: accountName,
      is_default: finalDefault,
    })

  btn.classList.remove('loading'); btn.disabled = false

  if (error) {
    if (error.code === '23505') return showToast('This account is already added', true)
    return showToast('Failed: ' + error.message, true)
  }

  closeModal('bankModalBackdrop')
  showToast('Bank account added!')
  await loadBankAccounts()
}

async function setDefaultBank(id) {
  const { error } = await supabaseClient
    .from('bank_accounts')
    .update({ is_default: true })
    .eq('id', id)

  if (error) return showToast('Failed', true)
  showToast('Default account updated')
  await loadBankAccounts()
}

function confirmDeleteBank(id) {
  const bank = bankAccounts.find(b => b.id === id)
  if (!bank) return

  if (bank.is_default && bankAccounts.length > 1) {
    return showToast('Set another account as default first', true)
  }

  document.getElementById('confirmTitle').textContent = 'Delete Bank Account?'
  document.getElementById('confirmMsg').textContent = `Remove ${bank.bank_name} (${bank.account_number})? This cannot be undone.`
  document.getElementById('confirmYes').onclick = () => deleteBank(id)
  openModal('confirmBackdrop')
}

async function deleteBank(id) {
  const btn = document.getElementById('confirmYes')
  btn.classList.add('loading'); btn.disabled = true

  const { error } = await supabaseClient.from('bank_accounts').delete().eq('id', id)

  btn.classList.remove('loading'); btn.disabled = false

  if (error) return showToast('Failed', true)
  closeModal('confirmBackdrop')
  showToast('Account removed')
  await loadBankAccounts()
}

// ══════════════════════════════════════════
// NOTIFICATIONS
// ══════════════════════════════════════════
function fillNotifications() {
  const role = currentProfile.role
  const prefs = currentProfile.notification_preferences || {}
  const list = document.getElementById('notifList')

  const sellerNotifs = [
    { key: 'transaction_created',   label: 'Transaction Created',  desc: 'When you create a new transaction',                     icon: 'plus-circle' },
    { key: 'payment_confirmed',     label: 'Payment Received',     desc: 'Buyer pays via Paystack — funds in escrow',             icon: 'credit-card' },
    { key: 'item_shipped',          label: 'Buyer Confirms Delivery', desc: 'Buyer confirms they got the item',                  icon: 'package-check' },
    { key: 'delivery_confirmed',    label: 'Funds Released',       desc: 'Admin releases funds to your bank',                     icon: 'banknote' },
    { key: 'dispute_raised',        label: 'Dispute Raised',       desc: 'Buyer files a dispute on your transaction',             icon: 'alert-triangle' },
    { key: 'dispute_resolved',      label: 'Dispute Resolved',     desc: 'Admin resolves a dispute affecting you',                icon: 'gavel' },
    { key: 'transaction_frozen',    label: 'Transaction Frozen',   desc: 'Admin pauses a transaction',                            icon: 'pause-circle' },
  ]

  const buyerNotifs = [
    { key: 'payment_confirmed',  label: 'Payment Confirmed', desc: 'Your payment goes into escrow safely',          icon: 'shield-check' },
    { key: 'item_shipped',       label: 'Item Shipped',      desc: 'Seller marks your item as shipped',             icon: 'truck' },
    { key: 'dispute_resolved',   label: 'Dispute Resolved',  desc: 'Admin makes a decision on your dispute',        icon: 'gavel' },
    { key: 'transaction_frozen', label: 'Transaction Frozen', desc: 'Admin pauses your transaction',                icon: 'pause-circle' },
  ]

  const items = role === 'seller' ? sellerNotifs : buyerNotifs

  list.innerHTML = items.map(n => {
    const enabled = prefs[n.key] !== false
    return `
      <div class="notif-row">
        <div class="notif-icon-circle">
          <i data-lucide="${n.icon}" width="16" height="16"></i>
        </div>
        <div class="notif-text">
          <div class="notif-title">${n.label}</div>
          <div class="notif-desc">${n.desc}</div>
        </div>
        <label class="toggle-switch">
          <input type="checkbox" data-pref="${n.key}" ${enabled ? 'checked' : ''}/>
          <span class="toggle-slider"></span>
        </label>
      </div>
    `
  }).join('')

  lucide.createIcons()
}

async function saveNotifications() {
  const checkboxes = document.querySelectorAll('input[data-pref]')
  const prefs = {}
  checkboxes.forEach(cb => { prefs[cb.dataset.pref] = cb.checked })

  const btn = document.getElementById('saveNotifBtn')
  btn.classList.add('loading'); btn.disabled = true

  const { error } = await supabaseClient
    .from('users')
    .update({ notification_preferences: prefs })
    .eq('id', currentProfile.id)

  btn.classList.remove('loading'); btn.disabled = false

  if (error) return showToast('Failed to save', true)

  currentProfile.notification_preferences = prefs
  showToast('Preferences saved!')
}

// ══════════════════════════════════════════
// EVENT LISTENERS
// ══════════════════════════════════════════
function initEventListeners() {
  // Sidebar toggle (mobile)
  document.getElementById('menuToggle')?.addEventListener('click', () => {
    document.getElementById('sidebar').classList.add('open')
    document.getElementById('sidebarOverlay').classList.add('visible')
    document.body.style.overflow = 'hidden'
  })
  document.getElementById('sidebarOverlay')?.addEventListener('click', () => {
    document.getElementById('sidebar').classList.remove('open')
    document.getElementById('sidebarOverlay').classList.remove('visible')
    document.body.style.overflow = ''
  })

  // Logout
  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await supabaseClient.auth.signOut()
    window.location.href = 'auth.html'
  })

  // Tab switching
  bindTabHandlers()

  // Profile
  document.getElementById('saveProfileBtn').addEventListener('click', saveProfile)
  document.getElementById('saveAddressBtn').addEventListener('click', saveAddress)
  document.getElementById('savePasswordBtn').addEventListener('click', savePassword)

  document.getElementById('sendPhoneOtpBtn').addEventListener('click', sendPhoneOtp)
  document.getElementById('resendPhoneOtpBtn').addEventListener('click', sendPhoneOtp)
  document.getElementById('confirmPhoneOtpBtn').addEventListener('click', confirmPhoneOtp)

  // NIN
  initUploadZone()
  document.getElementById('submitNinBtn')?.addEventListener('click', submitNin)

  // Bank
  document.getElementById('addAccountBtn')?.addEventListener('click', openBankModal)
  document.getElementById('bankModalClose')?.addEventListener('click', () => closeModal('bankModalBackdrop'))
  document.getElementById('bankModalCancel')?.addEventListener('click', () => closeModal('bankModalBackdrop'))
  document.getElementById('bankModalSave')?.addEventListener('click', saveBank)

  // Auto-resolve account name
  document.getElementById('bankSelect')?.addEventListener('change', () => {
    if (resolveTimeout) clearTimeout(resolveTimeout)
    resolveTimeout = setTimeout(resolveAccount, 300)
  })
  document.getElementById('accountNumberInput')?.addEventListener('input', e => {
    e.target.value = e.target.value.replace(/\D/g, '').slice(0, 10)
    const len = e.target.value.length
    const counter = document.getElementById('acctCharCount')
    if (counter) {
      counter.textContent = len + '/10'
      counter.classList.toggle('complete', len === 10)
    }
    if (resolveTimeout) clearTimeout(resolveTimeout)
    if (len === 10) {
      resolveTimeout = setTimeout(resolveAccount, 400)
    } else {
      document.getElementById('accountNameHidden').value = ''
      setAccountNameDisplay('', false)
      setVerifyIcon('')
      document.getElementById('bankModalSave').disabled = true
    }
  })

  // Notifications
  document.getElementById('saveNotifBtn')?.addEventListener('click', saveNotifications);

  // Backdrops
  ['bankModalBackdrop', 'confirmBackdrop'].forEach(id => {
    document.getElementById(id)?.addEventListener('click', e => {
      if (e.target === document.getElementById(id)) closeModal(id)
    })
  })

  // Escape closes modals
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeModal('bankModalBackdrop')
      closeModal('confirmBackdrop')
    }
  })

  // Phone input cleanup
  document.getElementById('profilePhone')?.addEventListener('input', e => {
    e.target.value = e.target.value.replace(/[^\d+]/g, '')
  })

  // NIN input cleanup
  document.getElementById('ninNumber')?.addEventListener('input', e => {
    e.target.value = e.target.value.replace(/[^A-Z0-9]/gi, '').toUpperCase()
  })
}

function bindTabHandlers() {
  document.querySelectorAll('.settings-tab').forEach(tab => {
    tab.onclick = () => {
      const sec = tab.dataset.section
      document.querySelectorAll('.settings-tab').forEach(t => t.classList.remove('active'))
      tab.classList.add('active')
      document.querySelectorAll('.settings-section').forEach(s => s.classList.remove('active'))
      document.getElementById(sec)?.classList.add('active')
      // Update URL hash
      const hash = sec.replace('sec-', '')
      history.replaceState(null, '', `#${hash}`)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  })
}

function handleHashNavigation() {
  const hash = window.location.hash.replace('#', '')
  if (!hash) return
  const tab = document.querySelector(`.settings-tab[data-section="sec-${hash}"]`)
  if (tab) tab.click()
}

// ══════════════════════════════════════════
// UTILITIES
// ══════════════════════════════════════════
function formatDate(s) {
  if (!s) return '—'
  return new Date(s).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })
}

function formatDateTime(s) {
  if (!s) return '—'
  return new Date(s).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: 'numeric' })
}

function escHtml(s) {
  if (!s) return ''
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;')
}

function openModal(id) {
  const el = document.getElementById(id)
  el.setAttribute('aria-hidden', 'false')
  el.classList.add('visible')
  document.body.style.overflow = 'hidden'
}

function closeModal(id) {
  const el = document.getElementById(id)
  if (!el) return
  el.setAttribute('aria-hidden', 'true')
  el.classList.remove('visible')
  document.body.style.overflow = ''
}

function showToast(msg, isError) {
  const toast = document.getElementById('toast')
  document.getElementById('toastMsg').textContent = msg
  toast.classList.toggle('error', !!isError)
  toast.classList.add('show')
  setTimeout(() => toast.classList.remove('show'), 3000)
}

// Expose
window.setDefaultBank    = setDefaultBank
window.confirmDeleteBank = confirmDeleteBank
window.closeModal        = closeModal
