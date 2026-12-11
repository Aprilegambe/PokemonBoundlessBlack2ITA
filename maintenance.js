(() => {
  'use strict';

  // Accesso personale: la chiave non viene salvata nel browser, solo l'autorizzazione.
  const ACCESS_HASH = '0b4f8a28cbcc08906cc830d96b6cd0daea3c09e4c7bfa62afa928c37c933c9db';
  const ACCESS_FLAG = 'bb2_private_access_v1';
  const MAINTENANCE_MODE = true;

  if (!MAINTENANCE_MODE || localStorage.getItem(ACCESS_FLAG) === '1') return;

  document.documentElement.classList.add('maintenance-mode');
  document.body.innerHTML = `
    <main class="maintenance-screen" role="main">
      <div class="maintenance-card">
        <div class="maintenance-eyebrow">Pokémon Boundless Black 2 · ITA</div>
        <div class="maintenance-icon" aria-hidden="true">⚙</div>
        <h1>Aggiornamento in corso</h1>
        <p>Stiamo aggiornando il sito. Il servizio tornerà disponibile appena avremo completato i controlli.</p>
        <form id="private-access-form" class="private-access-form">
          <label for="private-access-key">Accesso personale</label>
          <input id="private-access-key" type="password" autocomplete="off" placeholder="Inserisci la chiave" required>
          <button type="submit">Sblocca il sito</button>
          <p id="private-access-error" role="alert" aria-live="polite"></p>
        </form>
        <span>Grazie per la pazienza!</span>
      </div>
    </main>
  `;

  const style = document.createElement('style');
  style.textContent = `
    .maintenance-screen{min-height:100vh;display:grid;place-items:center;padding:24px;background:radial-gradient(ellipse at 75% -15%,#12354b 0,transparent 48%),#080b10;color:#f1f8fc;font-family:Inter,system-ui,sans-serif}
    .maintenance-card{width:min(100%,560px);padding:36px 28px;text-align:center;border:1px solid #263b4a;border-radius:22px;background:linear-gradient(145deg,#141e28,#0e141b);box-shadow:0 20px 60px #0008}
    .maintenance-eyebrow{color:#00d9ff;font-size:.75rem;font-weight:800;letter-spacing:.13em;text-transform:uppercase}
    .maintenance-icon{margin:24px 0 8px;color:#00d9ff;font-size:2.5rem}
    .maintenance-card h1{margin:8px 0 12px;font-size:clamp(2rem,7vw,3rem);line-height:1.05}
    .maintenance-card p{color:#a9bac5;line-height:1.7}
    .maintenance-card span{display:block;margin:18px 0;color:#a9bac5;font-size:.9rem}
    .private-access-form{display:grid;gap:10px;margin:24px auto 8px;max-width:340px;text-align:left}
    .private-access-form label{font-size:.85rem;color:#c5d5df;font-weight:700}
    .private-access-form input{box-sizing:border-box;width:100%;padding:13px 14px;border:1px solid #385366;border-radius:10px;background:#080f16;color:#fff;font:inherit;outline:none}
    .private-access-form input:focus{border-color:#00d9ff}
    .private-access-form button{padding:12px 18px;border:0;border-radius:999px;background:#00b8d9;color:#041017;font:inherit;font-weight:800;cursor:pointer}
    #private-access-error{min-height:1.2em;margin:0;color:#ff8c8c;font-size:.85rem}
  `;
  document.head.append(style);

  document.getElementById('private-access-form').addEventListener('submit', async event => {
    event.preventDefault();
    const input = document.getElementById('private-access-key');
    const error = document.getElementById('private-access-error');
    try {
      const bytes = new TextEncoder().encode(input.value.trim());
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      if (hash !== ACCESS_HASH) {
        error.textContent = 'Chiave non valida. Riprova.';
        input.select();
        return;
      }
      localStorage.setItem(ACCESS_FLAG, '1');
      location.reload();
    } catch {
      error.textContent = 'Impossibile verificare la chiave. Riprova usando il sito HTTPS.';
    }
  });
})();