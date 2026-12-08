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
  const readSavedIds = (key: string): string[] => {
    try {
      const values = JSON.parse(localStorage.getItem(key) || '[]') as unknown;
      return Array.isArray(values) ? values.filter((value): value is string => typeof value === 'string') : [];
    } catch {
      return [];
    }
  };

  const paintGameNightBootControls = (
    params: URLSearchParams,
    gameNightBootView: HTMLElement
  ): void => {
    const cards = [...gameNightBootView.querySelectorAll<HTMLElement>('[data-boot-game-night-card]')];
    const selectedYear = params.get('gy') || 'all';
    const selectedGenres = new Set((params.get('gg') || '').split(',').filter(Boolean));
    const minimumRating = Number(params.get('gr') || 0);
    const order = ['priority', 'votes', 'rating', 'date'].includes(params.get('gs') || '')
      ? params.get('gs')! : 'priority';
    const direction = params.get('gd') === 'asc' ? 'asc' : 'desc';
    const yearDirection = params.get('gyd') === 'asc' ? 'asc' : 'desc';
    const displayMode = params.get('gv') === 'shelves' ? 'shelves' : 'grid';
    const activeView = ['watchlist', 'watched', 'favorites'].includes(params.get('gw') || '')
      ? params.get('gw')! : 'watchlist';
    const netflixOnly = params.get('gx') === '1';
    const search = (params.get('gq') || '').trim().toLocaleLowerCase();
    const watchedIdentities = new Set(
      readSavedIds('cinema-archive-watched-v1').map(id => bootIdentityByUid.get(id) || id)
    );
    const favoriteIdentities = new Set(
      readSavedIds('cinema-archive-favorites-v1').map(id => bootIdentityByUid.get(id) || id)
    );
    const watchedCardCount = cards.filter(card => {
      const uid = card.dataset.bootUid || '';
      return watchedIdentities.has(bootIdentityByUid.get(uid) || uid);
    }).length;
    const favoriteCardCount = cards.filter(card => {
      const uid = card.dataset.bootUid || '';
      return favoriteIdentities.has(bootIdentityByUid.get(uid) || uid);
    }).length;
    const identityFor = (card: HTMLElement) => {
      const uid = card.dataset.bootUid || '';
      return bootIdentityByUid.get(uid) || uid;
    };
    const cardGenres = (card: HTMLElement) => (card.dataset.bootGnGenres || '').split('|').filter(Boolean);
    const genreMatches = (card: HTMLElement, genre: string) =>
      cardGenres(card).some(tag => tag === genre || tag.startsWith(genre + ' '));
    const baseCards = cards.filter(card => {
      const ratingText = card.dataset.bootGnRating || '';
      const rating = ratingText ? Number(ratingText) : null;
      const isWatched = watchedIdentities.has(identityFor(card));
      const isFavorite = favoriteIdentities.has(identityFor(card));
      if (search && !(card.dataset.bootGnSearch || '').includes(search)) return false;
      if (selectedGenres.size && ![...selectedGenres].every(genre => genreMatches(card, genre))) return false;
      if (minimumRating > 0 && (rating === null || !Number.isFinite(rating) || rating < minimumRating)) return false;
      if (netflixOnly && card.dataset.bootGnNetflix !== '1') return false;
      if (activeView === 'watchlist' && isWatched) return false;
      if (activeView === 'watched' && !isWatched) return false;
      if (activeView === 'favorites' && !isFavorite) return false;
      return true;
    });
    const visibleCards = baseCards.filter(card =>
      selectedYear === 'all' || card.dataset.bootGnYear === selectedYear
    );
    const value = (card: HTMLElement, key: string): number | null => {
      const raw = card.dataset[key] || '';
      if (!raw) return null;
      const parsed = Number(raw);
      return Number.isFinite(parsed) ? parsed : null;
    };
    const compare = (a: number | null, b: number | null, dir: number): number => {
      if (a === null && b !== null) return 1;
      if (b === null && a !== null) return -1;
      if (a === null || b === null || a === b) return 0;
      return a > b ? dir : -dir;
    };
    const dir = direction === 'desc' ? -1 : 1;
    const orderedCards = [...cards].sort((a, b) => {
      if (order === 'priority') return (value(a, 'bootGnPriority') || 0) - (value(b, 'bootGnPriority') || 0);
      const metric = order === 'date' ? 'bootGnPremiere'
        : order === 'rating' ? 'bootGnRating' : 'bootGnVotes';
      return compare(value(a, metric), value(b, metric), dir) ||
        (value(a, 'bootGnPriority') || 0) - (value(b, 'bootGnPriority') || 0);
    });
    const visibleSet = new Set(visibleCards);
    orderedCards.forEach(card => { card.hidden = !visibleSet.has(card); });

    const grid = gameNightBootView.querySelector<HTMLElement>('[data-boot-gn-grid]');
    if (grid) {
      if (displayMode === 'grid') {
        grid.dataset.bootGnDisplay = 'grid';
        grid.replaceChildren(...orderedCards);
      } else {
        grid.dataset.bootGnDisplay = 'shelves';
        const groups = new Map<number, HTMLElement[]>();
        for (const card of orderedCards) {
          const year = Number(card.dataset.bootGnYear || 0);
          const group = groups.get(year) || [];
          group.push(card);
          groups.set(year, group);
        }
        const fragment = document.createDocumentFragment();
        const sortedYears = [...groups.keys()].sort((a, b) =>
          yearDirection === 'desc' ? b - a : a - b
        );
        for (const year of sortedYears) {
          const section = document.createElement('section');
          section.className = 'boot-gn-shelf';
          section.dataset.bootGnShelfYear = String(year);
          const heading = document.createElement('h3');
          heading.className = 'boot-gn-shelf-heading';
          heading.textContent = String(year);
          const track = document.createElement('div');
          track.className = 'boot-gn-shelf-track';
          track.append(...(groups.get(year) || []));
          section.hidden = !(groups.get(year) || []).some(card => !card.hidden);
          section.append(heading, track);
          fragment.append(section);
        }
        grid.replaceChildren(fragment);
      }
    }

    gameNightBootView.querySelectorAll<HTMLButtonElement>('[data-boot-gn-year]').forEach(button => {
      const year = button.dataset.bootGnYear || 'all';
      const count = year === 'all' ? baseCards.length
        : baseCards.filter(card => card.dataset.bootGnYear === year).length;
      const active = year === selectedYear;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
      button.hidden = year !== 'all' && count === 0;
      const number = button.querySelector('small');
      if (number) number.textContent = String(count);
    });
    const yearRail = gameNightBootView.querySelector<HTMLElement>('.boot-recommendations-year-row .year-rail');
    if (yearRail) {
      const yearButtons = [...yearRail.querySelectorAll<HTMLButtonElement>('[data-boot-gn-year]:not([data-boot-gn-year="all"])')];
      yearButtons.sort((a, b) => {
        const diff = Number(a.dataset.bootGnYear) - Number(b.dataset.bootGnYear);
        return yearDirection === 'desc' ? -diff : diff;
      });
      yearButtons.forEach(button => yearRail.append(button));
    }
    gameNightBootView.querySelectorAll<HTMLButtonElement>('[data-boot-gn-genre]').forEach(button => {
      const genre = button.dataset.bootGnGenre || '';
      const active = selectedGenres.has(genre);
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    gameNightBootView.querySelectorAll<HTMLButtonElement>('[data-boot-gn-sort]').forEach(button => {
      const active = button.dataset.bootGnSort === order;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    gameNightBootView.querySelectorAll<HTMLButtonElement>('[data-boot-gn-rating]').forEach(button => {
      const active = Number(button.dataset.bootGnRating) === minimumRating;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    gameNightBootView.querySelectorAll<HTMLButtonElement>('[data-boot-gn-view]').forEach(button => {
      const active = button.dataset.bootGnView === displayMode;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    gameNightBootView.querySelectorAll<HTMLButtonElement>('[data-boot-gn-watch]').forEach(button => {
      const active = button.dataset.bootGnWatch === activeView;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
      if (button.dataset.bootGnWatch === 'watchlist') button.textContent = 'لم أشاهدها · ' + (cards.length - watchedCardCount);
      else if (button.dataset.bootGnWatch === 'watched') button.textContent = 'شاهدتها · ' + watchedCardCount;
      else button.textContent = 'المفضلة · ' + favoriteCardCount;
    });
    const netflixButton = gameNightBootView.querySelector<HTMLButtonElement>('[data-boot-gn-netflix]');
    if (netflixButton) {
      netflixButton.classList.toggle('active', netflixOnly);
      netflixButton.setAttribute('aria-pressed', String(netflixOnly));
    }
    const searchInput = gameNightBootView.querySelector<HTMLInputElement>('[data-boot-gn-query]');
    if (searchInput && searchInput.value !== (params.get('gq') || '')) searchInput.value = params.get('gq') || '';
    const yearDirectionButton = gameNightBootView.querySelector<HTMLButtonElement>('[data-boot-gn-year-direction]');
    if (yearDirectionButton) {
      yearDirectionButton.textContent = yearDirection === 'desc' ? 'الأحدث ↓' : 'الأقدم ↑';
      yearDirectionButton.setAttribute('aria-label', yearDirection === 'desc'
        ? 'الأحدث — عكس ترتيب السنوات' : 'الأقدم — عكس ترتيب السنوات');
    }
    const clearButton = gameNightBootView.querySelector<HTMLButtonElement>('[data-boot-gn-clear]');
    if (clearButton) clearButton.hidden = !(
      selectedYear !== 'all' || selectedGenres.size || minimumRating > 0 ||
      netflixOnly || search
    );
    const visibleCount = gameNightBootView.querySelector<HTMLElement>('[data-boot-gn-visible-count]');
    if (visibleCount) visibleCount.textContent = String(visibleCards.length);
    gameNightBootView.querySelectorAll<HTMLElement>('[data-boot-recommendation-count]').forEach(count => {
      count.textContent = String(cards.length);
    });
    const empty = gameNightBootView.querySelector<HTMLElement>('[data-boot-gn-empty]');
    if (empty) empty.hidden = visibleCards.length !== 0;
    const description = gameNightBootView.querySelector<HTMLElement>('[data-boot-gn-sort-description]');
    if (description) {
      description.textContent = order === 'priority' ? 'مرتبة حسب الأقرب لأجواء Game Night'
        : order === 'votes' ? 'مرتبة حسب عدد أصوات IMDb · ' + (direction === 'desc' ? 'الأعلى أولًا' : 'الأقل أولًا')
        : order === 'rating' ? 'مرتبة حسب تقييم IMDb · ' + (direction === 'desc' ? 'الأعلى أولًا' : 'الأقل أولًا')
        : 'مرتبة حسب تاريخ الإصدار · ' + (direction === 'desc' ? 'الأحدث أولًا' : 'الأقدم أولًا');
    }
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
      if (gameNightActive) paintGameNightBootControls(params, gameNightBootView);
      if (gameNightActive) {
        const visibleCards = [...gameNightBootView.querySelectorAll<HTMLElement>('[data-boot-game-night-card]')]
          .filter(card => !card.hidden);
        visibleCards.forEach((card, index) => {
          const poster = card.querySelector<HTMLImageElement>('img');
          if (poster) {
            poster.loading = index < 14 ? 'eager' : 'lazy';
            poster.fetchPriority = index < 8 ? 'high' : index < 14 ? 'auto' : 'low';
          }
        });
      }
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

    if (button.dataset.bootGnYear !== undefined) {
      if (button.dataset.bootGnYear === 'all') params.delete('gy');
      else params.set('gy', button.dataset.bootGnYear);
      saveRoute(params);
      return;
    }

    if (button.dataset.bootGnGenre !== undefined) {
      const selected = new Set((params.get('gg') || '').split(',').filter(Boolean));
      const genre = button.dataset.bootGnGenre;
      if (selected.has(genre)) selected.delete(genre);
      else selected.add(genre);
      if (selected.size) params.set('gg', [...selected].join(','));
      else params.delete('gg');
      saveRoute(params);
      return;
    }

    if (button.dataset.bootGnSort) {
      const current = params.get('gs') || 'priority';
      if (current === button.dataset.bootGnSort && current !== 'priority') {
        params.set('gd', (params.get('gd') || 'desc') === 'desc' ? 'asc' : 'desc');
      } else {
        params.set('gs', button.dataset.bootGnSort);
        params.delete('gd');
      }
      saveRoute(params);
      return;
    }

    if (button.dataset.bootGnRating !== undefined) {
      if (Number(button.dataset.bootGnRating) > 0) params.set('gr', button.dataset.bootGnRating);
      else params.delete('gr');
      saveRoute(params);
      return;
    }

    if (button.dataset.bootGnView) {
      if (button.dataset.bootGnView === 'grid') params.delete('gv');
      else params.set('gv', button.dataset.bootGnView);
      saveRoute(params);
      return;
    }

    if (button.dataset.bootGnWatch) {
      if (button.dataset.bootGnWatch === 'watchlist') params.delete('gw');
      else params.set('gw', button.dataset.bootGnWatch);
      saveRoute(params);
      return;
    }

    if (button.hasAttribute('data-boot-gn-netflix')) {
      if (params.get('gx') === '1') params.delete('gx');
      else params.set('gx', '1');
      saveRoute(params);
      return;
    }

    if (button.hasAttribute('data-boot-gn-year-direction')) {
      params.set('gyd', (params.get('gyd') || 'desc') === 'desc' ? 'asc' : 'desc');
      saveRoute(params);
      return;
    }

    if (button.hasAttribute('data-boot-gn-clear')) {
      ['gy','gg','gs','gd','gr','gv','gw','gx','gyd','gq'].forEach(key => params.delete(key));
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
    if (!(target instanceof HTMLInputElement)) return;
    const params = routeParams();
    if (target.matches('[data-boot-gn-query]')) {
      const query = target.value.trim();
      if (query) params.set('gq', query);
      else params.delete('gq');
      saveRoute(params);
      return;
    }
    if (!target.matches('[data-boot-query]')) return;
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