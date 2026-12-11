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

  const extension = format === 'xdelta' ? /[.]xdelta3?$/i : /[.]bps$/i;
  const versionTextOf = name => {
    // BB2_109_... significa versione 1.0.9; BB2_110_... significa 1.1.0.
    const compact = name.match(/^bb2_([0-9]{3,4})(?:_|[.]|-)/i);
    if (compact) {
      const digits = compact[1];
      return digits.length === 4
        ? `${digits[0]}.${digits.slice(1, 3)}.${digits[3]}`
        : `${digits[0]}.${digits[1]}.${digits[2]}`;
    }
    const dotted = name.match(/v?([0-9]+[.][0-9]+(?:[.][0-9]+)?)/i);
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

  const fromGitHubApi = async () => {
    const encodedFolder = folder.split('/').map(encodeURIComponent).join('/');
    const api = `https://api.github.com/repos/Aprilegambe/PokemonBoundlessBlack2ITA/contents/${encodedFolder}?ref=main`;
    const response = await fetch(api, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store'
    });
    if (!response.ok) throw new Error(`GitHub API: HTTP ${response.status}`);
    const entries = await response.json();
    return entries
      .filter(item => item.type === 'file' && extension.test(item.name) && item.download_url)
      .map(item => ({ name: item.name, download_url: item.download_url }));
  };

  // Fallback indipendente dalle quote dell'API GitHub: indice pubblico jsDelivr.
  const fromCdnIndex = async () => {
    const indexUrl = 'https://data.jsdelivr.com/v1/package/gh/Aprilegambe/PokemonBoundlessBlack2ITA@main/flat';
    const response = await fetch(indexUrl, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Indice alternativo: HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data.files)) throw new Error('Indice alternativo non valido.');

    const cleanFolder = folder.split('/').filter(Boolean).join('/');
    const prefix = '/' + cleanFolder + '/';
    return data.files
      .filter(file => file.type === 'file' && file.name.startsWith(prefix))
      .map(file => {
        const relative = file.name.slice(prefix.length);
        return { relative, file };
      })
      .filter(item => !item.relative.includes('/') && extension.test(item.relative))
      .map(item => ({
        name: item.relative,
        download_url: 'https://raw.githubusercontent.com/Aprilegambe/PokemonBoundlessBlack2ITA/main/' +
          (folder + '/' + item.relative).split('/').map(encodeURIComponent).join('/')
      }));
  };

  (async () => {
    try {
      let patches;
      try {
        patches = await fromGitHubApi();
      } catch (githubError) {
        patches = await fromCdnIndex();
      }

      patches.sort((a, b) => compareVersions(b.name, a.name));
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
      if (status) {
        const patchLabels = {
          'TraduzioneIta': 'Traduzione italiana',
          'Definitiva': 'Definitiva'
        };
        const patchLabel = patchLabels[folder] || 'Patch';
        const version = versionTextOf(selected.name);
        status.textContent = version
          ? `Patch pronta · Versione ${version} · ${patchLabel}`
          : `Patch pronta · ${patchLabel}`;
      }
    } catch (error) {
      button.dataset.patchReady = 'false';
      button.disabled = true;
      if (status) status.textContent = error instanceof Error
        ? `Impossibile individuare automaticamente la patch: ${error.message}`
        : 'Impossibile individuare automaticamente la patch.';
    }
  })();
})();
