# PocketBase Setup (`https://pb-portal.bructa.de/`)

1. Öffne das PocketBase Admin-Dashboard unter `https://pb-portal.bructa.de/_/`.
2. Gehe zu **Settings -> Import collections** und lade die Datei `pocketbase/pb_schema.json` hoch (Merge/Import).
3. Falls die `users`-Collection bereits eine andere `id` besitzt, passe die Relationen `customer` in `orders`, `invoices`, `documents` und `messages` auf deine bestehende `users`-Collection an (und füge die Felder `role`, `customer_number`, `company`, `phone`, `plan`, `plan_price`, `next_billing_date`, `payment_method_label`, `account_status`, `last_login_at` hinzu).
4. Setze bei deinem Admin-Konto in `users` das Feld `role` auf `admin` (alternativ kannst du dich direkt mit deinem PocketBase-Superuser anmelden).
5. Hinterlege in den Server-Umgebungsvariablen (`Settings -> Secrets`) einen geheimen 6-stelligen `ADMIN_PIN`.
