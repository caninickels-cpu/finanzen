# rechnungen-app

Rechnungsprogramm mit **E-Rechnung** (XRechnung 3.0 und ZUGFeRD/Factur-X EN 16931) für mehrere Firmen.
Die App läuft komplett im Browser; die Daten liegen in einem **privaten** GitHub-Repository (`rechnungen-daten`).

## Stand

- [x] E-Rechnungs-Kern: XRechnung (CII) und ZUGFeRD (PDF/A-3 mit eingebettetem `factur-x.xml`)
- [x] Sichtbares Rechnungs-PDF nach DIN 5008, Schriften eingebettet
- [x] Testfälle: regelbesteuert 19 %/7 %, Kleinunternehmer (§ 19 UStG), Behörde mit Leitweg-ID, Storno (384)
- [x] Automatische Prüfung mit KoSIT-Validator und Mustang (GitHub Actions)
- [ ] Oberfläche: Firmen, Kunden, Rechnungen, Ausstellen, Archiv im Daten-Repository
- [ ] Viewer für eingehende E-Rechnungen

## Entwicklung

```bash
npm install
npm test        # erzeugt Testrechnungen in /tmp/erechnung-test und prüft sie
npm run dev     # Oberfläche lokal starten
```

Hinweis: Das Programm setzt die gesetzlichen Anforderungen nach bestem Wissen um. Es ersetzt keine steuerliche Beratung.
