# Pokémon Boundless ITA — Incontri Visibili

Pagina statica per applicare al file originale `.nds` la patch BPS `Boundless_Black_2_v1_0_9_IT_-_Spawns_Visibili.bps`.

## Avvio

Apri `index.html` tramite un server web statico (ad esempio GitHub Pages). La pagina carica la patch BPS dallo stesso sito. Non è necessario installare dipendenze o configurare un backend.

## Privacy e verifiche

- La ROM è letta, verificata e patchata interamente nel browser; non viene inviata a un server.
- Il patcher controlla l’integrità della patch BPS, la dimensione e il CRC32 richiesti della ROM sorgente e il CRC32 della ROM risultante.
- Calcola e mostra anche MD5 e SHA-1 della ROM originale e del risultato. Questi sono presentati come impronte: il file BPS fornito non include hash MD5/SHA-1 attesi per la ROM, quindi non vengono usati come confronto di compatibilità.
- La pagina accetta file `.nds` fino a 512 MiB. I requisiti di memoria dipendono dal dispositivo e dal browser.

Usa una copia di backup della ROM che possiedi legalmente. Il sito distribuisce la patch, non una ROM.
