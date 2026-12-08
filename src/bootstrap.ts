import './app.css';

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
