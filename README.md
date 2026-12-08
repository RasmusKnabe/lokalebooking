# Lokalebooking · EK Firskovvej

Klikbar prototype til UX-eksamen (Webudvikling, 2. semester, 2026).

## Bæredygtige og tilgængelige valg
- Statisk HTML/CSS og vanilla JS: intet framework, ingen tredjepartsscripts, ingen tracking
- Systemfonte og ingen billeder
- Lyst og mørkt tema efter systemindstilling (`prefers-color-scheme`)
- Farver tjekket mod WCAG AA i begge temaer
- Status vises med tekst, ikon og farve, aldrig kun farve
- Hostet på GitHub Pages (leveres via Fastly, verificeret grøn hos Green Web Foundation)

## Kør lokalt
Åbn `index.html` i en browser, eller kør `python3 -m http.server` i mappen.

## Sider
| Side | Indhold |
| --- | --- |
| `index.html` | Find et lokale. Resultaterne vises på samme side (booking på 3 skærme) |
| `lokale.html` | Lokalets detaljer og "Bekræft booking" |
| `bekraeftet.html` | Bekræftelse med "Frigiv lokale" (P1) |
| `mine-bookinger.html` | Kommende og tidligere bookinger, påmindelse (P2, P3) |
| `indstillinger.html` | Påmindelser til/fra, slet historik, hvad vi ikke gemmer |
| `admin/index.html` | Marks oversigt: konflikter og spild pr. lokale (P5) |
| `admin/konflikt.html` | Løs en konflikt: vælg lokale, informér, eller "ingen egnet løsning" |
| `komponenter.html` | Arbejdsside med farver og komponenter |

## Demo af edge cases
- **Lokalet blev booket undervejs:** book lokale 1.12
- **Ingen ledige lokaler:** søg 9–12 personer kl. 10–12 (viser andre tidspunkter)
- **Data utilgængelige:** tilføj `&fejl=data` til en søgning
- **Konflikten kunne ikke gemmes:** tilføj `&fejl=gem` på en konfliktside
- **Start forfra:** `index.html?nulstil` (påmindelsen vises, når en booking starter inden for 30 min)
