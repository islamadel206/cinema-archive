import './app.css';

function installBootNavigationBridge(): void {
  const shell = document.querySelector<HTMLElement>('.boot-first-paint');
  if (!shell) return;

  const routeParams = () => new URLSearchParams(location.hash.slice(1));
  const paintSelection = () => {
    const params = routeParams();
    const rawMode = params.get('t') || params.get('mode') || 'series';
    const mode = rawMode === 'popularity'
      ? 'popularity-' + (params.get('pm') === 'series' ? 'series' : 'movie')
      : rawMode;
    const selectedMode = params.get('gn') === '1' ? 'game-night' : mode;
    shell.querySelectorAll<HTMLButtonElement>('[data-boot-mode]').forEach(button => {
      button.classList.toggle('active', button.dataset.bootMode === selectedMode);
    });
    const selectedYear = params.get('y') || params.get('year') || 'all';
    shell.querySelectorAll<HTMLButtonElement>('[data-boot-year]').forEach(button => {
      const active = button.dataset.bootYear === selectedYear;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  };

  const saveRoute = (params: URLSearchParams) => {
    const hash = params.toString();
    history.replaceState(history.state, '', location.pathname + location.search + (hash ? '#' + hash : ''));
    paintSelection();
  };

  // The first-paint tab and year controls stay usable while the full Svelte
  // bundle downloads. The selected route is then read synchronously by App.svelte.
  shell.addEventListener('click', event => {
    const target = event.target;
    const button = target instanceof Element ? target.closest<HTMLButtonElement>('button') : null;
    if (!button || !shell.contains(button)) return;

    if (button.dataset.bootMode) {
      const params = routeParams();
      const mode = button.dataset.bootMode;
      if (mode === 'game-night') {
        params.set('gn', '1');
      } else {
        params.delete('gn');
        params.delete('mode');
        params.delete('pc');
        if (mode === 'series') {
          params.delete('t');
          params.delete('pm');
        } else if (mode.startsWith('popularity-')) {
          params.set('t', 'popularity');
          params.set('pm', mode === 'popularity-series' ? 'series' : 'movie');
        } else {
          params.set('t', mode);
          params.delete('pm');
        }
      }
      saveRoute(params);
      return;
    }

    if (button.dataset.bootYear !== undefined) {
      const params = routeParams();
      if (button.dataset.bootYear === 'all') {
        params.delete('y');
        params.delete('year');
      } else {
        params.set('y', button.dataset.bootYear);
        params.delete('year');
      }
      saveRoute(params);
    }
  }, true);

  paintSelection();
}

installBootNavigationBridge();
performance.mark('cinema-bootstrap-started');

// Start the interactive application as soon as the HTML shell is parsed.
// Waiting for an image decode here delayed every control even though the
// complete archive snapshot and first posters are already present in index.html.
void import('./main').catch(error => {
  console.error('[CINÉMA ARCHIVE] The interactive archive could not start.', error);
  const shell = document.querySelector<HTMLElement>('.boot-first-paint');
  if (!shell) return;
  shell.setAttribute('data-start-error', 'true');
  let notice = shell.querySelector<HTMLElement>('.boot-start-error');
  if (!notice) {
    notice = document.createElement('p');
    notice.className = 'boot-start-error';
    notice.setAttribute('role', 'alert');
    notice.textContent = 'تعذر تشغيل التفاعل. أعد تحميل الصفحة للمحاولة مرة أخرى.';
    shell.prepend(notice);
  }
});
