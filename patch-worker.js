'use strict';
const maxSize = 512 * 1024 * 1024;

function crcTables() {
  const tables = Array.from({ length: 8 }, () => new Uint32Array(256));
  for (let n = 0; n < 256; n++) {
    let value = n;
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
    tables[0][n] = value >>> 0;
  }
  for (let slice = 1; slice < 8; slice++) {
    const previous = tables[slice - 1];
    for (let n = 0; n < 256; n++) {
      const value = previous[n];
      tables[slice][n] = ((value >>> 8) ^ tables[0][value & 0xff]) >>> 0;
    }
  }
  return tables;
}
const CRC_TABLES = crcTables();

// CRC-32 IEEE, slicing-by-8: processes eight bytes per iteration while
// preserving the standard result used by xdelta and BPS checksums.
function crc32(bytes, onProgress, progressStart, progressSpan) {
  let crc = 0xffffffff;
  let i = 0;
  const length = bytes.length;
  const reportEvery = 16 * 1024 * 1024;
  let nextReport = reportEvery;
  const t0 = CRC_TABLES[0], t1 = CRC_TABLES[1], t2 = CRC_TABLES[2], t3 = CRC_TABLES[3];
  const t4 = CRC_TABLES[4], t5 = CRC_TABLES[5], t6 = CRC_TABLES[6], t7 = CRC_TABLES[7];

  while (i + 8 <= length) {
    const mixed = (crc ^ (
      bytes[i] |
      (bytes[i + 1] << 8) |
      (bytes[i + 2] << 16) |
      (bytes[i + 3] << 24)
    )) >>> 0;
    crc = (
      t7[mixed & 0xff] ^
      t6[(mixed >>> 8) & 0xff] ^
      t5[(mixed >>> 16) & 0xff] ^
      t4[mixed >>> 24] ^
      t3[bytes[i + 4]] ^
      t2[bytes[i + 5]] ^
      t1[bytes[i + 6]] ^
      t0[bytes[i + 7]]
    ) >>> 0;
    i += 8;
    if (onProgress && i >= nextReport) {
      onProgress(progressStart + Math.floor((i / length) * progressSpan));
      nextReport += reportEvery;
    }
  }

  while (i < length) {
    crc = (crc >>> 8) ^ t0[(crc ^ bytes[i]) & 0xff];
    i++;
    if (onProgress && i >= nextReport) {
      onProgress(progressStart + Math.floor((i / length) * progressSpan));
      nextReport += reportEvery;
    }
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

function applyBps(source, patch, progress, expectedSourceCrc32, expectedSourceName, expectedTargetCrc32) {
  if (patch.length < 16 || patch[0] !== 66 || patch[1] !== 80 || patch[2] !== 83 || patch[3] !== 49) throw new Error('Il file selezionato non è una patch BPS valida.');
  const view = new DataView(patch.buffer, patch.byteOffset, patch.byteLength);
  const end = patch.length - 12;
  const expectedSource = view.getUint32(end, true);
  const expectedTarget = view.getUint32(end + 4, true);
  const expectedPatch = view.getUint32(end + 8, true);
  if (expectedSourceCrc32 && expectedSource.toString(16).padStart(8, '0') !== expectedSourceCrc32.toLowerCase()) throw new Error('Il CRC32 sorgente configurato nel sito non coincide con quello contenuto nella patch BPS.');
  if (expectedTargetCrc32 && expectedTarget.toString(16).padStart(8, '0') !== expectedTargetCrc32.toLowerCase()) throw new Error('Il CRC32 finale configurato nel sito non coincide con quello contenuto nella patch BPS.');
  if (crc32(patch.subarray(0, patch.length - 4)) !== expectedPatch) throw new Error('La verifica CRC32 della patch non è riuscita.');
  const state = { i: 4 };
  const sourceSize = readVarint(patch, state, end);
  const targetSize = readVarint(patch, state, end);
  const metadataSize = readVarint(patch, state, end);
  if (sourceSize !== source.length) throw new Error('Dimensione ROM non compatibile con questa patch.');
  const actualSource = crc32(source, percent => progress('Verifica della ROM…', 20 + Math.floor(percent * 0.35)), 0, 100);
  if (actualSource !== expectedSource) throw new Error(`ROM non compatibile: questa patch richiede ${expectedSourceName || 'la versione originale prevista'} (CRC32: ${expectedSourceCrc32 || expectedSource.toString(16).padStart(8, '0')}). Hai caricato una ROM con CRC32: ${actualSource.toString(16).padStart(8, '0')}.`);
  if (targetSize > maxSize || state.i + metadataSize > end) throw new Error('Dimensioni o metadati della patch non validi.');
  state.i += metadataSize;
  const target = new Uint8Array(targetSize);
  let out = 0, sourceRelative = 0, targetRelative = 0;
  let nextProgress = 1;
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
    const percent = Math.floor((out / targetSize) * 100);
    if (percent >= nextProgress) {
      progress('Applicazione patch…', 55 + Math.floor(percent * 0.35));
      nextProgress = percent + 1;
    }
  }
  if (state.i !== end) throw new Error('La patch contiene dati inattesi.');
  const actualTarget = crc32(target, percent => progress('Verifica della ROM patchata…', 90 + Math.floor(percent * 0.08)), 0, 100);
  if (actualTarget !== expectedTarget) throw new Error(`La ROM risultante non supera il controllo CRC32: ottenuto ${actualTarget.toString(16).padStart(8, '0')}, atteso ${expectedTarget.toString(16).padStart(8, '0')}.`);
  return target;
}

// Minimal BinFile adapter required by RomPatcher.js's VCDIFF decoder.
function BinFile(source) {
  this._u8array = typeof source === 'number' ? new Uint8Array(source) : (source instanceof Uint8Array ? source : new Uint8Array(source));
  this.fileSize = this._u8array.byteLength;
  this.offset = 0;
  this.littleEndian = false;
}
BinFile.prototype.seek = function (offset) { this.offset = offset; };
BinFile.prototype.skip = function (length) { this.offset += length; };
BinFile.prototype.isEOF = function () { return this.offset >= this.fileSize; };
BinFile.prototype.readU8 = function () { return this._u8array[this.offset++]; };
BinFile.prototype.readU32 = function () {
  const value = this.littleEndian
    ? (this._u8array[this.offset] | (this._u8array[this.offset + 1] << 8) | (this._u8array[this.offset + 2] << 16) | (this._u8array[this.offset + 3] << 24))
    : ((this._u8array[this.offset] << 24) | (this._u8array[this.offset + 1] << 16) | (this._u8array[this.offset + 2] << 8) | this._u8array[this.offset + 3]);
  this.offset += 4;
  return value >>> 0;
};

const vcdiffDecoderUrl = 'https://raw.githubusercontent.com/marcrobledo/RomPatcher.js/4f17297cd1dc0835a0b0747497fa15f5f63f1623/rom-patcher-js/modules/RomPatcher.format.vcdiff.js';
let vcdiffDecoderLoaded = false;

async function loadVcdiffDecoder() {
  if (vcdiffDecoderLoaded) return;
  let response;
  try {
    response = await fetch(vcdiffDecoderUrl, { mode: 'cors', cache: 'force-cache' });
  } catch {
    throw new Error('Impossibile scaricare il decoder xdelta. Controlla la connessione e riprova.');
  }
  if (!response.ok) throw new Error(`Impossibile caricare il decoder xdelta (${response.status}).`);
  let script = await response.text();
  const progressMarker = "\n\t\t\t}\n\t\t}\n\n\t\tif(validate && winHeader.adler32";
  if (!script.includes(progressMarker)) throw new Error('La versione del decoder xdelta non è compatibile con il monitoraggio del progresso.');
  script = script.replace(progressMarker, "\n\t\t\t// Report progress inside the instruction loop, not after a full VCDIFF window.\n\t\t\tvar processedBytes = targetWindowPosition + addRunDataIndex;\n\t\t\tif (self.__vcdiffProgress && (processedBytes - progressReportedBytes >= 256 * 1024 || processedBytes >= newFileSize)) {\n\t\t\t\tprogressReportedBytes = processedBytes;\n\t\t\t\tself.__vcdiffProgress(newFileSize ? Math.min(100, (processedBytes / newFileSize) * 100) : 100);\n\t\t\t}\n\t\t\t}\n\t\t}\n\n\t\tif(validate && winHeader.adler32");
  const progressInit = 'var targetWindowPosition = 0; //renombrar';
  if (!script.includes(progressInit)) throw new Error('Il decoder xdelta non espone il punto di inizializzazione del progresso.');
  script = script.replace(progressInit, progressInit + '\n\tvar progressReportedBytes = 0;');
  const copyLoop = "while(size--){\n\t\t\t\t\t\ttempFile._u8array[targetWindowPosition + addRunDataIndex++]=sourceData._u8array[absAddr++];\n                        //targetU8[targetWindowPosition + targetWindowOffs++] = copySourceU8[absAddr++];\n                    }";
  if (!script.includes(copyLoop)) throw new Error('La versione del decoder xdelta non è compatibile con l’ottimizzazione delle copie.');
  script = script.replace(copyLoop, "var destinationOffset = targetWindowPosition + addRunDataIndex;\n                    if (sourceData === tempFile) {\n                        // VCDIFF target copies can overlap: copy the first pattern,\n                        // then expand it in native TypedArray.set chunks.\n                        var distance = destinationOffset - absAddr;\n                        if (distance <= 0) throw new Error(\"invalid overlapping VCDIFF copy\");\n                        var copied = Math.min(size, distance);\n                        tempFile._u8array.set(tempFile._u8array.subarray(absAddr, absAddr + copied), destinationOffset);\n                        while (copied < size) {\n                            var chunk = Math.min(copied, size - copied);\n                            tempFile._u8array.set(tempFile._u8array.subarray(destinationOffset, destinationOffset + chunk), destinationOffset + copied);\n                            copied += chunk;\n                        }\n                    } else {\n                        tempFile._u8array.set(sourceData._u8array.subarray(absAddr, absAddr + size), destinationOffset);\n                    }\n                    addRunDataIndex += size;");
  const scriptUrl = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
  try {
    // importScripts rejects a cross-origin URL in classic workers. Fetch the
    // source with CORS, then import the same-origin blob URL in this worker.
    importScripts(scriptUrl);
    vcdiffDecoderLoaded = typeof VCDIFF !== 'undefined';
    if (!vcdiffDecoderLoaded) throw new Error('Il decoder xdelta non è stato inizializzato.');
  } finally {
    URL.revokeObjectURL(scriptUrl);
  }
}

async function applyXdelta(source, patch, progress, expectedSourceCrc32, expectedSourceName, expectedTargetCrc32) {
  if (patch.length < 5 || patch[0] !== 0xd6 || patch[1] !== 0xc3 || patch[2] !== 0xc4) throw new Error('Il file selezionato non è una patch xdelta/VCDIFF valida.');

  // Start loading the decoder while the source ROM CRC32 is calculated.
  // The decoder response is cached by the browser for subsequent applications.
  const decoderPromise = loadVcdiffDecoder().then(() => null, error => error);

  if (expectedSourceCrc32) {
    const expected = Number.parseInt(expectedSourceCrc32, 16);
    if (!/^[0-9a-f]{8}$/i.test(expectedSourceCrc32) || !Number.isInteger(expected)) {
      throw new Error('Checksum CRC32 di riferimento non configurato correttamente.');
    }
    progress('Verifica compatibilità della ROM…', 18);
    const actual = crc32(source, percent => progress('Verifica compatibilità della ROM…', 18 + Math.floor(percent * 0.12)), 0, 100);
    if (actual !== expected) {
      const actualSourceCrc32 = actual.toString(16).padStart(8, '0');
      throw new Error(`ROM non compatibile: questa patch richiede ${expectedSourceName || 'la versione originale prevista'} (CRC32: ${expectedSourceCrc32.toLowerCase()}). Hai caricato una ROM con CRC32: ${actualSourceCrc32}.`);
    }
  }
  progress('Caricamento del decoder xdelta…', 30);
  const decoderError = await decoderPromise;
  if (decoderError) throw decoderError;
  const sourceFile = new BinFile(source);
  const patchFile = new BinFile(patch);
  self.romFile = sourceFile; // VCDIFF implementation reads the source from this worker-global.
  progress('Applicazione patch xdelta…', 35);
  self.__vcdiffProgress = percent => progress('Applicazione patch xdelta…', 35 + Math.floor(percent * 0.53));
  let output;
  try {
    output = VCDIFF.fromFile(patchFile).apply(sourceFile, false);
  } finally {
    self.__vcdiffProgress = null;
  }
  if (!output || !output._u8array || output._u8array.byteLength > maxSize) throw new Error('La ROM risultante supera il limite consentito o non è valida.');
  // BinFile already owns an exact-size Uint8Array; reuse it instead of copying the whole ROM.
  const outputBytes = output._u8array;
  if (expectedTargetCrc32) {
    if (!/^[0-9a-f]{8}$/i.test(expectedTargetCrc32)) {
      throw new Error('Checksum CRC32 del risultato non configurato correttamente.');
    }
    progress('Verifica integrità della ROM risultante…', 90);
    const actualTargetCrc32 = crc32(
      outputBytes,
      percent => progress('Verifica integrità della ROM risultante…', 90 + Math.floor(percent * 0.08)),
      0,
      100
    ).toString(16).padStart(8, '0');
    if (actualTargetCrc32.toLowerCase() !== expectedTargetCrc32.toLowerCase()) {
      throw new Error(`ROM risultante non valida: CRC32 ${actualTargetCrc32}, atteso ${expectedTargetCrc32.toLowerCase()}. Il file non verrà scaricato.`);
    }
  }
  progress('Verifica CRC32 completata.', 98);
  return outputBytes;
}

self.onmessage = async event => {
  try {
    const source = new Uint8Array(event.data.source);
    const patch = new Uint8Array(event.data.patch);
    const progress = (text, percent) => self.postMessage({ type: 'progress', text, percent: Math.min(percent, 98) });
    const format = event.data.format || 'bps';
    const output = format === 'xdelta' ? await applyXdelta(source, patch, progress, event.data.sourceCrc32, event.data.sourceName, event.data.targetCrc32) : applyBps(source, patch, progress, event.data.sourceCrc32, event.data.sourceName, event.data.targetCrc32);
    self.postMessage({ type: 'done', buffer: output.buffer }, [output.buffer]);
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof Error ? error.message : 'Errore durante l’applicazione della patch.' });
  }
};
