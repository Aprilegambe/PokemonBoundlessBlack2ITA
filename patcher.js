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
  const status = (text, success = false) => {
    const el = $('status');
    el.textContent = text;
    el.className = `status${success ? ' success' : ''}`;
  };
  const choose = file => {
    selected = file || null;
    $('selected').textContent = selected ? `${selected.name} · ${(selected.size / 1048576).toFixed(1)} MiB` : '';
    button.disabled = !selected || selected.size > maxSize;
    $('result').style.display = 'none';
    $('progressWrap').style.display = 'none';
    status(selected && selected.size > maxSize ? 'Il file supera il limite di 512 MiB.' : '');
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = null;
  };
  input.addEventListener('change', () => choose(input.files[0]));
  for (const event of ['dragenter', 'dragover']) drop.addEventListener(event, e => { e.preventDefault(); drop.classList.add('drag'); });
  for (const event of ['dragleave', 'drop']) drop.addEventListener(event, e => { e.preventDefault(); drop.classList.remove('drag'); });
  drop.addEventListener('drop', e => choose(e.dataTransfer.files[0]));
  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }
  function readVarint(bytes, state, limit) {
    let value = 0, shift = 1;
    for (let count = 0; count < 10; count++) {
      if (state.i >= limit) throw new Error('La patch BPS è incompleta.');
      const x = bytes[state.i++];
      value += (x & 127) * shift;
      if (!Number.isSafeInteger(value)) throw new Error('Dimensione BPS non valida.');
      if (x & 128) return value;
      shift *= 128;
      value += shift;
    }
    throw new Error('Valore BPS non valido.');
  }
  function readSigned(bytes, state, limit) {
    const value = readVarint(bytes, state, limit);
    const magnitude = Math.floor(value / 2);
    return value & 1 ? -magnitude : magnitude;
  }
  function applyBps(source, patch) {
    if (patch.length < 16 || patch[0] !== 66 || patch[1] !== 80 || patch[2] !== 83 || patch[3] !== 49) throw new Error('Il file selezionato non è una patch BPS valida.');
    const view = new DataView(patch.buffer, patch.byteOffset, patch.byteLength);
    const end = patch.length - 12;
    const expectedSource = view.getUint32(end, true);
    const expectedTarget = view.getUint32(end + 4, true);
    const expectedPatch = view.getUint32(end + 8, true);
    if (crc32(patch.subarray(0, patch.length - 4)) !== expectedPatch) throw new Error('La verifica CRC32 della patch non è riuscita.');
    const state = { i: 4 };
    const sourceSize = readVarint(patch, state, end);
    const targetSize = readVarint(patch, state, end);
    const metadataSize = readVarint(patch, state, end);
    if (sourceSize !== source.length) throw new Error('Dimensione ROM non compatibile con questa patch.');
    if (crc32(source) !== expectedSource) throw new Error('ROM non compatibile: controlla la versione e le patch già applicate.');
    if (targetSize > maxSize || state.i + metadataSize > end) throw new Error('Dimensioni o metadati della patch non validi.');
    state.i += metadataSize;
    const target = new Uint8Array(targetSize);
    let out = 0, sourceRelative = 0, targetRelative = 0;
    while (out < targetSize) {
      if (state.i >= end) throw new Error('La patch BPS è incompleta.');
      const action = readVarint(patch, state, end);
      const mode = action & 3;
      const length = Math.floor(action / 4) + 1;
      if (length > targetSize - out) throw new Error('Azione BPS oltre la dimensione prevista.');
      if (mode === 0) {
        if (out + length > source.length) throw new Error('Lettura ROM sorgente fuori dai limiti.');
        target.set(source.subarray(out, out + length), out);
      } else if (mode === 1) {
        if (state.i + length > end) throw new Error('Dati letterali BPS incompleti.');
        target.set(patch.subarray(state.i, state.i + length), out);
        state.i += length;
      } else if (mode === 2) {
        sourceRelative += readSigned(patch, state, end);
        if (sourceRelative < 0 || sourceRelative + length > source.length) throw new Error('Copia BPS fuori dai limiti della ROM.');
        target.set(source.subarray(sourceRelative, sourceRelative + length), out);
        sourceRelative += length;
      } else {
        targetRelative += readSigned(patch, state, end);
        if (targetRelative < 0 || targetRelative >= out) throw new Error('Copia BPS non valida.');
        for (let n = 0; n < length; n++) {
          if (targetRelative >= out + n) throw new Error('Copia BPS non valida.');
          target[out + n] = target[targetRelative++];
        }
      }
      out += length;
    }
    if (state.i !== end) throw new Error('La patch contiene dati inattesi.');
    if (crc32(target) !== expectedTarget) throw new Error('La ROM risultante non supera il controllo CRC32.');
    return target;
  }
  button.addEventListener('click', async () => {
    if (!selected) return;
    button.disabled = true;
    $('result').style.display = 'none';
    $('progressWrap').style.display = 'block';
    $('progressText').textContent = 'Lettura ROM…';
    $('progressPercent').textContent = '15%';
    $('progressBar').style.width = '15%';
    try {
      const source = new Uint8Array(await selected.arrayBuffer());
      $('progressText').textContent = 'Caricamento e verifica patch BPS…';
      $('progressPercent').textContent = '40%';
      $('progressBar').style.width = '40%';
      const response = await fetch(encodeURI(button.dataset.patch), { cache: 'no-store' });
      if (!response.ok) throw new Error(`Impossibile caricare la patch (${response.status}).`);
      const patch = new Uint8Array(await response.arrayBuffer());
      $('progressText').textContent = 'Applicazione patch…';
      $('progressPercent').textContent = '65%';
      $('progressBar').style.width = '65%';
      await new Promise(resolve => setTimeout(resolve, 0));
      const output = applyBps(source, patch);
      if (resultUrl) URL.revokeObjectURL(resultUrl);
      resultUrl = URL.createObjectURL(new Blob([output], { type: 'application/octet-stream' }));
      const anchor = $('download');
      const base = selected.name.replace(/\.nds$/i, '');
      anchor.href = resultUrl;
      anchor.download = `${base}${button.dataset.suffix || '_patched'}.nds`;
      $('progressText').textContent = 'Patch applicata correttamente.';
      $('progressPercent').textContent = '100%';
      $('progressBar').style.width = '100%';
      $('result').style.display = 'block';
      status('Patch applicata. La ROM non è stata caricata online.', true);
    } catch (error) {
      status(error instanceof Error ? error.message : 'Errore durante l’applicazione della patch.');
    } finally {
      button.disabled = !selected;
    }
  });
})();
