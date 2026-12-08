import './app.css';

function installBootNavigationBridge(): void {
  const shell = document.querySelector<HTMLElement>('.boot-first-paint');
  if (!shell) return;

  let showAllGenres = false;
  let clearWatchedArmed = false;
  let clearWatchedArmedMode = '';
  let clearWatchedTimer = 0;

  type BootIdentityRecord = {
    uid: string;
    title: string;
    year: number;
    kind: string;
    catalogSection: string;
    workIdentity?: string;
  };
  const bootRecords: BootIdentityRecord[] = (() => {
    try {
      const source = document.getElementById('cinema-boot-data')?.textContent || '';
      const payload = JSON.parse(source) as { records?: BootIdentityRecord[] };
      return Array.isArray(payload.records) ? payload.records : [];
    } catch {
      return [];
    }
  })();
  const bootIdentityByUid = new Map<string, string>();
  const bootIdentitiesByMode = new Map<string, Set<string>>();
  for (const record of bootRecords) {
    const identity = record.workIdentity ||
      `${record.kind}|${record.title.toLowerCase()}|${record.year}`;
    bootIdentityByUid.set(record.uid, identity);
    const sectionIdentities = bootIdentitiesByMode.get(record.catalogSection) || new Set<string>();
    sectionIdentities.add(identity);
    bootIdentitiesByMode.set(record.catalogSection, sectionIdentities);
  }

  const readSavedWatchedIds = (): string[] => {
    try {
      const values = JSON.parse(localStorage.getItem('cinema-archive-watched-v1') || '[]') as unknown;
      return Array.isArray(values) ? values.filter((value): value is string => typeof value === 'string') : [];
    } catch {
      return [];
    }
  };

  const watchedIdentitiesForMode = (sectionMode: string): Set<string> => {
    const sectionIdentities = bootIdentitiesByMode.get(sectionMode) || new Set<string>();
    const savedIdentities = new Set(readSavedWatchedIds().map(id => bootIdentityByUid.get(id) || id));
    return new Set([...sectionIdentities].filter(identity => savedIdentities.has(identity)));
  };
  const routeParams = () => new URLSearchParams(location.hash.slice(1));
  const readStorageFlag = (key: string): boolean => {
    try { return localStorage.getItem(key) === '1'; } catch { return false; }
  };
  const paintSelection = () => {
    const params = routeParams();
    const rawMode = params.get('t') || params.get('mode') || 'series';
    const mode = rawMode === 'popularity'
      ? 'popularity-' + (params.get('pm') === 'series' ? 'series' : 'movie')
      : rawMode;
    const selectedMode = params.get('gn') === '1' ? 'game-night' : mode;
    if (clearWatchedArmed && clearWatchedArmedMode !== mode) {
      clearWatchedArmed = false;
      clearWatchedArmedMode = '';
      window.clearTimeout(clearWatchedTimer);
      clearWatchedTimer = 0;
    }
    const query = params.get('q') || '';
    shell.querySelectorAll<HTMLButtonElement>('[data-boot-mode]').forEach(button => {
      const active = button.dataset.bootMode === selectedMode ||
        (selectedMode === 'popularity-series' && button.dataset.bootMode === 'popularity-movie');
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    const selectedYear = params.get('y') || params.get('year') || 'all';
    shell.querySelectorAll<HTMLButtonElement>('[data-boot-year]').forEach(button => {
      const active = button.dataset.bootYear === selectedYear;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    const selectedGenres = new Set((params.get('g') || params.get('genres') || '').split(',').filter(Boolean));
    const genreButtons = [...shell.querySelectorAll<HTMLButtonElement>('[data-boot-genre]')];
    genreButtons.forEach((button, index) => {
      const active = selectedGenres.has(button.dataset.bootGenre || '');
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
      button.hidden = !showAllGenres && index >= 14;
    });
    const moreGenres = shell.querySelector<HTMLButtonElement>('[data-boot-genre-more]');
    if (moreGenres) {
      moreGenres.textContent = showAllGenres ? 'أقل −' : 'المزيد +';
      moreGenres.setAttribute('aria-expanded', String(showAllGenres));
    }

    const selectedSort = params.get('s') || params.get('sort') || 'votes';
    shell.querySelectorAll<HTMLButtonElement>('[data-boot-sort]').forEach(button => {
      const active = button.dataset.bootSort === selectedSort;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
      if (button.dataset.bootSort === 'votes') {
        button.textContent = mode.startsWith('popularity-') ? 'الإشارة' : 'الأصوات';
      }
    });

    const selectedRating = Number(params.get('r') || params.get('rating') || 0);
    shell.querySelectorAll<HTMLButtonElement>('[data-boot-rating]').forEach(button => {
      const active = Number(button.dataset.bootRating) === selectedRating;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    const selectedView = params.get('v') || params.get('view') || 'grid';
    shell.querySelectorAll<HTMLButtonElement>('[data-boot-view]').forEach(button => {
      const active = button.dataset.bootView === selectedView;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    const selectedDirection = (params.get('d') || params.get('dir')) === 'asc' ? 'asc' : 'desc';
    const directionButton = shell.querySelector<HTMLButtonElement>('[data-boot-direction]');
    if (directionButton) {
      directionButton.textContent = selectedDirection === 'desc' ? 'الأحدث ↓' : 'الأقدم ↑';
      directionButton.setAttribute('aria-label', selectedDirection === 'desc'
        ? 'الأحدث — عكس ترتيب السنوات' : 'الأقدم — عكس ترتيب السنوات');
    }

    const savedWatchedIdentities = new Set(
      readSavedWatchedIds().map(id => bootIdentityByUid.get(id) || id)
    );
    shell.querySelectorAll<HTMLButtonElement>('[data-boot-watched-action]').forEach(button => {
      const uid = button.closest<HTMLElement>('[data-boot-uid]')?.dataset.bootUid || '';
      const identity = bootIdentityByUid.get(uid) || uid;
      const active = !!uid && savedWatchedIdentities.has(identity);
      button.classList.toggle('active', active);
      button.textContent = active ? '✓' : '○';
      button.setAttribute('aria-label', active ? 'إلغاء المشاهدة' : 'تمييز كمشاهَد');
      button.setAttribute('aria-pressed', String(active));
    });
    const gameNightBootView = shell.querySelector<HTMLElement>('[data-boot-recommendations]');
    if (gameNightBootView) {
      const gameNightActive = selectedMode === 'game-night';
      gameNightBootView.hidden = !gameNightActive;
      gameNightBootView.setAttribute('aria-hidden', String(!gameNightActive));
      let visibleRecommendations = 0;
      gameNightBootView.querySelectorAll<HTMLElement>('[data-boot-game-night-card]').forEach(card => {
        const uid = card.dataset.bootUid || '';
        const identity = bootIdentityByUid.get(uid) || uid;
        const watched = gameNightActive && savedWatchedIdentities.has(identity);
        card.hidden = watched;
        if (!watched) {
          if (gameNightActive) {
            const poster = card.querySelector<HTMLImageElement>('img');
            if (poster) {
              poster.loading = visibleRecommendations < 14 ? 'eager' : 'lazy';
              poster.fetchPriority = visibleRecommendations < 8 ? 'high' : 'auto';
            }
          }
          visibleRecommendations++;
        }
      });
      gameNightBootView.querySelectorAll<HTMLElement>('[data-boot-recommendation-count]').forEach(count => {
        count.textContent = String(visibleRecommendations);
      });
    }
    const hideWatched = readStorageFlag('cinema-archive-hide-watched-v1');
    const onlyWatched = readStorageFlag('cinema-archive-only-watched-v1');
    shell.querySelectorAll<HTMLButtonElement>('[data-boot-watch]').forEach(button => {
      const active = button.dataset.bootWatch === 'hide' ? hideWatched : onlyWatched;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    const clearWatchedButton = shell.querySelector<HTMLButtonElement>('[data-boot-clear-watched]');
    if (clearWatchedButton) {
      const watchedCount = selectedMode === 'game-night' ? 0 : watchedIdentitiesForMode(mode).size;
      clearWatchedButton.hidden = false;
      clearWatchedButton.disabled = watchedCount === 0;
      clearWatchedButton.textContent = clearWatchedArmed
        ? 'اضغط للتأكيد'
        : `إلغاء المشاهدات · ${watchedCount}`;
      clearWatchedButton.classList.toggle('clear-armed', clearWatchedArmed);
    }
    const netflixButton = shell.querySelector<HTMLButtonElement>('[data-boot-netflix]');
    if (netflixButton) {
      const active = params.get('n') === '1' || params.get('netflixOnly') === '1';
      netflixButton.classList.toggle('active', active);
      netflixButton.setAttribute('aria-pressed', String(active));
      netflixButton.hidden = mode !== 'series' && mode !== 'movie';
    }

    const selectedPopularityCategory = params.get('pc') || params.get('popularityCategory') || 'all';
    shell.querySelectorAll<HTMLButtonElement>('[data-boot-popularity-category]').forEach(button => {
      const active = button.dataset.bootPopularityCategory === selectedPopularityCategory;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    const popularityTabs = shell.querySelector<HTMLElement>('[data-boot-popularity-tabs]');
    if (popularityTabs) popularityTabs.hidden = !mode.startsWith('popularity-');
    const popularityCategories = shell.querySelector<HTMLElement>('[data-boot-popularity-categories]');
    if (popularityCategories) popularityCategories.hidden = !mode.startsWith('popularity-');

    const searchInput = shell.querySelector<HTMLInputElement>('[data-boot-query]');
    if (searchInput && searchInput.value !== query) searchInput.value = query;
    const yearRow = shell.querySelector<HTMLElement>('.year-row');
    if (yearRow) yearRow.hidden = !!query.trim() || selectedMode === 'game-night';
    const archive = shell.querySelector<HTMLElement>('[data-boot-archive]');
    if (archive) archive.hidden = selectedMode === 'game-night';

    const clearButton = shell.querySelector<HTMLButtonElement>('[data-boot-clear]');
    if (clearButton) clearButton.hidden = !(
      selectedGenres.size || selectedRating || selectedSort !== 'votes' ||
      selectedView !== 'grid' || selectedDirection !== 'desc' || query.trim() ||
      params.get('n') === '1' || selectedPopularityCategory !== 'all' ||
      hideWatched || onlyWatched
    );
    const resultTitle = shell.querySelector<HTMLElement>('[data-boot-result-title]');
    if (resultTitle) {
      resultTitle.textContent = query.trim() ? 'نتائج البحث في كل المكتبة'
        : selectedMode === 'game-night' ? 'Game Night'
        : selectedMode === 'movie' ? 'أرشيف الأفلام'
        : selectedMode === 'netflix-series' ? 'مسلسلات Netflix'
        : selectedMode === 'netflix-movie' ? 'أفلام Netflix'
        : selectedMode === 'other-movies' ? 'أفلام أخرى'
        : selectedMode.startsWith('popularity-') ? 'الشعبية العالمية'
        : 'أرشيف المسلسلات';
    }
  };

  const saveRoute = (params: URLSearchParams) => {
    const hash = params.toString();
    history.replaceState(history.state, '', location.pathname + location.search + (hash ? '#' + hash : ''));
    paintSelection();
  };

  // The complete first-paint controls remain interactive while the application
  // chunk downloads. State is written to the route and consumed by App.svelte.
  shell.addEventListener('click', event => {
    const target = event.target;
    const button = target instanceof Element ? target.closest<HTMLButtonElement>('button') : null;
    if (!button || !shell.contains(button)) return;

    if (button.hasAttribute('data-boot-genre-more')) {
      showAllGenres = !showAllGenres;
      paintSelection();
      return;
    }

    if (button.hasAttribute('data-boot-clear-watched')) {
      const params = routeParams();
      const rawMode = params.get('t') || params.get('mode') || 'series';
      const sectionMode = rawMode === 'popularity'
        ? 'popularity-' + (params.get('pm') === 'series' ? 'series' : 'movie')
        : rawMode;
      if (params.get('gn') === '1') return;
      if (!clearWatchedArmed || clearWatchedArmedMode !== sectionMode) {
        clearWatchedArmed = true;
        clearWatchedArmedMode = sectionMode;
        window.clearTimeout(clearWatchedTimer);
        clearWatchedTimer = window.setTimeout(() => {
          clearWatchedArmed = false;
          clearWatchedArmedMode = '';
          clearWatchedTimer = 0;
          paintSelection();
        }, 3500);
        paintSelection();
        return;
      }

      const sectionIdentities = bootIdentitiesByMode.get(sectionMode) || new Set<string>();
      const nextWatchedIds = readSavedWatchedIds().filter(id =>
        !sectionIdentities.has(bootIdentityByUid.get(id) || id)
      );
      try {
        localStorage.setItem('cinema-archive-watched-v1', JSON.stringify(nextWatchedIds));
      } catch {
        return;
      }
      window.clearTimeout(clearWatchedTimer);
      clearWatchedTimer = 0;
      clearWatchedArmed = false;
      clearWatchedArmedMode = '';
      paintSelection();
      return;
    }

    if (button.dataset.bootWatch) {
      const hideKey = 'cinema-archive-hide-watched-v1';
      const onlyKey = 'cinema-archive-only-watched-v1';
      const key = button.dataset.bootWatch === 'hide' ? hideKey : onlyKey;
      const otherKey = key === hideKey ? onlyKey : hideKey;
      try {
        const next = localStorage.getItem(key) !== '1';
        localStorage.setItem(key, next ? '1' : '0');
        if (next) localStorage.setItem(otherKey, '0');
      } catch {}
      paintSelection();
      return;
    }

    const params = routeParams();
    if (button.dataset.bootMode) {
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
      if (button.dataset.bootYear === 'all') {
        params.delete('y');
        params.delete('year');
      } else {
        params.set('y', button.dataset.bootYear);
        params.delete('year');
      }
      saveRoute(params);
      return;
    }

    if (button.dataset.bootGenre !== undefined) {
      const selected = new Set((params.get('g') || '').split(',').filter(Boolean));
      const genre = button.dataset.bootGenre;
      if (selected.has(genre)) selected.delete(genre);
      else selected.add(genre);
      if (selected.size) params.set('g', [...selected].join(','));
      else params.delete('g');
      saveRoute(params);
      return;
    }

    if (button.dataset.bootSort) {
      const current = params.get('s') || params.get('sort') || 'votes';
      if (current === button.dataset.bootSort) {
        params.set('d', (params.get('d') || params.get('dir') || 'desc') === 'desc' ? 'asc' : 'desc');
      } else {
        params.set('s', button.dataset.bootSort);
        params.delete('sort');
        params.delete('d');
        params.delete('dir');
      }
      saveRoute(params);
      return;
    }

    if (button.dataset.bootRating !== undefined) {
      if (Number(button.dataset.bootRating) > 0) params.set('r', button.dataset.bootRating);
      else params.delete('r');
      params.delete('rating');
      saveRoute(params);
      return;
    }

    if (button.dataset.bootView) {
      if (button.dataset.bootView === 'grid') params.delete('v');
      else params.set('v', button.dataset.bootView);
      params.delete('view');
      saveRoute(params);
      return;
    }

    if (button.hasAttribute('data-boot-direction')) {
      params.set('d', (params.get('d') || 'desc') === 'desc' ? 'asc' : 'desc');
      saveRoute(params);
      return;
    }

    if (button.hasAttribute('data-boot-netflix')) {
      if (params.get('n') === '1') params.delete('n');
      else params.set('n', '1');
      saveRoute(params);
      return;
    }

    if (button.dataset.bootPopularityCategory) {
      if (button.dataset.bootPopularityCategory === 'all') params.delete('pc');
      else params.set('pc', button.dataset.bootPopularityCategory);
      saveRoute(params);
      return;
    }

    if (button.hasAttribute('data-boot-clear')) {
      ['g','r','s','sort','v','view','d','dir','q','n','netflixOnly','pc','popularityCategory'].forEach(key => params.delete(key));
      try {
        localStorage.setItem('cinema-archive-hide-watched-v1', '0');
        localStorage.setItem('cinema-archive-only-watched-v1', '0');
      } catch {}
      saveRoute(params);
    }
  }, true);

  shell.addEventListener('input', event => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || !target.matches('[data-boot-query]')) return;
    const params = routeParams();
    const query = target.value.trim();
    if (query) params.set('q', query);
    else params.delete('q');
    saveRoute(params);
  });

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