/* SafeGate — shipping method + details (shared by the seller "Mark as shipped" forms). Jumia Delivery is the recommended default.
 *
 *   ShipForm.mount(el)            draw the form inside el (call once; safe to call again)
 *   ShipForm.reset()              clear it (call when the modal opens)
 *   ShipForm.collect()            -> { ok, error, summary, details }   summary = short text for tracking_info,
 *                                    details = object stored in transactions.shipping_details
 *   ShipForm.renderDetails(t)     -> HTML rows describing how an order was sent (empty string if nothing)
 *   ShipForm.renderAddress(addr)  -> HTML for a buyer delivery address
 *   ShipForm.addressOneLine(addr) -> plain text
 * Everything printed is escaped.
 */
(function () {
  // Current methods (written to transactions.shipping_method). Jumia Delivery is the default and recommended one.
  const METHODS = {
    jumia_delivery:    { label: 'Jumia Delivery',    icon: 'truck', hint: 'Ship via Jumia Delivery and enter the waybill number from your receipt.', waybill: true },
    other_courier:     { label: 'Other courier',     icon: 'package', hint: 'GIG, DHL, FedEx or any courier that gives you a waybill or tracking number.', waybill: true },
    self_delivery:     { label: 'Self delivery',     icon: 'door-open', hint: 'You or your own rider or driver delivers it to the buyer personally.', waybill: false },
    bus_park_dispatch: { label: 'Bus park dispatch', icon: 'bus', hint: 'You send it with a bus or transport company from a park.', waybill: false },
  }
  // Older orders were saved with these method names; keep showing them correctly.
  const LEGACY = {
    waybill: { label: 'Courier / Waybill' }, rider: { label: 'Dispatch rider' }, door: { label: 'Door-to-door' }, other: { label: 'Other' },
  }
  const COURIERS = ['GIG Logistics', 'DHL', 'FedEx', 'UPS', 'Kwik', 'Sendbox', 'Faramove', 'Other courier']
  const WAYBILL_RE = /^[A-Za-z0-9-]{3,50}$/

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const clean = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n || 200)
  const phoneOk = (p) => /^[+]?[0-9 ()-]{7,16}$/.test(p)
  const fmtDate = (d) => { try { return new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) } catch (e) { return d } }

  let root = null, method = 'jumia_delivery'

  const css = `
  .sf-methods{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0 0 14px}
  .sf-method{display:flex;align-items:center;gap:8px;padding:10px 12px;border:1.5px solid var(--border,#2a3240);border-radius:12px;background:var(--bg-subtle,#1e2530);color:var(--text-body,#c8d4e0);cursor:pointer;font:inherit;font-size:.85rem;text-align:left;line-height:1.2}
  .sf-method .sf-ico{display:inline-flex;color:#8f97ff;flex:0 0 auto}
  .sf-method.on .sf-ico{color:#aab1ff}
  .sf-buyer{display:grid;gap:8px}
  .sf-badge{display:inline-block;padding:2px 9px;border-radius:99px;font-size:.74rem;font-weight:600;background:rgba(138,155,176,.18);color:var(--text-muted,#8a9bb0)}
  .sf-badge.ok{background:rgba(46,204,138,.16);color:#2ecc8a}
  .sf-method.on{border-color:#6a74ff;box-shadow:0 0 0 3px rgba(106,116,255,.18);color:var(--text-primary,#fff);font-weight:600}
  .sf-hint{font-size:.78rem;color:var(--text-muted,#8a9bb0);margin:-6px 0 12px}
  .sf-f{display:flex;flex-direction:column;gap:5px;margin-bottom:12px}
  .sf-f>label{font-size:.82rem;color:var(--text-muted,#8a9bb0);font-weight:500}
  .sf-f input,.sf-f select,.sf-f textarea{width:100%;box-sizing:border-box;padding:11px 12px;border-radius:10px;border:1px solid var(--border,#2a3240);background:var(--bg-subtle,#1e2530);color:var(--text-primary,#f0f4f8);font:inherit;font-size:.92rem}
  .sf-f textarea{min-height:64px;resize:vertical}
  .sf-f input:focus,.sf-f select:focus,.sf-f textarea:focus{outline:none;border-color:#6a74ff}
  .sf-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .sf-err{color:#ff6b6b;font-size:.8rem;margin:-4px 0 10px;display:none}
  .sf-err.show{display:block}
  @media(max-width:420px){.sf-row{grid-template-columns:1fr}.sf-method{padding:9px 10px;font-size:.8rem;gap:6px}}
  .sf-show{display:grid;gap:8px}
  .sf-show .sf-line{display:flex;justify-content:space-between;gap:14px;font-size:.88rem}
  .sf-show .sf-k{color:var(--text-muted,#8a9bb0);flex:0 0 auto}
  .sf-show .sf-v{text-align:right;word-break:break-word;color:var(--text-primary,#f0f4f8)}
  .sf-show a{color:inherit}
  .sf-cards{display:grid;gap:10px;margin:0 0 6px}
  .sf-card{display:block;width:100%;text-align:left;padding:12px 14px;border:1.5px solid var(--border,#2a3240);border-radius:14px;background:var(--bg-subtle,#1e2530);color:var(--text-body,#c8d4e0);cursor:pointer;font:inherit;font-size:.92rem;min-height:48px}
  .sf-card .sf-row1{display:flex;align-items:center;gap:10px}
  .sf-radio{flex:0 0 18px;width:18px;height:18px;border-radius:50%;border:2px solid var(--text-muted,#8a9bb0);display:inline-flex;align-items:center;justify-content:center}
  .sf-card.on{border-color:#6a74ff;background:rgba(106,116,255,.1);color:var(--text-primary,#fff)}
  .sf-card.on .sf-radio{border-color:#8f97ff}.sf-card.on .sf-radio:after{content:"";width:8px;height:8px;border-radius:50%;background:#8f97ff}
  .sf-card.jumia.on{border-color:var(--amber,#CD873C);background:rgba(205,135,60,.1)}
  .sf-card.jumia.on .sf-radio{border-color:var(--amber,#CD873C)}.sf-card.jumia.on .sf-radio:after{background:var(--amber,#CD873C)}
  .sf-card .sf-ctitle{flex:1;font-weight:600}
  .sf-card .sf-ico{display:inline-flex;color:var(--text-muted,#8a9bb0)}
  .sf-card.on .sf-ico{color:#aab1ff}.sf-card.jumia.on .sf-ico{color:var(--amber,#CD873C)}
  .sf-rec{display:inline-block;margin:8px 0 0 28px;padding:2px 10px;border-radius:99px;font-size:.74rem;font-weight:600;background:rgba(205,135,60,.16);color:var(--amber,#CD873C);border:1px solid rgba(205,135,60,.45)}
  .sf-chelp{margin:8px 0 0 28px;font-size:.8rem;color:var(--text-muted,#8a9bb0)}
  .sf-pill{display:inline-block;padding:1px 9px;border-radius:99px;font-size:.72rem;font-weight:700;background:rgba(205,135,60,.16);color:var(--amber,#CD873C);margin-left:6px}
  .sf-copy{margin-left:8px;padding:2px 9px;border-radius:8px;border:1px solid var(--border,#2a3240);background:transparent;color:inherit;font:inherit;font-size:.75rem;cursor:pointer}
  .sf-track{font-size:.8rem;color:var(--text-muted,#8a9bb0);margin:6px 0 0}
  @media(max-width:360px){.sf-card{padding:11px 12px;font-size:.88rem}.sf-rec{margin-left:0}.sf-chelp{margin-left:0}}
  `

  function field(id, label, ph, extra) {
    return `<div class="sf-f"><label for="sf_${id}">${label}</label><input id="sf_${id}" type="${(extra && extra.type) || 'text'}" placeholder="${esc(ph || '')}" maxlength="${(extra && extra.max) || 80}" ${(extra && extra.inputmode) ? `inputmode="${extra.inputmode}"` : ''}/></div>`
  }

  function fieldsFor(m) {
    if (m === 'jumia_delivery') return field('waybill', 'Waybill number *', 'e.g. JD-123456789', { max: 50 })
    if (m === 'other_courier') return `
      <div class="sf-f"><label for="sf_courier">Courier / company</label><select id="sf_courier">${COURIERS.map((c) => `<option>${esc(c)}</option>`).join('')}</select></div>
      <div id="sf_courierOtherWrap" style="display:none">${field('courierOther', 'Courier name', 'e.g. Chisco, ABC Transport')}</div>
      ${field('waybill', 'Waybill or tracking number *', 'e.g. GIG-20250012345', { max: 50 })}
      ${field('pickup', 'Pickup point for the buyer (optional)', 'e.g. GIG Ikeja branch', { max: 120 })}`
    if (m === 'self_delivery') return `
      ${field('driverName', 'Who is delivering? *', 'e.g. Me, or my driver Ade')}
      ${field('driverPhone', 'Their phone number *', '08012345678', { type: 'tel', inputmode: 'tel', max: 16 })}`
    return `
      ${field('park', 'Park or transport company *', 'e.g. Jibowu park, Chisco')}
      ${field('plate', 'Bus plate or receipt number (optional)', 'e.g. LAG-123XY', { max: 30 })}`
  }

  function draw() {
    root.innerHTML = `
      <div class="sf-cards" role="radiogroup" aria-label="Shipping method">
        ${Object.keys(METHODS).map((k) => {
          const on = k === method, j = k === 'jumia_delivery'
          return `<button type="button" class="sf-card${on ? ' on' : ''}${j ? ' jumia' : ''}" data-m="${k}" role="radio" aria-checked="${on}">
            <span class="sf-row1"><span class="sf-radio"></span><span class="sf-ico"><i data-lucide="${METHODS[k].icon}" width="20" height="20"></i></span><span class="sf-ctitle">${METHODS[k].label}</span></span>
            ${j ? '<span class="sf-rec" id="sf_recBadge">Recommended, stronger buyer protection</span>' : ''}
            ${on ? `<div class="sf-chelp">${esc(METHODS[k].hint)}</div>` : ''}
          </button>`
        }).join('')}
      </div>
      <div style="height:12px"></div>
      <div id="sf_fields">${fieldsFor(method)}</div>
      <div class="sf-row">
        ${field('eta', 'Expected delivery date (optional)', '', { type: 'date' })}
        <span></span>
      </div>
      <div class="sf-f"><label for="sf_note">Note to the buyer (optional)</label><textarea id="sf_note" maxlength="300" placeholder="e.g. I will call before it arrives"></textarea></div>
      <div class="sf-err" id="sf_err" role="alert"></div>`
    root.querySelectorAll('.sf-card').forEach((b) => b.addEventListener('click', () => { method = b.dataset.m; draw() }))
    const sel = root.querySelector('#sf_courier')
    if (sel) sel.addEventListener('change', () => { root.querySelector('#sf_courierOtherWrap').style.display = sel.value === 'Other courier' ? '' : 'none' })
    if (window.lucide && lucide.createIcons) lucide.createIcons()
    const eta = root.querySelector('#sf_eta'); if (eta) eta.min = new Date().toISOString().slice(0, 10)
  }

  const v = (id) => { const e = root && root.querySelector('#sf_' + id); return e ? clean(e.value, 300) : '' }

  function fail(msg, id) {
    const e = root.querySelector('#sf_err'); e.textContent = msg; e.classList.add('show')
    const f = id && root.querySelector('#sf_' + id); if (f) f.focus()
    return { ok: false, error: msg }
  }

  function collect() {
    if (!root) return { ok: false, error: 'Form not ready' }
    root.querySelector('#sf_err').classList.remove('show')
    const d = { method, eta: v('eta') || undefined, note: v('note') || undefined }
    let main = '', waybill = null
    if (METHODS[method].waybill) {
      waybill = v('waybill').replace(/\s+/g, '')
      if (!WAYBILL_RE.test(waybill)) return fail('Enter the waybill number: letters, numbers and dashes only (3 to 50 characters).', 'waybill')
      d.waybill = waybill
    }
    if (method === 'jumia_delivery') {
      main = `Jumia Delivery · waybill ${waybill}`
    } else if (method === 'other_courier') {
      d.courier = v('courier') === 'Other courier' ? v('courierOther') : v('courier')
      if (v('courier') === 'Other courier' && !d.courier) return fail('Enter the courier name.', 'courierOther')
      d.pickup = v('pickup') || undefined
      main = `${d.courier} · waybill ${waybill}`
    } else if (method === 'self_delivery') {
      d.driver_name = v('driverName'); d.driver_phone = v('driverPhone')
      if (d.driver_name.length < 2) return fail('Enter who is delivering.', 'driverName')
      if (!phoneOk(d.driver_phone)) return fail('Enter a valid phone number for the person delivering.', 'driverPhone')
      main = `Self delivery · ${d.driver_name} (${d.driver_phone})`
    } else {
      d.park = v('park'); d.plate = v('plate') || undefined
      if (d.park.length < 2) return fail('Enter the park or transport company.', 'park')
      main = `Bus park dispatch · ${d.park}${d.plate ? ', ' + d.plate : ''}`
    }
    if (d.eta) main += ` · expected ${fmtDate(d.eta)}`
    Object.keys(d).forEach((k) => d[k] === undefined && delete d[k])
    return { ok: true, summary: main.slice(0, 500), details: d, method, waybill }
  }

  function ensureCss() { if (document.getElementById('sf-css')) return; const s = document.createElement('style'); s.id = 'sf-css'; s.textContent = css; document.head.appendChild(s) }
  ensureCss()
  function mount(el) { root = el; ensureCss(); draw() }
  function reset() { method = 'jumia_delivery'; if (root) draw() }

  function line(k, val) { return val ? `<div class="sf-line"><span class="sf-k">${esc(k)}</span><span class="sf-v">${val}</span></div>` : '' }
  const tel = (p) => `<a href="tel:${esc(String(p).replace(/[^0-9+]/g, ''))}">${esc(p)}</a>`

  // The method for an order: the new column first, then what older orders saved inside shipping_details.
  function methodOf(t) {
    const d = (t && t.shipping_details) || {}
    return d.method || (t && t.shipping_method && t.shipped_at ? t.shipping_method : null) || null
  }
  function methodLabel(t) {
    const m = methodOf(t)
    return (METHODS[m] || LEGACY[m] || { label: m ? 'Other' : '' }).label
  }
  function waybillOf(t) { const d = (t && t.shipping_details) || {}; return (t && t.waybill_number) || d.waybill || '' }

  function renderDetails(t) {
    const d = t && t.shipping_details
    const m = methodOf(t)
    if ((!d || typeof d !== 'object') && !m) return ''
    const dd = d && typeof d === 'object' ? d : {}
    const jumia = m === 'jumia_delivery'
    const way = waybillOf(t)
    const rows = [line('Shipping method', esc(methodLabel(t)) + (jumia ? '<span class="sf-pill">Jumia</span>' : ''))]
    if (way) rows.push(line(jumia ? 'Waybill number' : 'Waybill / tracking no.', `<span>${esc(way)}</span><button type="button" class="sf-copy" data-copy="${esc(way)}" aria-label="Copy waybill number">Copy</button>`))
    if (m === 'other_courier' || m === 'waybill') rows.push(line('Courier', esc(dd.courier)), line('Pickup point', esc(dd.pickup)))
    else if (m === 'self_delivery') rows.push(line('Delivered by', esc(dd.driver_name)), line('Phone', dd.driver_phone && tel(dd.driver_phone)))
    else if (m === 'bus_park_dispatch') rows.push(line('Park / company', esc(dd.park)), line('Plate / receipt', esc(dd.plate)))
    else if (m === 'rider') rows.push(line('Rider', esc(dd.rider_name)), line('Rider phone', dd.rider_phone && tel(dd.rider_phone)), line('Plate', esc(dd.plate)), line('Company', esc(dd.rider_company)))
    else if (m === 'door') rows.push(line('Delivered by', esc(dd.driver_name)), line('Phone', dd.driver_phone && tel(dd.driver_phone)))
    else if (dd.description) rows.push(line('Details', esc(dd.description)))
    rows.push(line('Expected', dd.eta && esc(fmtDate(dd.eta))), line('Note', esc(dd.note)))
    return `<div class="sf-show">${rows.join('')}</div>${jumia ? '<p class="sf-track">Track this parcel with Jumia using the waybill number.</p>' : ''}`
  }

  // One click handler for every "Copy" button this file prints (buyer dashboard, seller, admin).
  document.addEventListener('click', (e) => {
    const b = e.target && e.target.closest && e.target.closest('.sf-copy'); if (!b) return
    const txt = b.getAttribute('data-copy') || ''
    const done = () => { const o = b.textContent; b.textContent = 'Copied'; setTimeout(() => { b.textContent = o }, 1600) }
    try { navigator.clipboard.writeText(txt).then(done, done) } catch (err) { done() }
  })

  function addressOneLine(a) {
    if (!a) return ''
    return [a.line1, a.landmark && 'near ' + a.landmark, a.city, a.state].filter(Boolean).join(', ')
  }
  function renderAddress(a) {
    if (!a || !(a.line1 || a.city)) return ''
    return `<div class="sf-show">${line('Receiver', esc(a.receiver))}${line('Receiver phone', a.phone && tel(a.phone))}${line('Address', esc(a.line1))}${line('Landmark', esc(a.landmark))}${line('City / area', esc(a.city))}${line('State', esc(a.state))}${line('Delivery note', esc(a.note))}</div>`
  }

  // Seller view: <div class="sf-addr-box" data-txn="ID"></div> fills itself with who the buyer is (+ their saved address once paid).
  // Data comes from get_order_buyer(), which only answers for the seller's own orders.
  function addrBox(txnId, status) {
    const paid = ['paid', 'shipped', 'completed', 'dispute'].includes(status) ? '1' : '0'
    return `<div class="sf-addr-box" data-txn="${esc(txnId)}" data-paid="${paid}"><p class="sf-hint">Loading buyer…</p></div>`
  }
  async function fillBox(el) {
    if (el.dataset.done) return; el.dataset.done = '1'
    try {
      const { data, error } = await supabaseClient.rpc('get_order_buyer', { p_txn: el.dataset.txn })
      if (error || !data) throw error || new Error('none')
      const since = data.member_since ? new Date(data.member_since).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : ''
      const who = data.has_account
        ? `<div class="sf-show sf-buyer">${line('Name', esc(data.name))}${line('SafeGate account', '<span class="sf-badge ok">Registered</span>')}${line('Identity', data.id_verified ? '<span class="sf-badge ok">ID verified</span>' : '<span class="sf-badge">Not ID-verified</span>')}${line('Member since', esc(since))}</div>`
        : `<p class="sf-hint" style="margin:0">This buyer hasn't created a SafeGate account yet. They need one (using this same email) to confirm delivery.</p>`
      const addr = renderAddress(data.address)
      const addrBlock = addr ? `<span class="modal-detail-label" style="display:block;margin:14px 0 8px">Deliver to (buyer's saved address)</span>${addr}`
        : ''
      el.innerHTML = `<div class="modal-divider"></div><span class="modal-detail-label" style="display:block;margin-bottom:8px">About the buyer</span>${who}${addrBlock}`
      if (!addr && data.has_account && el.dataset.paid === '1') el.innerHTML += `<p class="sf-hint" style="margin-top:12px">The buyer hasn't saved a delivery address yet. Ask them for it on WhatsApp.</p>`
    } catch (e) { el.innerHTML = '' }
  }
  new MutationObserver(() => document.querySelectorAll('.sf-addr-box:not([data-done])').forEach(fillBox)).observe(document.documentElement, { childList: true, subtree: true })

  function detailBlock(t) {
    const h = renderDetails(t)
    return h ? `<div class="modal-detail-item" style="margin-bottom:16px"><span class="modal-detail-label" style="margin-bottom:8px">Shipping details</span>${h}</div>` : ''
  }

  window.ShipForm = { mount, reset, collect, renderDetails, renderAddress, addressOneLine, addrBox, detailBlock, methodLabel, waybillOf, esc }
})()
