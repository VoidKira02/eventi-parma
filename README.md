# Eventi Parma

Sito per telefono con gli eventi nei dintorni di Parma, in due modalità:

- **Mappa**: tocchi un segnaposto e vedi titolo, data, orario, luogo, fonte e indicazioni stradali.
- **Lista**: ordinabile per data o per distanza dalla tua posizione. Filtri: Oggi, Domani, Weekend (da venerdì a domenica), 7 giorni, oppure date a scelta.

Gli eventi vengono letti in automatico da siti web e da pagine Instagram (post e storie) elencati in [`sources.yaml`](sources.yaml).

## Aggiungere o togliere una fonte (dal telefono)
1. Apri l'app GitHub, poi questo repository e il file `sources.yaml`.
2. Tocca la matita, aggiungi la riga (segui gli esempi nel file), poi tocca **Commit changes**.
3. Dal giro automatico successivo la fonte viene letta.

## Com'è fatto
| Cartella / file | Cosa contiene |
|---|---|
| `site/` | Il sito: `index.html`, `style.css`, `app.js`, icone e manifest per installarlo come app |
| `site/data/events.json` | Gli eventi che il sito mostra (per ora **dati di esempio**) |
| `sources.yaml` | La lista delle fonti |
| `scripts/schema.json` | Il formato di un evento, usato per controllare cosa scrive l'IA |
| `.github/workflows/deploy.yml` | Pubblica `site/` su GitHub Pages a ogni modifica |
| `tools/dev-server.ps1` | Server locale per provare il sito sul PC (`http://localhost:8123`) |

## Stato
- [x] Fase 1: sito con mappa e lista (dati di esempio)
- [ ] Fase 2: lettura automatica dei siti web (task programmato di Claude in cloud)
- [ ] Fase 3: post Instagram (API ufficiale Meta)
- [ ] Fase 4: storie Instagram (task programmato sul PC con Claude in Chrome)

Mappe © [OpenStreetMap](https://www.openstreetmap.org/copyright).
