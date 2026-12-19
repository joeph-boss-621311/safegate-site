(function () {
  var $ = function (id) { return document.getElementById(id) }
  function render() {
    var name = ($('storeName') && $('storeName').value.trim()) || 'Your shop name'
    var bio = ($('storeBio') && $('storeBio').value.trim()) || 'Your shop description shows here.'
    var slug = ($('storeSlug') && $('storeSlug').value.trim()) || 'your-shop'
    var on = !$('storeActiveToggle') || $('storeActiveToggle').checked
    $('shopCardName').textContent = name
    $('shopCardBio').textContent = bio
    $('shopCardSlug').textContent = '/' + slug
    $('shopCardAvatar').textContent = name.charAt(0).toUpperCase()
    var st = $('shopCardStatus')
    st.classList.toggle('off', !on)
    st.lastChild.textContent = on ? 'Live' : 'Hidden'
    var img = document.querySelector('#bannerDropInner img')
    var b = $('shopCardBanner')
    b.style.backgroundImage = img ? 'url("' + img.src + '")' : ''
    b.classList.toggle('has-img', !!img)
    var cats = $('shopCardCats')
    cats.innerHTML = ''
    document.querySelectorAll('#categoryChipList .category-chip').forEach(function (c) {
      var s = document.createElement('span')
      s.textContent = c.firstChild ? c.firstChild.textContent.trim() : c.textContent.trim()
      cats.appendChild(s)
    })
    $('shopCardCount').textContent = document.querySelectorAll('#productGrid .product-card').length
  }
  document.addEventListener('input', render)
  document.addEventListener('change', render)
  document.addEventListener('click', function () { setTimeout(render, 50) })
  var mo = new MutationObserver(render)
  ;['bannerDropInner', 'categoryChipList', 'productGrid'].forEach(function (id) {
    if ($(id)) mo.observe($(id), { childList: true, subtree: true })
  })
  setInterval(render, 1500)
  render()
})()
