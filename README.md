# rechnungen-app – Haushaltsbuch & Rechnungen (Familie Nickels)

Rechnungsprogramm mit **E-Rechnung** (XRechnung 3.0 und ZUGFeRD/Factur-X EN 16931) für mehrere Firmen.
Die App läuft komplett im Browser; die Daten liegen in einem **privaten** GitHub-Repository (`rechnungen-daten`).

## Stand

- [x] E-Rechnungs-Kern: XRechnung (CII) und ZUGFeRD (PDF/A-3 mit eingebettetem `factur-x.xml`)
- [x] Sichtbares Rechnungs-PDF nach DIN 5008, Schriften eingebettet
- [x] Testfälle: regelbesteuert 19 %/7 %, Kleinunternehmer (§ 19 UStG), Behörde mit Leitweg-ID, Storno (384)
- [x] Automatische Prüfung mit KoSIT-Validator und Mustang (GitHub Actions)
- [x] Oberfläche: Firmen (mehrere), Kunden, Rechnungen, Prüfen & Ausstellen, Storno, Zahlungsstatus
- [x] Ablage im privaten Daten-Repository: jede Änderung ein Commit, Konfliktschutz für lückenlose Nummern
- [x] Eingangsrechnungen lesen und im Original archivieren (inkl. automatischer KoSIT-/Mustang-Prüfung)
- [x] Export (ZIP mit allen Rechnungen + Rechnungsausgangsbuch als CSV), Änderungsprotokoll
- [x] Demo-Modus zum Ausprobieren ohne GitHub-Token
- [x] Bank: Kontoauszug-Import (Commerzbank-/Deutsche-Bank-CSV, CAMT) mit automatischem Zahlungsabgleich
- [x] E-Mail-Versand mit ZUGFeRD-Anhang über das eigene Postfach (Gmail, GMX, iCloud, SMTP)

- [x] Haushalt: gemeinsame Einkaufsliste, Monatsausgaben, Fixkosten
- [x] Firmen getrennt, gemeinsames Login (Passwort pro Gerät, Token AES-verschlüsselt)
- [x] EÜR je Firma: Betriebsausgaben mit Belegen und Vorsteuer, Jahresauswertung, CSV
- [x] Briefkopf: Logo, Kopfzeile, Akzentfarbe, eigene Fußzeile, Muster-Vorschau

## Benutzung

App öffnen: **https://caninickels-cpu.github.io/rechnungen-app/** – beim ersten Mal einen Token anlegen (Anleitung steht in der App).

## Entwicklung

```bash
npm install
npm test        # erzeugt Testrechnungen in /tmp/erechnung-test und prüft sie
npm run dev     # Oberfläche lokal starten
```

Hinweis: Das Programm setzt die gesetzlichen Anforderungen nach bestem Wissen um. Es ersetzt keine steuerliche Beratung.
