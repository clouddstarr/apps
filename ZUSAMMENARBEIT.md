# App-Werkstatt

## Parallel mit Codex und Claude

1. Vor dem Bearbeiten `git fetch origin` ausführen und offene Pull Requests, Issues sowie Arbeitszweige prüfen. Ohne Zugriff den lokalen Stand als ungeprüft kennzeichnen.
2. Pro Aufgabe ein eigener Zweig ab aktuellem `origin/main` und ein eigenes Arbeitsverzeichnis. Nutze `codex/<aufgabe>` oder `claude/<aufgabe>`. Bestehende Automatisierungen behalten ihre reservierten Zweige. Bei Fortsetzung den passenden Aufgabenstand aufnehmen.
3. Umfang und betroffene Dateien früh im zugehörigen Issue oder Entwurf festhalten. Bei Überschneidungen getrennte Bereiche wählen oder eine Übergabe vereinbaren. Keine fremden Änderungen zurücksetzen, keine erzwungenen Pushes.
4. Nur eigene Dateien gezielt committen. Vor Übergabe den aktuellen Hauptzweig erneut abrufen, Änderungen vergleichen, Konflikte inhaltlich lösen und betroffene Tests erneut ausführen. Unklare Konflikte offen benennen.
5. Über Pull Request integrieren. Vor dem Merge den geprüften Commit und die aktuellen Prüfungen kontrollieren. Bestehende Freigabe- und Deploymentregeln bleiben gültig. Keine direkten Pushes auf main.
6. Im Pull Request Aufgabe, Bearbeiter, geprüften Stand, Tests und offene Punkte dokumentieren. Entwicklung, freigegebene Version und tatsächlich installierte Version separat angeben. Keine Zugangsdaten oder privaten Testdaten einchecken.
