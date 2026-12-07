# Eventi Parma

Sito per telefono con gli eventi nei dintorni di Parma **per ragazzi e adulti** (niente eventi per bambini o per anziani), in due modalità:

- **Mappa** (scura e minimal): tocchi un luogo e dal basso sale la scheda con i suoi eventi, da scorrere di lato. I numeri bianchi raggruppano gli eventi vicini: toccali per avvicinarti. Un bordo verde lime indica un evento gratis.
- **Lista**: eventi divisi per giorno, ordinabili per data o per distanza dalla tua posizione.
- **Filtri** (valgono per mappa e lista): **Gratis**, Oggi, Domani, Weekend (da venerdì a domenica), 7 giorni, oppure date a scelta.

Gli eventi vengono letti in automatico da siti web e da pagine Instagram (post e storie) elencati in [`sources.yaml`](sources.yaml).

## Aggiungere o togliere una fonte (dal telefono)
1. Apri l'app GitHub, poi questo repository e il file `sources.yaml`.
2. Tocca la matita, aggiungi la riga (segui gli esempi nel file), poi tocca **Commit changes**.
3. Dal giro automatico successivo la fonte viene letta.

## Com'è fatto
| Cartella / file | Cosa contiene |
|---|---|
| `site/` | Il sito: `index.html`, `style.css`, `app.js`, icone e manifest per installarlo come app |
| `site/data/events.json` | Gli eventi che il sito mostra |
| `site/data/ricorrenti.json` | Ingressi gratuiti che si ripetono, per esempio la Pilotta e il Castello di Torrechiara ogni prima domenica del mese. Il sito calcola da solo la prossima data |
| `site/data/esempio.json` | Eventi inventati per provare la grafica: si vedono aggiungendo `?demo` all'indirizzo |
| `sources.yaml` | La lista delle fonti e le regole sul pubblico |
| `scripts/schema.json` | Il formato di un evento, usato per controllare cosa scrive l'IA |
| `.github/workflows/deploy.yml` | Pubblica `site/` su GitHub Pages a ogni modifica |
| `tools/dev-server.ps1` | Server locale per provare il sito sul PC (`http://localhost:8123`) |

### Campi utili di un evento
- `per_chi`: `giovani_adulti`, `tutti`, `bambini` o `anziani`. Il sito nasconde `bambini` e `anziani`.
- `gratis`: `true` per gli eventi gratuiti (filtro **Gratis**).
- `giorni`: elenco di date per gli eventi che si ripetono in giorni sparsi (es. un mercatino solo nei weekend). Se c'è, sostituisce `data_inizio` e `data_fine`.

## Stato
- [x] Fase 1: sito con mappa e lista
- [x] Nuova grafica (mappa scura minimal, lista "notte"), filtro Gratis, filtro di pubblico, ingressi gratuiti ricorrenti
- [ ] Fase 2: lettura automatica dei siti web (task programmato di Claude in cloud)
- [ ] Fase 3: post Instagram (API ufficiale Meta)
- [ ] Fase 4: storie Instagram (task programmato sul PC con Claude in Chrome)

Mappa: [MapLibre](https://maplibre.org/) con dati © [OpenStreetMap](https://www.openstreetmap.org/copyright) via [OpenFreeMap](https://openfreemap.org/) e [OpenMapTiles](https://openmaptiles.org/).
