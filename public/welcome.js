const opening = document.querySelector('#christmas-opening');
const choosingEditor = new URLSearchParams(location.search).get('choose') === 'owner';
const choices = document.querySelector('.list-choices');
const listStatus = document.querySelector('#list-status');
if (choosingEditor) {
  const welcome = document.querySelector('.welcome');
  welcome.querySelector('p').textContent = 'Which list would you like to edit?';
  const back = welcome.querySelector('.editor-hint a');
  back.href = '/';
  back.textContent = 'Back to welcome page';
  const manage = document.createElement('a');
  manage.className = 'secondary';
  manage.href = '/manage.html';
  manage.textContent = 'Manage lists';
  back.after(' ', manage);
}
fetch('/api/gifts?mode=lists').then(async response => {
  if (!response.ok) throw new Error('Unable to load lists');
  const {lists} = await response.json();
  choices.replaceChildren(...lists.map(({slug, name}) => {
    const link = document.createElement('a');
    link.className = 'welcome-button';
    link.href = (choosingEditor ? '/owner' : '/shop') + '?list=' + encodeURIComponent(slug);
    link.textContent = name + "'s Christmas List";
    return link;
  }));
  listStatus.hidden = true;
}).catch(() => {
  listStatus.textContent = 'The lists could not be loaded. Refresh to try again.';
});
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let alreadySeen = false;
try { alreadySeen = sessionStorage.getItem('christmas-opening-seen') === 'yes'; } catch {}
if (!choosingEditor && !reducedMotion.matches && !alreadySeen) {
  const snow = opening.querySelector('.opening-snow');
  for (let i = 0; i < 96; i++) {
    const flake = document.createElement('i');
    flake.style.cssText = `--x:${i * 37 % 100}%;--size:${2 + i % 6}px;--duration:${1.8 + i % 9 * .2}s;--delay:-${i % 13 * .3}s`;
    snow.append(flake);
  }
  let finished = false;
  let timer;
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    try { sessionStorage.setItem('christmas-opening-seen', 'yes'); } catch {}
    opening.close();
    document.querySelector('.welcome-button, .editor-hint a')?.focus({preventScroll:true});
  };
  opening.querySelector('button').onclick = finish;
  opening.addEventListener('cancel', event => { event.preventDefault(); finish(); });
  reducedMotion.addEventListener('change', finish, {once:true});
  opening.showModal();
  timer = setTimeout(() => {
    opening.classList.add('leaving');
    timer = setTimeout(finish, 500);
  }, 3000);
}
