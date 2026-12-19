/* ═══════════════════════════════════════════
   SAFEGATE — auth.js  v3.3
   No ES modules — works on Live Server & file://
═══════════════════════════════════════════ */

// ── SUPABASE CLIENT ──────────────────────────────────────
const supabaseClient = window.supabase.createClient(
  'https://wrhwppgboydcsljnkwtm.supabase.co', 
  'sb_publishable_bskOb6jJOZqsFEmlXkhwiw_8QVyUmhb'
)

// ── LUCIDE ───────────────────────────────────────────────
lucide.createIcons()

// ── THEME ────────────────────────────────────────────────
function setTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme)
  document.getElementById('themeIconSun').style.display  = theme === 'dark' ? 'none'  : 'block'
  document.getElementById('themeIconMoon').style.display = theme === 'dark' ? 'block' : 'none'
  localStorage.setItem('sg-theme', theme)
}

const savedTheme = localStorage.getItem('sg-theme')
setTheme(savedTheme || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))

document.getElementById('themeToggle').addEventListener('click', () => {
  setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark')
})

// ── PANEL SWITCHING ──────────────────────────────────────
const authContainer = document.getElementById('authContainer')

function showRegister() {
  authContainer.classList.add('show-register')
  history.replaceState(null, '', '?tab=register')
}

function showLogin() {
  authContainer.classList.remove('show-register')
  history.replaceState(null, '', '?tab=login')
}

document.getElementById('goToRegister').addEventListener('click', showRegister)
document.getElementById('overlayGoRegister').addEventListener('click', showRegister)
document.getElementById('goToLogin').addEventListener('click', showLogin)
document.getElementById('overlayGoLogin').addEventListener('click', showLogin)

// ── URL PARAM HANDLING ───────────────────────────────────
;(function handleUrlParams() {
  const params = new URLSearchParams(window.location.search)
  const role   = params.get('role')
  const tab    = params.get('tab')

  if (role === 'buyer' || role === 'seller') {
    showRegister()
    const radio = document.getElementById(role === 'buyer' ? 'roleBuyer' : 'roleSeller')
    if (radio) radio.checked = true
    lucide.createIcons()
  } else if (tab === 'register') {
    showRegister()
  }
})()

// ── VALIDATION HELPERS ───────────────────────────────────
function isValidEmail(v)  { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) }
function isValidPhone(v)  { return /^(\+?234|0)[789]\d{9}$/.test(v.replace(/\s/g,'')) }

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

function showGlobalError(elId, message) {
  const el = document.getElementById(elId)
  if (!el) return
  el.textContent = message
  el.classList.add('visible')
}

function clearGlobalError(elId) {
  const el = document.getElementById(elId)
  if (!el) return
  el.classList.remove('visible')
  el.textContent = ''
}

function setLoading(btnId, loading) {
  const btn = document.getElementById(btnId)
  if (!btn) return
  btn.classList.toggle('loading', loading)
  btn.disabled = loading
}

// ── PASSWORD TOGGLES ─────────────────────────────────────
function initPwToggle(inputId, btnId) {
  const btn = document.getElementById(btnId)
  if (!btn) return
  btn.addEventListener('click', () => {
    const input    = document.getElementById(inputId)
    const isHidden = input.type === 'password'
    input.type     = isHidden ? 'text' : 'password'
    btn.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password')
    btn.innerHTML  = isHidden
      ? '<i data-lucide="eye-off" width="15" height="15"></i>'
      : '<i data-lucide="eye" width="15" height="15"></i>'
    lucide.createIcons()
  })
}

initPwToggle('loginPassword', 'loginPwToggle')
initPwToggle('regPassword',   'regPwToggle')
initPwToggle('regConfirm',    'regConfirmToggle')

// ── PASSWORD STRENGTH METER ──────────────────────────────
function calculateStrength(pw) {
  if (!pw) return { level: 0, label: 'Enter a password' }

  let score = 0
  if (pw.length >= 8)          score++
  if (pw.length >= 12)          score++
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++
  if (/\d/.test(pw))            score++
  if (/[^A-Za-z0-9]/.test(pw)) score++

  if (pw.length < 6)            return { level: 1, label: 'Too weak' }
  if (score <= 2)                return { level: 2, label: 'Weak' }
  if (score === 3)              return { level: 3, label: 'Good' }
  return { level: 4, label: 'Strong' }
}

const regPwInput  = document.getElementById('regPassword')
const strengthEl  = document.getElementById('pwStrength')
const fillEl      = document.getElementById('pwStrengthFill')
const labelEl     = document.getElementById('pwStrengthLabel')

if (regPwInput) {
  regPwInput.addEventListener('input', () => {
    const val = regPwInput.value
    const { level, label } = calculateStrength(val)
    if (val.length > 0) {
      strengthEl.classList.add('visible')
    } else {
      strengthEl.classList.remove('visible')
    }
    fillEl.className  = 'pw-strength-fill level-' + level
    labelEl.className = 'pw-strength-label level-' + level
    labelEl.textContent = label
  })
}

// ── SUCCESS OVERLAY (used for login only now) ────────────
function showSuccess(title, message, onComplete) {
  const overlay = document.getElementById('successOverlay')
  document.getElementById('successTitle').textContent = title
  document.getElementById('successMsg').textContent   = message

  overlay.classList.add('visible')
  overlay.setAttribute('aria-hidden', 'false')

  setTimeout(() => {
    if (typeof onComplete === 'function') onComplete()
  }, 1800)
}

// ── EMAIL CONFIRM SCREEN ─────────────────────────────────
function showEmailConfirmScreen(email) {
  // Hide the auth container panels
  const container = document.getElementById('authContainer')
  if (container) container.style.display = 'none'

  // Show the confirm screen
  const screen = document.getElementById('emailConfirmScreen')
  if (screen) {
    const emailEl = document.getElementById('confirmEmailDisplay')
    if (emailEl) emailEl.textContent = email
    screen.style.display = 'flex'
    lucide.createIcons()
  }
}

// ── REDIRECT BY ROLE ─────────────────────────────────────
function redirectByRole(role) {
  console.log('[SafeGate] Redirecting role:', role)
  const routes = {
    seller: 'dashboard-seller.html',
    buyer:  'dashboard-buyer.html',
    admin:  'admin.html',
  }
  const target = routes[role] || 'auth.html'
  window.location.href = target
}

// ── CHECK EXISTING SESSION ───────────────────────────────
;(async function checkSession() {
  const { data: { session } } = await supabaseClient.auth.getSession()
  if (!session) return

  const { data: user } = await supabaseClient
    .from('users')
    .select('role')
    .eq('auth_id', session.user.id)
    .single()

  if (user?.role) redirectByRole(user.role)
})()

// ── LOGIN ────────────────────────────────────────────────
document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault()
  clearGlobalError('loginGlobalErr')

  const email    = document.getElementById('loginEmail').value.trim()
  const password = document.getElementById('loginPassword').value
  let   valid    = true

  clearFieldError('loginEmail',    'loginEmailErr')
  clearFieldError('loginPassword', 'loginPasswordErr')

  if (!isValidEmail(email)) { showFieldError('loginEmail',    'loginEmailErr');    valid = false }
  if (!password)            { showFieldError('loginPassword', 'loginPasswordErr'); valid = false }
  if (!valid) return

  setLoading('loginBtn', true)

  const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password })

  if (error) {
    setLoading('loginBtn', false)
    // Check if it's an email not confirmed error
    if (error.message?.toLowerCase().includes('email not confirmed') ||
        error.message?.toLowerCase().includes('not confirmed')) {
      showGlobalError('loginGlobalErr', 'Please confirm your email first. Check your inbox for the verification link.')
    } else {
      showGlobalError('loginGlobalErr', 'Incorrect email or password. Please try again.')
    }
    return
  }

  const { data: userData, error: userErr } = await supabaseClient
    .from('users')
    .select('role, is_banned')
    .eq('auth_id', data.user.id)
    .single()

  if (userErr || !userData) {
    setLoading('loginBtn', false)
    showGlobalError('loginGlobalErr', 'Account not found. Please register.')
    return
  }

  if (userData.is_banned) {
    await supabaseClient.auth.signOut()
    setLoading('loginBtn', false)
    showGlobalError('loginGlobalErr', 'Your account has been suspended. Contact support.')
    return
  }

  // Show success overlay then redirect
  showSuccess('Welcome back!', 'Taking you to your dashboard...', () => {
    redirectByRole(userData.role)
  })
})

document.getElementById('loginEmail').addEventListener('input',
  () => clearFieldError('loginEmail', 'loginEmailErr'))
document.getElementById('loginPassword').addEventListener('input',
  () => clearFieldError('loginPassword', 'loginPasswordErr'))

// ── REGISTER ─────────────────────────────────────────────
document.getElementById('registerForm').addEventListener('submit', async (e) => {
  e.preventDefault()
  clearGlobalError('registerGlobalErr')

  const name     = document.getElementById('regName').value.trim()
  const email    = document.getElementById('regEmail').value.trim()
  const phone    = document.getElementById('regPhone').value.trim()
  const password = document.getElementById('regPassword').value
  const role     = document.querySelector('input[name="role"]:checked').value
  let   valid    = true

  clearFieldError('regName',     'regNameErr')
  clearFieldError('regEmail',    'regEmailErr')
  clearFieldError('regPhone',    'regPhoneErr')
  clearFieldError('regPassword', 'regPasswordErr')

  if (name.length < 2)      { showFieldError('regName',     'regNameErr');     valid = false }
  if (!isValidEmail(email)) { showFieldError('regEmail',    'regEmailErr');    valid = false }
  if (!isValidPhone(phone)) { showFieldError('regPhone',    'regPhoneErr');    valid = false }
  if (password.length < 8)  { showFieldError('regPassword', 'regPasswordErr'); valid = false }
  clearFieldError('regConfirm', 'regConfirmErr')
  if (document.getElementById('regConfirm').value !== password) { showFieldError('regConfirm', 'regConfirmErr'); valid = false }
  const age = parseInt(document.getElementById('regAge').value, 10)
  clearFieldError('regAge', 'regAgeErr')
  if (!(age >= 18))         { showFieldError('regAge',      'regAgeErr');      valid = false }
  if (!valid) return

  setLoading('registerBtn', true)

  try {
    // Step 1 — Create auth account with email confirmation redirect
    const { data, error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: 'https://safegate.com.ng/confirm.html',
        data: { name, phone, role, age }
      }
    })

    if (error) {
      console.error('SignUp error:', error)
      setLoading('registerBtn', false)
      const msg = error.message?.toLowerCase().includes('already')
        ? 'An account with this email already exists. Sign in instead.'
        : 'Registration failed. Please try again.'
      showGlobalError('registerGlobalErr', msg)
      return
    }

    // Supabase returns null user (no error) when the email is already registered
    // — anti-enumeration protection. Treat it the same as a new signup.
    if (!data?.user) {
      setLoading('registerBtn', false)
      showEmailConfirmScreen(email)
      return
    }

    // Step 2 — Insert user profile (the database trigger may have
    // already done this — that's fine, we ignore duplicate errors)
    const { error: insertErr } = await supabaseClient
      .from('users')
      .insert({
        auth_id: data.user.id,
        name,
        email,
        phone,
        role,
      })

    // Profile creation is non-blocking. The database trigger handles
    // it server-side — the client insert is just a safety net.
    // Duplicate-key errors (23505) mean the trigger already ran. That's
    // success, not failure. Only log other errors but still continue.
    if (insertErr && insertErr.code !== '23505') {
      console.warn('Profile insert via client failed (trigger should have handled it):', insertErr)
    }

    setLoading('registerBtn', false)

    // Step 3 — Show email confirmation screen (no redirect)
    showEmailConfirmScreen(email)

  } catch (err) {
    console.error('Registration exception:', err)
    setLoading('registerBtn', false)
    showGlobalError('registerGlobalErr', 'Something went wrong. Please try again.')
  }
})

const regFieldMap = {
  regName:     'regNameErr',
  regEmail:    'regEmailErr',
  regPhone:    'regPhoneErr',
  regPassword: 'regPasswordErr',
  regConfirm:  'regConfirmErr',
}
Object.entries(regFieldMap).forEach(([inputId, errId]) => {
  document.getElementById(inputId)?.addEventListener('input', () => clearFieldError(inputId, errId))
})
