(() => {
  'use strict';

  // MODALITÀ MANUTENZIONE:
  // false = sito operativo
  // true  = pagine delle patch temporaneamente bloccate
  const MAINTENANCE_MODE = false;

  if (!MAINTENANCE_MODE) return;

  document.documentElement.classList.add('maintenance-mode');
  document.body.innerHTML = `
    <main class="maintenance-screen" role="main">
      <div class="maintenance-card">
        <div class="maintenance-eyebrow">Pokémon Boundless Black 2 · ITA</div>
        <div class="maintenance-icon" aria-hidden="true">⚙</div>
        <h1>Aggiornamento in corso</h1>
        <p>Stiamo aggiornando le patch. Il servizio tornerà disponibile appena avremo completato i controlli.</p>
        <span>Grazie per la pazienza!</span>
        <a href="../index.html">Torna alla home</a>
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
    .maintenance-card a{display:inline-block;margin-top:8px;padding:10px 18px;border:1px solid #1689a6;border-radius:999px;color:#00d9ff;text-decoration:none;font-weight:700}
  `;
  document.head.append(style);
})();
