const opening = document.querySelector('#christmas-opening');
const choices = document.querySelector('.list-choices');
const listStatus = document.querySelector('#list-status');
const search = document.querySelector('#list-search');
fetch('/api/gifts?mode=lists').then(async response => {
  if (!response.ok) throw new Error('Unable to load lists');
  const {lists} = await response.json();
  const entries = lists.map(({slug, name}) => {
    const link = document.createElement('a');
    link.className = 'welcome-button';
    link.href = '/shop?list=' + encodeURIComponent(slug);
    link.textContent = name + "'s Christmas List";
    return {link, name: name.toLocaleLowerCase()};
  });
  choices.replaceChildren(...entries.map(({link}) => link));
  function filterLists() {
    const term = search.value.trim().toLocaleLowerCase();
    let matches = 0;
    for (const {link, name} of entries) {
      link.hidden = !name.includes(term);
      if (!link.hidden) matches++;
    }
    listStatus.textContent = matches ? '' : 'No lists match your search.';
  }
  if (entries.length > 4) {
    search.closest('label').hidden = false;
    choices.classList.add('many-lists');
    search.addEventListener('input', filterLists);
    filterLists();
  } else {
    listStatus.textContent = entries.length ? '' : 'No lists are available yet.';
  }
}).catch(() => {
  listStatus.textContent = 'The lists could not be loaded. Refresh to try again.';
});
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let alreadySeen = false;
try { alreadySeen = sessionStorage.getItem('christmas-opening-seen') === 'yes'; } catch {}
if (!reducedMotion.matches && !alreadySeen) {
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
