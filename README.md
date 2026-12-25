# Ayvo Watch: watch.ayvo-home.eu

Schwachstellen in Ayvo-Systemen melden und bearbeiten: https://watch.ayvo-home.eu. Jedes Mitglied des Ayvo-Discords darf melden und sieht nur die eigenen Meldungen. Cyber Security und die Gründer sehen alles.

Seiten, Gestaltung und Skripte liegen in `public/`. Daten und Rechte: `src/watch.js` im Ayvo-Bot.

- `site.json`: welche Adresse welche Datei zeigt
- `server.js`: liefert diese Dateien aus. Anmeldung, `/api` und alle Daten kommen weiter vom Ayvo-Bot ([ayvo-web-bot](https://github.com/CSchramme/ayvo-web-bot)).

## Lokal ansehen

```sh
BOT_URL=http://localhost:3001 npm start
```

Ohne laufenden Bot siehst du die Seiten, aber keine Daten. Port: 3000 oder `PORT`.

## Veröffentlichen

In der Server-Verwaltung unter **Domains** ist dieses Repository mit watch.ayvo-home.eu verbunden. Nach einem Push auf `main` dort **Jetzt aktualisieren**. Antwortet die neue Version nicht, läuft die bisherige weiter.

Geheimnisse gehören nie in dieses Repository.
