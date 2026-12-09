(() => {
  'use strict';

  const button = document.getElementById('patchBtn');
  if (!button) return;

  const folder = button.dataset.patchFolder;
  const format = (button.dataset.format || 'bps').toLowerCase();
  const status = document.getElementById('patchListStatus');
  const manualLink = document.querySelector('.manual-patch a[download]');

  if (!folder) {
    if (status) status.textContent = 'Cartella delle patch non configurata.';
    button.disabled = true;
    return;
  }

  const extension = format === 'xdelta' ? /\.xdelta3?$/i : /\.bps$/i;
  const versionTextOf = name => {
    // I nomi BB2_109_... codificano la versione come 1.0.9.
    const compact = name.match(/^bb2_(\\d{3})(?:_|\\.|-)/i);
    if (compact) {
      const digits = compact[1];
      return `${digits[0]}.${digits[1]}.${digits[2]}`;
    }

    // Fallback per i file che riportano già la versione con i punti.
    const dotted = name.match(/v?(\\d+\\.\\d+(?:\\.\\d+){0,1})/i);
    return dotted ? dotted[1] : null;
  };
  const versionOf = name => {
    const version = versionTextOf(name);
    return version ? version.split('.').map(Number) : null;
  };
  const compareVersions = (a, b) => {
    const av = versionOf(a), bv = versionOf(b);
    if (av && bv) {
      for (let i = 0; i < Math.max(av.length, bv.length); i++) {
        const diff = (av[i] || 0) - (bv[i] || 0);
        if (diff) return diff;
      }
    } else if (av) return 1;
    else if (bv) return -1;
    return a.localeCompare(b, 'it', { numeric: true, sensitivity: 'base' });
  };

  (async () => {
    try {
      const encodedFolder = folder.split('/').map(encodeURIComponent).join('/');
      const api = `https://api.github.com/repos/Aprilegambe/PokemonBoundlessBlack2ITA/contents/${encodedFolder}?ref=main`;
      const response = await fetch(api, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store'
      });
      if (!response.ok) throw new Error(`GitHub ha risposto con errore ${response.status}.`);
      const entries = await response.json();
      const patches = entries
        .filter(item => item.type === 'file' && extension.test(item.name) && item.download_url)
        .sort((a, b) => compareVersions(b.name, a.name));

      if (!patches.length) throw new Error('Nessuna patch compatibile trovata in questa cartella.');

      const selected = patches[0];
      button.dataset.patch = selected.name;
      button.dataset.patchReady = 'true';
      const romInput = document.getElementById('rom');
      button.disabled = !romInput || !romInput.files || !romInput.files[0] || romInput.files[0].size > 512 * 1024 * 1024;
      button.dataset.patchUrl = selected.download_url;
      if (manualLink) {
        manualLink.href = selected.download_url;
        manualLink.textContent = `Scarica patch ${format.toUpperCase()}`;
      }
      if (status) status.textContent = `Patch pronta · Versione ${versionTextOf(selected.name) || 'non specificata'}.`;
    } catch (error) {
      button.dataset.patchReady = 'false';
      button.disabled = true;
      if (status) status.textContent = error instanceof Error
        ? `Impossibile individuare automaticamente la patch: ${error.message}`
        : 'Impossibile individuare automaticamente la patch.';
    }
  })();
})();
