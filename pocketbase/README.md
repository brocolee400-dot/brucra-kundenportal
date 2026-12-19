# PocketBase Setup (`https://pb-portal.bructa.de/`)

1. Öffne das PocketBase Admin-Dashboard unter `https://pb-portal.bructa.de/_/`.
2. Gehe zu **Settings -> Import collections** und lade die Datei `pocketbase/pb_schema.json` hoch (ohne *Delete missing collections and fields* zu aktivieren, falls bereits andere Collections existieren).
3. In der Collection `users` wird das Feld `role` verwendet (`admin` -> Admin Dashboard unter `/portal/admin`; `kunde`, `customer`, leer oder unbekannt -> Kunden Dashboard unter `/portal/kunde`).
4. Die API-Regeln prüfen serverseitig `@request.auth.role = "admin"` und verhindern, dass sich Nutzer bei der Registrierung oder Profilbearbeitung selbst `role` setzen.
