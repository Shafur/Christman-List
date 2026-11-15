const opening = document.querySelector('#christmas-opening');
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
    document.querySelector('.welcome-button').focus({preventScroll:true});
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
