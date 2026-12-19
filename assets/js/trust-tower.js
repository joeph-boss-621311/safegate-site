// SafeGate Trust Tower — draws a seller's trust level from the
// get_seller_trust_info RPC (supabase/trust_tower.sql). Thresholds live in
// that SQL only; this file just renders what the RPC returns. If the RPC
// isn't installed or fails, everything stays hidden — never a broken UI.
(function () {
  var NAMES = ['New seller', 'Starter', 'Verified Vendor', 'Established', 'Trusted', 'Top Seller']
  var SHORT = ['', 'Starter', 'Verified', 'Established', 'Trusted', 'Top']
  var VALUE = ['', '₦100K+', '₦500K+', '₦1M+', '₦5M+']
  var uid = 0

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  }

  // Five stacked, softly rounded blocks that narrow toward the top, bottom
  // block = level 1. Lit blocks take the level colour with a glossy sheen;
  // the top lit block gets a bright cap so the current level reads at a glance.
  function tower(level, w, h) {
    var id = 'ttsheen' + (++uid)
    var gap = h * 0.045
    var bh = (h - gap * 4) / 5
    var blocks = ''
    for (var i = 1; i <= 5; i++) {
      var bw = w * (1 - (i - 1) * 0.09)
      var x = (w - bw) / 2
      var y = h - i * bh - (i - 1) * gap
      var on = i <= level
      var r = (bh * 0.42).toFixed(2)
      blocks += '<rect x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" width="' + bw.toFixed(2) +
        '" height="' + bh.toFixed(2) + '" rx="' + r + '" class="tt-block ' + (on ? 'on' : 'off') + (i === level ? ' top' : '') + '"/>'
      if (on) {
        blocks += '<rect x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" width="' + bw.toFixed(2) +
          '" height="' + bh.toFixed(2) + '" rx="' + r + '" fill="url(#' + id + ')"/>'
      }
    }
    return '<svg class="tt-svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" aria-hidden="true">' +
      '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="0.55" stop-color="#fff" stop-opacity="0"/>' +
      '<stop offset="1" stop-color="#000" stop-opacity="0.18"/></linearGradient></defs>' + blocks + '</svg>'
  }

  function pick(data) {
    var info = Array.isArray(data) ? data[0] : data
    return info && typeof info.level === 'number' ? info : null
  }

  function fetchInfo(client, sellerId) {
    if (!client || !sellerId) return Promise.resolve(null)
    return client
      .rpc('get_seller_trust_info', { p_seller_id: sellerId })
      .then(function (r) { return r.error ? null : pick(r.data) })
      .catch(function () { return null })
  }

  // Compact pill for buyers (pay page, storefront). Nothing for level 0:
  // "New seller" would read as a warning, not a neutral fact.
  function pill(info) {
    if (!info || info.level < 1) return ''
    var tip = 'Trust Level ' + info.level + ' of 5. ' + info.completed_count +
      ' completed deal' + (info.completed_count === 1 ? '' : 's') + ' on SafeGate with no dispute lost.'
    return '<span class="tt-pill tt-l' + info.level + '" title="' + esc(tip) + '">' +
      '<span class="tt-pill-tower">' + tower(info.level, 15, 22) + '</span>' +
      '<span class="tt-pill-text"><b>Level ' + info.level + '</b><i>' + esc(NAMES[info.level]) + '</i></span></span>'
  }

  // Five-step ladder: done / current / ahead. Names only — the thresholds
  // stay in SQL, so this can never disagree with the database.
  function ladder(level) {
    var out = '<div class="tt-ladder">'
    for (var i = 1; i <= 5; i++) {
      var st = i < level ? 'done' : i === level ? 'now' : 'next'
      out += '<div class="tt-step ' + st + '"><span class="tt-dot">' + (i < level ? '✓' : i) + '</span>' +
        '<span class="tt-step-name">' + SHORT[i] + '</span></div>'
    }
    return out + '</div>'
  }

  // Full card for the seller's own dashboard.
  function card(info) {
    if (!info) return ''
    var lvl = info.level
    var html = '<div class="tt-card tt-l' + lvl + '">' +
      '<div class="tt-card-top">' +
      '<div class="tt-card-tower">' + tower(lvl, 46, 70) + '</div>' +
      '<div class="tt-card-head">' +
      '<div class="tt-card-kicker">Your Trust Level</div>' +
      '<div class="tt-card-title">' + (lvl === 0 ? 'Not started yet' : esc(NAMES[lvl])) + '</div>' +
      '<div class="tt-card-sub">' + (lvl === 0 ? 'Complete your first deal to begin' : 'Level ' + lvl + ' of 5') + '</div>' +
      '</div></div>'

    html += ladder(lvl)

    if (info.next_level_at) {
      var left = Math.max(info.next_level_at - info.completed_count, 0)
      var pct = Math.min(100, Math.round(info.completed_count / info.next_level_at * 100))
      html += '<div class="tt-bar"><span style="width:' + pct + '%"></span></div>' +
        '<div class="tt-line"><b>' + left + '</b> more completed deal' + (left === 1 ? '' : 's') +
        ' to reach <b>' + esc(NAMES[info.next_level]) + '</b></div>'
    } else {
      html += '<div class="tt-line">Top level reached. Keep delivering to hold it.</div>'
    }

    var facts = []
    facts.push(info.completed_count + ' completed deal' + (info.completed_count === 1 ? '' : 's') + ' with no dispute lost')
    if (info.value_band > 0) facts.push(VALUE[info.value_band] + ' safely completed')
    html += '<div class="tt-facts">' + facts.map(function (f) { return '<span>' + esc(f) + '</span>' }).join('') + '</div>'

    if (info.under_review) {
      html += '<div class="tt-note tt-note-review">A dispute is open on one of your orders. Your level stays as it is until it is decided.</div>'
    }
    if (info.recent_losses > 0) {
      html += '<div class="tt-note tt-note-loss">A dispute lost in the last 90 days is lowering your level. It recovers on its own once 90 days have passed.</div>'
    }
    html += '<div class="tt-how">Buyers see this level next to your name. It grows with completed deals and never depends on what you say about yourself.</div>'
    return html + '</div>'
  }

  window.SafeGateTrust = { fetch: fetchInfo, pill: pill, card: card, names: NAMES }
})()
