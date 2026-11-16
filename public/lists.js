const $ = selector => document.querySelector(selector);
const status = message => { $('#status').textContent = message; };
let adminKey = '';

async function request(body, admin = false) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (admin) headers.Authorization = 'Bearer ' + adminKey;
  const response = await fetch('/api/gifts?mode=lists' + (admin ? '&admin=1' : ''), {
    method: body ? 'POST' : 'GET',
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Please try again.');
  return data;
}

async function run(button, task) {
  button.disabled = true;
  status('');
  try { await task(); } catch (error) { status(error.message); }
  finally { button.disabled = false; }
}

function actionButton(label, task) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.onclick = () => run(button, task);
  return button;
}

function showLink(token, slug) {
  const url = new URL('/setup.html', location.origin);
  url.hash = token;
  const output = $('#generated-link');
  output.value = url.href;
  output.dataset.slug = slug;
  $('#generated').hidden = false;
  output.focus();
  output.select();
}

function renderLists(lists) {
  $('#managed-lists').replaceChildren(...lists.map(list => {
    const row = document.createElement('article');
    const heading = document.createElement('h3');
    heading.textContent = list.name;
    const pending = Number(list.token_expires) > Date.now();
    const state = document.createElement('p');
    state.textContent = pending ? 'One-time link pending' : list.active ? 'Active' : 'Awaiting setup';
    const actions = document.createElement('div');
    actions.className = 'actions';
    actions.append(actionButton(list.active ? 'Create reset link' : 'Create new invite link', async () => {
      const {token} = await request({action: 'renew', slug: list.slug}, true);
      showLink(token, list.slug);
      await refresh();
    }));
    if (pending) actions.append(actionButton('Revoke link', async () => {
      await request({action: 'revoke', slug: list.slug}, true);
      if ($('#generated-link').dataset.slug === list.slug) {
        $('#generated-link').value = '';
        $('#generated').hidden = true;
      }
      await refresh();
      status('Link revoked.');
    }));
    row.append(heading, state, actions);
    return row;
  }));
}

async function refresh() {
  const {lists} = await request(undefined, true);
  renderLists(lists);
}

const login = $('#admin-login');
if (login) {
  login.onsubmit = event => {
    event.preventDefault();
    run(event.submitter, async () => {
      adminKey = login.elements.key.value;
      await refresh();
      login.reset();
      login.hidden = true;
      $('#management').hidden = false;
      $('#invite').elements.name.focus();
    });
  };
  const invite = $('#invite');
  invite.onsubmit = event => {
    event.preventDefault();
    run(event.submitter, async () => {
      const {token, slug} = await request({action: 'invite', name: invite.elements.name.value}, true);
      showLink(token, slug);
      invite.reset();
      await refresh();
    });
  };
  $('#copy-link').onclick = () => run($('#copy-link'), async () => {
    const output = $('#generated-link');
    try {
      await navigator.clipboard.writeText(output.value);
      status('Link copied.');
    } catch {
      output.focus();
      output.select();
      status('Copy the selected link.');
    }
  });
}

const setup = $('#setup');
if (setup) {
  const token = location.hash.slice(1);
  request({action: 'inspect', token}).then(({name}) => {
    $('#setup-name').textContent = name + "'s Christmas List";
    status('');
    setup.hidden = false;
  }).catch(error => status(error.message));
  setup.onsubmit = event => {
    event.preventDefault();
    run(event.submitter, async () => {
      const key = setup.elements.key.value;
      if (key !== setup.elements.confirmation.value) throw new Error('Enter the same password in both fields.');
      const {slug} = await request({action: 'set-key', token, key});
      history.replaceState(null, '', location.pathname);
      setup.reset();
      setup.hidden = true;
      const link = $('#open-editor');
      link.href = '/owner?list=' + encodeURIComponent(slug);
      link.hidden = false;
      link.focus();
      status('Your password is ready.');
    });
  };
}
