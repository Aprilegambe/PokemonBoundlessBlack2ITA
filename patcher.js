(() => {
  'use strict';
  const input = document.getElementById('rom');
  const drop = document.querySelector('.drop');
  const button = document.getElementById('patchBtn');
  if (!input || !drop || !button) return;

  const maxSize = 512 * 1024 * 1024;
  const $ = id => document.getElementById(id);
  let selected = null;
  let resultUrl = null;
  let worker = null;
  let running = false;
  let completed = false;
  const applyLabel = button.textContent.trim();

  const status = (text, success = false, error = false) => {
    const el = $('status');
    el.textContent = text;
    el.className = `status${success ? ' success' : error ? ' error' : ''}`;
  };

  const updateProgress = (text, percent) => {
    $('progressText').textContent = text;
    $('progressPercent').textContent = `${percent}%`;
    $('progressBar').style.width = `${percent}%`;
  };

  const choose = file => {
    if (running) return;
    selected = file || null;
    $('selected').textContent = selected ? `${selected.name} · ${(selected.size / 1048576).toFixed(1)} MiB` : '';
    completed = false;
    button.dataset.mode = 'apply';
    button.textContent = applyLabel;
    button.disabled = !selected || selected.size > maxSize || button.dataset.patchReady !== 'true';
    $('progressWrap').style.display = 'none';
    status(selected && selected.size > maxSize ? 'Il file supera il limite di 512 MiB.' : '');
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = null;
  };

  input.addEventListener('change', () => choose(input.files[0]));
  for (const event of ['dragenter', 'dragover']) {
    drop.addEventListener(event, e => { e.preventDefault(); drop.classList.add('drag'); });
  }
  for (const event of ['dragleave', 'drop']) {
    drop.addEventListener(event, e => { e.preventDefault(); drop.classList.remove('drag'); });
  }
  drop.addEventListener('drop', e => choose(e.dataTransfer.files[0]));

  // Link for English ROM users who want visible encounters.
  if (/\/IncontriVisibili(?:\/|$)/i.test(location.pathname)) {
    const manual = document.querySelector('.manual-patch');
    if (manual) {
      const link = document.createElement('a');
      link.href = 'https://www.reddit.com/r/PkmnBoundlessBlack2/comments/1y8s7gt/romhack_author_gave_me_the_ok_to_share_the/';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Giochi in inglese e vuoi gli incontri visibili?';
      link.style.cssText = 'display:block;margin-top:10px;color:var(--muted);font-size:.88rem;text-decoration:underline;text-underline-offset:3px;';
      manual.append(link);
    }
  }

  const workerUrl = new URL('./patch-worker.js', document.currentScript.src);
  button.addEventListener('click', async () => {
    if (running) return;
    if (completed && resultUrl) {
      const download = document.createElement('a');
      download.href = resultUrl;
      download.download = `${selected.name.replace(/\.nds$/i, '')}${button.dataset.suffix || '_patched'}.nds`;
      document.body.append(download);
      download.click();
      download.remove();
      return;
    }
    if (!selected) return;
    running = true;
    button.disabled = true;
    button.textContent = 'Applicazione in corso…';
    $('progressWrap').style.display = 'block';
    updateProgress('Lettura ROM…', 5);

    try {
      const format = button.dataset.format || (/\.xdelta3?$/i.test(button.dataset.patch) ? 'xdelta' : 'bps');
      updateProgress(format === 'xdelta' ? 'Lettura ROM e caricamento patch xdelta…' : 'Lettura ROM e caricamento patch BPS…', 15);
      // Read the selected ROM while downloading the patch instead of waiting
      // for each operation sequentially.
      const [sourceBuffer, response] = await Promise.all([
        selected.arrayBuffer(),
        fetch(new URL(button.dataset.patch, document.baseURI), { cache: 'force-cache' })
      ]);
      if (!response.ok) throw new Error(`Impossibile caricare la patch (${response.status}).`);
      const patchBuffer = await response.arrayBuffer();
      updateProgress('Verifica e applicazione patch…', 20);

      worker = new Worker(workerUrl);
      const outputBuffer = await new Promise((resolve, reject) => {
        worker.onmessage = event => {
          const data = event.data;
          if (data.type === 'progress') updateProgress(data.text, data.percent);
          else if (data.type === 'done') resolve(data.buffer);
          else if (data.type === 'error') reject(new Error(data.message));
        };
        worker.onerror = event => reject(new Error(event.message || 'Errore durante l’elaborazione della ROM.'));
        worker.postMessage({ source: sourceBuffer, patch: patchBuffer, format, sourceCrc32: button.dataset.sourceCrc32 || '', sourceName: button.dataset.sourceName || '', targetCrc32: button.dataset.targetCrc32 || '' }, [sourceBuffer, patchBuffer]);
      });

      if (resultUrl) URL.revokeObjectURL(resultUrl);
      resultUrl = URL.createObjectURL(new Blob([outputBuffer], { type: 'application/octet-stream' }));
      updateProgress('Patch applicata correttamente.', 100);
      completed = true;
      button.dataset.mode = 'download';
      button.textContent = 'Scarica ROM modificata (.nds)';
      status('Patch applicata. Premi il pulsante per scaricare la ROM modificata.', true);
    } catch (error) {
      $('progressWrap').style.display = 'none';
      completed = false;
      button.dataset.mode = 'apply';
      button.textContent = applyLabel;
      status(`⚠️ ATTENZIONE — ${error instanceof Error ? error.message : 'Errore durante l’applicazione della patch.'}`, false, true);
    } finally {
      if (worker) worker.terminate();
      worker = null;
      running = false;
      button.disabled = completed ? false : (!selected || selected.size > maxSize || button.dataset.patchReady !== 'true');
    }
  });
})();
