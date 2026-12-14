# splot. Asystent AI

Lokalny asystent pamięci z polskim modelem Bielik, transkrypcją Maxima Whisper i aplikacją desktopową Electron.

## Prywatność

Notatki, transkrypcje i pamięć pozostają na komputerze użytkownika. Plik `data/brain-store.json` jest celowo ignorowany przez Git i nie trafia do repozytorium.

## Wymagania

- Windows 10/11
- Node.js 20+
- [Ollama](https://ollama.com/) z modelem `SpeakLeash/bielik-minitron-7B-v3.0-instruct:Q4_K_M`
- Maxima Local Whisper Engine dostępny lokalnie (domyślna ścieżka: `Desktop/moje projekty/skryptoriumMaxima/local-engine`)

## Start

```powershell
npm install
npm run desktop:dev
```

Do zbudowania przenośnego EXE:

```powershell
npm run desktop:build
```

## Architektura

- `desktop/main.cjs` — aplikacja desktopowa i autostart lokalnych silników.
- `server.ts` — API pamięci, analiza, relacje i zapis danych.
- `src/components/UniversalCaptureModal.tsx` — nagrywanie i przechwytywanie myśli.
- `src/utils/fast-extraction.ts` — błyskawiczne lokalne rozpoznawanie prostych zadań i pomysłów.

GitHub przechowuje kod projektu. Nie jest to aplikacja GitHub Pages: model Bielik i Whisper muszą działać lokalnie na komputerze użytkownika.

## Wersja online (GitHub Pages)

Strona `docs/` to ta sama aplikacja uruchomiona **w całości w przeglądarce**: backend z `server.ts` działa w stronie, a dane zapisują się w localStorage przeglądarki. AI (Bielik) działa na Twoim komputerze przez Ollamę.

1. Zainstaluj Ollamę i model: `ollama pull SpeakLeash/bielik-minitron-7B-v3.0-instruct:Q4_K_M`
2. Pozwól stronie łączyć się z Ollamą (Windows, cmd), potem zrestartuj Ollamę:
   ```
   setx OLLAMA_ORIGINS "https://pirytos25-creator.github.io"
   ```
3. Otwórz https://pirytos25-creator.github.io/asystent-ai/ w Chrome lub Edge i zezwól na dostęp do urządzeń w sieci lokalnej, jeśli przeglądarka zapyta.

Bez Ollamy aplikacja działa nadal, z szybkim lokalnym ekstraktorem zamiast Bielika. Przebudowa strony: `npm install && npm run build:pages`.
