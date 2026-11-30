import './app.css';

const appTarget = document.getElementById('app');
const firstPoster = appTarget?.querySelector<HTMLImageElement>(
  '.boot-first-paint img[fetchpriority="high"]'
);

function waitForFirstPoster(): Promise<void> {
  if (!firstPoster) return Promise.resolve();

  return new Promise(resolve => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      resolve();
    };
    const timeoutId = window.setTimeout(finish, 850);
    // The pre-rendered HTML already contains the first posters. Let the browser
    // decode one before loading/evaluating Svelte and mounting the live app.
    void firstPoster.decode().then(finish, finish);
  });
}

function yieldOnePaint(): Promise<void> {
  return new Promise(resolve => {
    requestAnimationFrame(() => window.setTimeout(resolve, 0));
  });
}

void waitForFirstPoster()
  .then(() => {
    performance.mark('cinema-first-poster-decoded');
    return yieldOnePaint();
  })
  .then(() => import('./main'))
  .catch(error => {
    console.error('[CINÉMA ARCHIVE] The interactive archive could not start.', error);
  });
