# PocketBase Setup (`https://pb-admin.bructa.de/`)

## 1. Zentrales BRUCTA Admin-PocketBase (`pb_schema.json` -> `pb-admin.bructa.de`)

- Enthält **ausschließlich** BRUCTA-interne Verwaltung (`_superusers` + `tenants` + `admin_aktivitaet` + `admin_rechnungen`).
- `admin_rechnungen` speichert BRUCTA-Rechnungen an Firmenkunden (Umsatz). Kunden erhalten ausschließlich eine Kopie im Portal-Bereich **Abo & Zahlung → Zahlungsverlauf** und haben niemals Zugriff auf PocketBase Admin UI (`/_/`).
- Import über: `https://pb-admin.bructa.de/_/` → **Settings** (Zahnrad) → **Import collections** → Datei `pocketbase/pb_schema.json` laden.

## 2. Tenant-PB Master Template (`pb_tenant_schema.json` -> `https://pb-{slug}.bructa.de`)

Jede Firma erhält ihre eigene isolierte PocketBase-Instanz mit genau diesen 8 Collections (kein `firma_id`, kein `tenant_id`, kein `isAdmin`, keine Collection `firmen`/`tenants`):
- `users` (`name`, `email`, `rolle`: `kunde` / `mitarbeiter` / `firmen-admin`, `telefon`, `avatar`)
- `kunden` (`firma`, `ansprechpartner`, `email`, `telefon`, `strasse`, `plz`, `ort`, `ust_id`)
- `auftraege` (`kunde`, `titel`, `beschreibung`, `status`: `Neu`/`In Arbeit`/`Abgeschlossen`, `datum`)
- `rechnungen` (`kunde`, `auftrag`, `betrag`, `betrag_mwst`, `status`: `Bezahlt`/`Offen`/`Überfällig`/`Fehlgeschlagen`, `faellig_am`, `rechnungs_email`, `pdf`)
- `nachrichten` (`absender`, `empfaenger`, `betreff`, `text`, `gelesen`, `datum`)
- `termine` (`titel`, `datum`, `ort`, `beschreibung`)
- `dokumente` (`titel`, `datei`, `kunde`, `datum`)
- `einstellungen` (1 Record: `tarif`, `testphase_endet_am`, `vertragsstart`, `naechste_abbuchung`, `zahlungsmethode`, `iban`, `kontoinhaber`, `sepa_mandat_am`, `automatische_verlaengerung`, `rechnungs_email`, `ust_id`)
