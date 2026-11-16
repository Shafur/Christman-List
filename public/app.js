const $ = selector => document.querySelector(selector);
const owner = location.pathname === '/owner';
const mode = owner ? 'owner' : 'shop';
let list = new URLSearchParams(location.search).get('list') ?? 'kristian';
function showListTitle(name) {
  document.title = $('h1').textContent = name + "'s Christmas List";
}
if (!owner) fetch('/api/gifts?mode=lists').then(async response => {
  if (!response.ok) return;
  const {lists} = await response.json();
  const selected = lists.find(entry => entry.slug === list);
  if (selected) showListTitle(selected.name);
}).catch(() => {});
const dialog = $('#editor');
const form = $('#gift');
let current;
let pendingPhotos = [];
let photoRequired = false;
const picker = form.elements.photo;
let loadVersion = 0;
$('#intro').textContent = owner ? '' : 'If a gift has a purchase button, use it after you buy the gift.';
const status = message => { $('#status').textContent = message; };

async function api(body) {
  const params = new URLSearchParams({mode, list});
  const response = await fetch('/api/gifts?' + params, {
    method: body ? 'POST' : 'GET',
    headers: body ? {'Content-Type': 'application/json'} : {},
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || 'The list could not be reached.'), {status: response.status});
  return data;
}

function action(label, callback, secondary = false) {
  const button = document.createElement('button');
  button.textContent = label;
  if (secondary) button.className = 'secondary';
  button.onclick = async () => {
    button.disabled = true;
    try { await callback(); } catch (error) { status(error.message); }
    finally { button.disabled = false; }
  };
  return button;
}

const receiptKey = list === 'kristian' ? 'christmas-purchase-receipts' : 'christmas-purchase-receipts-' + list;
let receipts = [];
if (!owner) {
  try {
    const saved = JSON.parse(localStorage.getItem(receiptKey) || '[]');
    if (Array.isArray(saved)) receipts = saved.filter(r => typeof r.id === 'string' && typeof r.title === 'string' && /^[a-f0-9]{64}$/.test(r.token));
  } catch {}
}
function saveReceipts() {
  try { localStorage.setItem(receiptKey, JSON.stringify(receipts)); return true; }
  catch { return false; }
}
function showReceipts() {
  if (owner) return;
  const section = $('#purchases');
  section.hidden = !receipts.length;
  $('#purchase-items').replaceChildren(...receipts.map(receipt => {
    const row = document.createElement('div');
    row.className = 'purchase-receipt';
    const title = document.createElement('p');
    title.textContent = receipt.title;
    row.append(title, action('Undo purchase', async () => {
      try {
        await api({action: 'undo', id: receipt.id, undoToken: receipt.token});
      } catch (error) {
        if (error.status !== 409) throw error;
        receipts = receipts.filter(r => r.token !== receipt.token);
        saveReceipts();
        showReceipts();
        await load(error.message);
        return;
      }
      receipts = receipts.filter(r => r.token !== receipt.token);
      saveReceipts();
      showReceipts();
      await load('Purchase undone. The gift is available again.');
    }, true));
    return row;
  }));
}

const previewCache = new Map();

function productImage(url) {
  const page = new URL(url);
  page.hash = '';
  if (!previewCache.has(url)) {
    const endpoint = new URL('https://api.microlink.io/');
    endpoint.searchParams.set('url', page.href);
    endpoint.searchParams.set('video', 'false');
    endpoint.searchParams.set('audio', 'false');
    const preview = fetch(endpoint, { signal: AbortSignal.timeout(8000), referrerPolicy: 'no-referrer' })
      .then(response => response.ok ? response.json() : null)
      .then(result => {
        const image = result?.data?.image?.url;
        return typeof image === 'string' && image.startsWith('https://') ? image : '';
      }).catch(() => '');
    previewCache.set(url, preview);
  }
  return previewCache.get(url);
}

function photoList(value) {
  if (!value) return [];
  return value.startsWith('[') ? JSON.parse(value) : [value];
}

$('#close-viewer').onclick = () => $('#viewer').close();
$('#expanded').referrerPolicy = 'no-referrer';

function card(gift) {
  const item = document.createElement('article');
  const gallery = document.createElement('div');
  gallery.className = 'gallery';
  item.append(gallery);
  function thumbnail(src) {
    const image = document.createElement('img');
    image.alt = '';
    image.referrerPolicy = 'no-referrer';
    const button = action('Expand photo of ' + gift.title, () => {
      $('#expanded').alt = gift.title;
      $('#expanded').src = image.src;
      $('#viewer').showModal();
    });
    button.className = 'thumbnail';
    button.setAttribute('aria-label', button.textContent);
    button.replaceChildren(image);
    button.hidden = true;
    image.onload = () => { button.hidden = false; gallery.classList.add('has-photos'); };
    gallery.append(button);
    image.src = src;
  }
  const photos = photoList(gift.photo);
  photos.forEach(thumbnail);
  if (!photos.length && gift.url) productImage(gift.url).then(url => { if (url) thumbnail(url); });
  const details = document.createElement('div');
  details.className = 'details';
  const heading = document.createElement('h2');
  heading.textContent = gift.title;
  details.append(heading);
  if (gift.url) {
    const source = document.createElement('p');
    source.className = 'product-source';
    source.textContent = new URL(gift.url).hostname.replace(/^www\./, '');
    details.append(source);
  }
  if (gift.notes) {
    const notes = document.createElement('p');
    notes.textContent = gift.notes;
    details.append(notes);
  }
  if (gift.repeatable) {
    const availability = document.createElement('p');
    availability.className = 'product-source';
    availability.textContent = 'Available for more than one shopper';
    details.append(availability);
  }
  const controls = document.createElement('div');
  controls.className = 'actions';
  const link = document.createElement('a');
  link.href = gift.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = 'View product';
  link.className = 'secondary';
  if (gift.url) controls.append(link);
  if (owner) {
    controls.append(action('Edit', () => edit(gift), true), action('Remove', async () => {
      if (!confirm('Remove ' + gift.title + ' from your list?')) return;
      await api({action: 'remove', id: gift.id});
      await load('Gift removed.');
    }, true));
  } else if (!gift.repeatable) {
    controls.append(action('Mark as purchased', async () => {
      if (!confirm('Mark ' + gift.title + ' as purchased?')) return;
      try {
        const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
        await api({action: 'buy', id: gift.id, undoToken: token});
        receipts.push({id: gift.id, title: gift.title, token});
        const persisted = saveReceipts();
        showReceipts();
        await load(persisted ? 'Marked as purchased. You can undo it below.' : 'Marked as purchased. Undo is available below until you leave this page; this browser could not save it.');
      } catch (error) {
        if (error.status !== 409) throw error;
        await load(error.message);
      }
    }));
  }
  details.append(controls);
  item.append(details);
  return item;
}

async function load(message = '') {
  const version = ++loadVersion;
  try {
    const {gifts} = await api();
    if (version !== loadVersion) return;
    $('#tools').hidden = !owner;
    $('#my-list').hidden = !owner;
    $('#list').replaceChildren(...gifts.map(card));
    showReceipts();
    status(message || (gifts.length ? '' : owner ? 'Add your first gift to start your list.' : 'There are no available gifts right now.'));
  } catch (error) {
    if (version !== loadVersion) return;
    if (owner && [401, 403].includes(error.status)) {
      $('#sign-in').hidden = false;
      $('#sign-out').hidden = true;
      $('#tools').hidden = true;
      $('#my-list').hidden = true;
      $('#list').replaceChildren();
    }
    status(error.message);
  }
}

function edit(gift, kind) {
  current = gift;
  form.reset();
  pendingPhotos = [];
  photoRequired = kind === 'photo';
  showPendingPhotos();
  $('#error').textContent = '';
  const labels = { link: 'Add link', photo: 'Add photo', note: 'Add note' };
  $('#heading').textContent = gift ? 'Edit item' : labels[kind];
  for (const [field, type] of [['url', 'link'], ['photo', 'photo'], ['notes', 'note']]) {
    $('#' + field + '-field').hidden = Boolean(kind && kind !== type);
    form.elements[field].required = kind === type && field !== 'photo';
  }
  $('#remove-photo').hidden = !gift?.photo;
  form.elements.repeatable.checked = Boolean(gift?.repeatable);
  for (const field of ['title', 'url', 'notes']) form.elements[field].value = gift?.[field] ?? '';
  dialog.showModal();
}

function showPendingPhotos() {
  const list = $('#pending-photos');
  list.replaceChildren(...pendingPhotos.map((file, index) => {
    const row = document.createElement('li');
    row.append(file.name, ' ', action('Remove', () => {
      pendingPhotos.splice(index, 1);
      showPendingPhotos();
    }, true));
    return row;
  }));
  list.hidden = !pendingPhotos.length;
}

picker.onchange = () => {
  const files = Array.from(picker.files);
  picker.value = '';
  const savedCount = form.elements.remove.checked ? 0 : photoList(current?.photo).length;
  if (savedCount + pendingPhotos.length + files.length > 4) {
    $('#error').textContent = 'You can save up to 4 photos per item.';
    return;
  }
  pendingPhotos.push(...files);
  $('#error').textContent = '';
  showPendingPhotos();
};

async function compress(file) {
  if (file.size > 20 * 1024 * 1024) throw new Error('Choose a photo under 20 MB.');
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose a JPEG, PNG, or WebP photo.');
  const image = await createImageBitmap(file).catch(() => { throw new Error('That photo could not be opened.'); });
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext('2d');
  context.fillStyle = 'white';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const encoded = canvas.toDataURL('image/jpeg', .72);
  if (encoded.length > 700000) throw new Error('Choose a smaller photo.');
  return encoded;
}

async function accountRequest(body) {
  const response = await fetch('/api/oauth', body ? {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)
  } : {});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Sign-in is unavailable.');
  return data;
}

async function openEditor() {
  $('#editor-account').hidden = false;
  const messages = {
    expired: 'That sign-in attempt expired. Please try again.',
    cancelled: 'Google sign-in was cancelled.',
    linked: 'That Google account already has a list. Reopen your invite and choose a different account.',
    invite: 'That invite has expired or already been used. Ask for a new one.',
    unlinked: 'This Google account has no list. Open your one-time invite to connect it.',
    failed: 'Google sign-in failed. Please try again.'
  };
  try {
    const {list: ownList} = await accountRequest();
    if (ownList) {
      list = ownList.slug;
      showListTitle(ownList.name);
      $('#intro').textContent = 'Welcome, ' + ownList.name + '!';
      $('#sign-out').hidden = false;
      await load();
      return;
    }
    $('#sign-in').hidden = false;
    const reason = new URLSearchParams(location.search).get('signin');
    status(Object.hasOwn(messages, reason) ? messages[reason] : 'Sign in to edit your Christmas list.');
  } catch (error) {
    $('#sign-in').hidden = false;
    status(error.message);
  }
}

$('#sign-in').onclick = async () => {
  $('#sign-in').disabled = true;
  try { location.assign((await accountRequest({action: 'start'})).url); }
  catch (error) { status(error.message); $('#sign-in').disabled = false; }
};
$('#sign-out').onclick = async () => {
  $('#sign-out').disabled = true;
  try { await accountRequest({action: 'logout'}); location.replace('/owner'); }
  catch (error) { status(error.message); $('#sign-out').disabled = false; }
};
for (const choice of document.querySelectorAll('[data-kind]')) {
  choice.onclick = () => {
    $('#add-menu').open = false;
    edit(undefined, choice.dataset.kind);
  };
}
$('#cancel').onclick = () => dialog.close();
$('#share').onclick = async () => {
  const url = new URL('/shop', location.origin);
  url.searchParams.set('list', list);
  try { await navigator.clipboard.writeText(url.href); status('Shopper link copied.'); }
  catch { prompt('Copy this shopper link', url.href); }
};
form.onsubmit = async event => {
  event.preventDefault();
  $('#save').disabled = $('#cancel').disabled = true;
  $('#error').textContent = '';
  try {
    const data = new FormData(form);
    const files = [...pendingPhotos];
    if (photoRequired && !files.length) throw new Error('Choose at least one photo.');
    const photos = data.has('remove') ? [] : photoList(current?.photo);
    if (photos.length + files.length > 4) throw new Error('You can save up to 4 photos per item.');
    let photo;
    if (files.length || data.has('remove')) {
      for (const file of files) photos.push(await compress(file));
      photo = photos.length ? JSON.stringify(photos) : '';
    }
    await api({action: 'save', id: current?.id, title: data.get('title'), url: data.get('url'), notes: data.get('notes'), photo, repeatable: form.elements.repeatable.checked});
    dialog.close();
    await load('Item saved to My List.');
  } catch (error) {
    $('#error').textContent = error instanceof TypeError && /fetch|network/i.test(error.message)
      ? 'The editor could not reach the server. Reconnect and try Save item again.' : error.message;
  }
  finally { $('#save').disabled = $('#cancel').disabled = false; }
};
dialog.addEventListener('cancel', event => { if ($('#save').disabled) event.preventDefault(); });
document.addEventListener('visibilitychange', () => { if (!owner && !document.hidden) load(); });
if (owner) openEditor();
else load();
