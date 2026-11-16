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
