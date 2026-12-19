/* SafeGate — dispute evidence viewer.
   The dispute-evidence bucket is private (only the buyer, the seller on that order and admins can read it), so a stored
   link cannot be opened directly. Any element marked data-ev-path gets a short-lived signed link when it appears. */
(function () {
  const BUCKET = 'dispute-evidence'
  function pathFromUrl(url) {
    const m = String(url || '').match(/\/dispute-evidence\/([^?#]+)/)
    return m ? decodeURIComponent(m[1]) : null
  }
  async function hydrate(el) {
    if (el.getAttribute('data-ev-done')) return
    el.setAttribute('data-ev-done', '1')
    try {
      const { data, error } = await supabaseClient.storage.from(BUCKET).createSignedUrl(el.getAttribute('data-ev-path'), 3600)
      if (error || !data?.signedUrl) throw error || new Error('no url')
      el.src = data.signedUrl
      const a = el.closest('a[data-ev-link]'); if (a) a.href = data.signedUrl
    } catch (e) {
      el.alt = 'Evidence could not be loaded'
      el.style.opacity = '.4'
    }
  }
  function scan(root) { (root || document).querySelectorAll('[data-ev-path]:not([data-ev-done])').forEach(hydrate) }
  window.SGEvidence = {
    pathFromUrl,
    // HTML for one evidence file; width = max-width in px
    html(url, width) {
      const p = pathFromUrl(url)
      if (!url) return ''
      const isVideo = /\.(mp4|mov|webm)(\?|$)/i.test(url)
      const style = `max-width:${width || 240}px;border-radius:10px;border:1px solid var(--border);margin-top:8px;display:block`
      if (!p) return isVideo ? `<video src="${url}" controls style="${style}"></video>` : `<a href="${url}" target="_blank" rel="noopener"><img src="${url}" alt="Buyer evidence" style="${style}"/></a>`
      const safe = p.replace(/"/g, '&quot;')
      return isVideo
        ? `<video data-ev-path="${safe}" controls style="${style}"></video>`
        : `<a data-ev-link href="#" target="_blank" rel="noopener"><img data-ev-path="${safe}" alt="Buyer evidence" style="${style}"/></a>`
    },
  }
  new MutationObserver(() => scan()).observe(document.documentElement, { childList: true, subtree: true })
  document.addEventListener('DOMContentLoaded', () => scan())
})()
