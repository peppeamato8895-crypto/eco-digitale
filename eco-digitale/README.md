# Eco Digitale: paniere e podcast

Web app per studiare *Economia della trasformazione digitale e dell'intelligenza artificiale* (Prof. Fusillo, UniTo). Contiene:

- quiz a risposta multipla per lezione e per modulo, con ripasso a intervalli (1, 3, 7, 14 e 30 giorni);
- domande aperte da esame con i punti chiave;
- mappe concettuali dei cinque moduli;
- i cinque episodi del podcast, in MP3, con capitoli e testo.

Si installa sull'iPhone dalla schermata Home e funziona anche senza connessione. I progressi restano sul telefono; per salvarli c'è un backup da esportare.

---

## Guida: dalla cartella allo schermo dell'iPhone (circa 20 minuti)

Serve un computer per i passi 1-5. Dal passo 6 basta l'iPhone.

### 1. Crea un account GitHub
Vai su <https://github.com/signup> e registrati. È gratuito. Scegli un nome utente: comparirà nell'indirizzo dell'app, ad esempio `https://NOMEUTENTE.github.io/eco-digitale/`.

### 2. Crea il repository
1. In alto a destra tocca **+** e poi **New repository**.
2. Come **Repository name** scrivi `eco-digitale`.
3. Lascia **Public**. GitHub Pages gratis funziona solo con i repository pubblici.
4. Non spuntare nulla e premi **Create repository**.

### 3. Carica i file
1. Nella pagina del repository appena creato clicca il link **uploading an existing file**.
2. Apri sul computer la cartella `eco-digitale` presa dallo zip. Seleziona **tutto il suo contenuto** e trascinalo nella pagina:
   - file: `index.html`, `app.js`, `sw.js`, `manifest.webmanifest`, `robots.txt`, `domande.json`, `podcast.json`, `README.md`;
   - cartelle: `icons`, `tools`, `audio`.
3. Aspetta che compaiano tutti, poi in fondo premi **Commit changes**.

### 4. Attiva GitHub Pages
1. Nel repository apri **Settings**, poi **Pages** nella colonna a sinistra.
2. Sotto **Build and deployment**, alla voce **Source**, scegli **GitHub Actions**.

### 5. Aggiungi la procedura automatica
Questo file sta in una cartella nascosta, quindi va creato a mano:
1. Torna alla pagina principale del repository (**Code**) e premi **Add file**, poi **Create new file**.
2. Nel campo del nome scrivi esattamente `.github/workflows/pubblica.yml`. Le barre creano le cartelle da sole.
3. Apri con un editor di testo il file `workflow-pubblica.yml` che trovi nello zip, accanto alla cartella `eco-digitale`. Copia tutto il contenuto e incollalo nella pagina.
4. Premi **Commit changes** due volte.

GitHub parte da solo. Nella scheda **Actions** vedi la procedura "Pubblica l'app" al lavoro:
- crea gli MP3 dei 5 episodi (la prima volta ci vogliono circa 5-15 minuti);
- li salva nella cartella `audio`;
- pubblica il sito.

Quando compare il segno verde ✓, l'app è online su `https://NOMEUTENTE.github.io/eco-digitale/`. Il link è anche in **Settings → Pages**.

Se compare una ✗ rossa: apri la procedura, poi il passaggio rosso, e copia il messaggio di errore a Claude.

### 6. Installala sull'iPhone
1. Apri il link **con Safari**: con altri browser l'installazione non funziona allo stesso modo.
2. Tocca **Condividi** (il quadrato con la freccia), poi **Aggiungi alla schermata Home**, poi **Aggiungi**.
3. Da ora apri sempre l'app dall'icona **Eco**: si apre a tutto schermo, come un'app.

### 7. Recupera i progressi fatti su Claude
Nello zip c'è `progressi-da-claude.json`, con le risposte già date nel Paniere su Claude.
1. Mandalo sull'iPhone, con AirDrop, per email o su iCloud Drive, e salvalo in **File**.
2. Nell'app vai su **Oggi**, scorri fino a **Backup dei progressi** e tocca **Importa backup**.
3. Scegli il file.

**Non caricare questo file su GitHub**: lì sarebbe pubblico.

### 8. Scarica i podcast per l'ascolto offline
Nella scheda **Podcast** tocca **Salva tutti** quando sei sotto Wi-Fi (circa 35 MB). Così gli episodi si ascoltano anche senza rete e a schermo bloccato, con i comandi nella schermata di blocco.

---

## Uso quotidiano

- **Backup.** Una volta a settimana vai su Oggi e tocca **Esporta backup**, poi scegli **Salva su File**. Se cancelli l'app o cambi telefono, lo reimporti da lì.
- **Domande aperte.** Dopo aver scritto la risposta, **Copia per Claude** prepara un testo da incollare in chat per farti correggere.
- **Aggiornamenti.** Quando Claude ti manda file nuovi (per esempio `domande.json` o `podcast.json`), caricali nel repository con **Add file → Upload files**: quelli vecchi vengono sostituiti. Se cambia il testo del podcast, gli MP3 di quell'episodio si rifanno da soli. L'app si aggiorna la prima volta che la apri con la connessione; se non vedi le novità, chiudila e riaprila.

## Le voci del podcast

Gli MP3 sono creati con **Piper**, una sintesi vocale gratuita che gira direttamente su GitHub. Le voci sono:
- Sara: `it_IT-paola-medium`;
- Marco: `it_IT-riccardo-x_low`, di qualità più bassa.

Le parole inglesi (*first mover*, *spillover*) vengono lette all'italiana.

Per cambiare le voci modifica la sezione `VOCI` in `tools/genera_audio.py`. Per esempio, puoi usare `it_IT-paola-medium` anche per Marco. Al caricamento successivo gli MP3 si rigenerano da soli.

## Riservatezza

Il repository e il sito sono pubblici: chi ha il link vede i contenuti, derivati dalle slide del corso. Il sito chiede ai motori di ricerca di non indicizzarlo, ma questa non è una protezione. I tuoi progressi e le tue risposte restano solo sul telefono e non vengono mai inviati a GitHub.
