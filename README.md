# Lernzentrale

Lern-App für das Studium: Karteikarten mit Wiederholungsplan zur Klausur hin, Quiz und PDF-Ansicht. Läuft im Browser, lässt sich auf Tablet und PC installieren und funktioniert auch offline.

Dieses Repository enthält nur den Programmcode. Lerninhalte und Lernstand liegen in einem getrennten, **privaten** Repository. Die App lädt sie von dort mit einem Zugangsschlüssel, der nur auf dem jeweiligen Gerät gespeichert ist. Mit einem öffentlichen Repository gleicht die App nicht ab.

## Entwickeln

```sh
cd app
npm install
npm run dev     # http://127.0.0.1:5173/lernzentrale/
npm test
npm run build
```

Ohne echtes GitHub ausprobieren: `node scripts/fake-github.mjs` starten und die App mit `VITE_GITHUB_API=http://127.0.0.1:8787` bauen. Schlüssel: `test-schluessel`.

Vor dem ersten Push einmal `git config core.hooksPath .githooks` setzen. Die Prüfung verhindert, dass Unterlagen, Lernstand oder Schlüssel hochgeladen werden.

## Aufbau

- `app/src/daten`: Datenformat, Speicher auf dem Gerät, Wiederholungsplan, Abgleich mit GitHub
- `app/src/seiten`, `app/src/teile`: Oberfläche
- `app/scripts`: Werkzeuge für die Inhalte im privaten Repository

Der Lernstand besteht nur aus Ereignissen. Jedes Gerät schreibt eigene Dateien, der Stand wird auf jedem Gerät gleich daraus berechnet. So gehen auch bei gleichzeitigem Lernen keine Antworten verloren.
