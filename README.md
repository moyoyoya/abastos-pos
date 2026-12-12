# Abastos Brew · Punto de venta

Web app hosted on GitHub Pages. Data lives in Firebase (Firestore) and every phone keeps an offline copy:
sales keep working without signal and upload when it returns. Several phones can sell at the same time.

## Environments: production and QA
- Production: `moyoyoya.github.io/abastos-pos/` (repo `abastos-pos`, Firebase project `abastosbrew-gdl`).
- QA: `moyoyoya.github.io/abastos-pos-qa/` (repo `abastos-pos-qa`, its own Firebase project). Same files in both repos.
- The address picks the environment (`ENVS` near the top of `index.html`): QA gets its own database, logins, per-phone
  settings and offline cache, a red "QA · Pruebas" band, and installs as "QA Abastos".
- Rules: `firestore.rules` → production project; `firestore-qa.rules` → QA project (only the super user's UID differs).
- Release flow: upload to the QA repo → test → upload the same files to the production repo.
- Real data for testing: in production, Más → Respaldo y ajustes → "Enviar respaldo" (the .txt file); in QA, signed in
  as super user, "Restaurar" that file. Users are not copied: QA has its own logins.

## Files
- `index.html` – the whole app (UI + logic). Firebase config and `SUPER_UID` are at the top of the script.
- `firestore.rules` – security rules. Paste into Firebase Console → Firestore Database → Rules → Publish.
- `sw.js` – caches the app, fonts and the Firebase SDK so the app opens without internet. Cache names include the site's address, so production and QA never clear each other's.
- `manifest-qa.webmanifest` – the QA site's install name and color.
- `firestore-qa.rules` – the same rules for the QA project.
- `manifest.webmanifest`, `icon-*.png`, `logo.png` – installable app, Abastos Brew branding.

## One-time setup
1. Firebase Console → Authentication → Users → **Add user** (your email + password). Copy its **User UID**.
2. (Done) Super user UID `pNHsoXTZelQyNl785pceyifj30b2` is set in both `index.html` and `firestore.rules`.
3. Publish `firestore.rules` in the console (Firestore Database → Rules → paste → Publish).
4. Authentication → Settings → Authorized domains → add `moyoyoya.github.io`.
5. Upload `index.html`, `sw.js`, `manifest.webmanifest`, `logo.png`, `icon-192.png`, `icon-512.png` to the GitHub repo.
6. Open the app, sign in as super user, then: Más → Respaldo y ajustes → **Usuarios** → create the other accounts.
   Create users from the app, not from the console (the app also saves their role).
7. Products: on an empty shop, Productos → "Restaurar menú base" loads the printed menu (29 items).

## Roles
| | Super | Admin | Cajero |
|---|---|---|---|
| Sell, inventory deliveries, expenses, close the day, see everything | ✓ | ✓ | ✓ |
| Void or edit sales, delete expenses, physical counts | ✓ | ✓ | — |
| Edit products/prices, create supplies, settings | ✓ | ✓ | — |
| Create users, change roles, set new passwords, deactivate (never the super user) | ✓ | ✓ | — |
| Restore backups | ✓ | — | — |

Enforced twice: the app hides what a role can't do, and `firestore.rules` rejects it on the server.
Deactivating a user (Usuarios → Desactivar) locks them out at once; their past sales stay.

## Logins
- Sign in with a **username** or an email. Creating a user only needs username, password and role; display name (defaults to the username capitalized) and email are optional.
- Username-only accounts use an internal address `username@abastosbrew-gdl.firebaseapp.com` (no mail is sent there).
  `logins/{username}` maps the username to that account; it can be read before signing in but reveals nothing without the password.
- Everyone can change their own password in Mi cuenta. Admins can set a new one for anyone except the super user
  (this creates a fresh login with the same username, email mapping, name and role; the old one is deactivated).

## Data model (Firestore)
`products`, `inventory` (stock changed only by increments, so concurrent sales add up), `movements`,
`sales` (each with `createdBy`), `dailyStats/{day}` (running totals for fast summaries), `expenses`,
`closures/{day}`, `settings/main`, `settings/menuBase`, `preparations`, `users/{uid}`.
Each supply keeps its last 8 purchase prices in `inventory/{id}.purchases`.

## Time
- Everything uses Guadalajara time (`America/Mexico_City`), whatever the phone's own time zone.
- Each phone measures its clock against Firebase's server time when online (`clock/{uid}`) and corrects for the gap,
  so a phone with the wrong time still records sales on the right day. A banner warns if the phone is off by 2+ minutes.

## Automatic day close
- At 11:50 pm shop time, any phone with the app open closes the day if nobody did. Days missed that way are closed the
  next time any phone opens the app online.
- The shop takes all the cash out every night. Automatic closes have no cash count and assume everything was withdrawn,
  so each day starts at $0. They refresh themselves if late sales sync in. Closing by hand ("Cerrar con conteo") replaces them.
- Safety: missing/invalid amounts count as 0; each phone remembers what it wrote per day and won't rewrite the same close
  within 10 minutes; after 30 automatic-close writes in one session it stops until the app is reopened. (Before v29 an
  invalid value made every open phone rewrite a close every few seconds, using up the free plan's 20,000 writes a day.)
- Closing by hand: "Retiro" empty means everything is withdrawn. Typing a smaller amount leaves the rest as the next day's starting cash.

## Editing a sale
Admins: Ventas → Editar loads the sale into the cart. Add/remove items or change payment, then "Guardar cambios".
Day totals and inventory are adjusted by the difference. Every edit keeps the version it replaced (`edits`), and "Ver cambios" (or tapping the "Editada" label) opens a popup: original order (time, seller) and each change with time, who, and what changed.

## Menu base
- `settings/menuBase` holds the shop's default menu (products, prices, flavours, supplies used).
- The first time an admin opens v19 online, the menu they have at that moment is saved as the base automatically.
- Productos → **Guardar como menú base** (admins) updates it after menu changes. **Restaurar menú base** puts back
  products that were deleted or changed since; products added later are left alone. It always asks first.
- The printed menu in the code (`MENU`) is only used when the shop has no products at all.

## Purchases and costs
- Gastos → **Compra de insumos**: one row per thing bought (supply, quantity in its unit, amount paid). Saved as one expense
  (category Insumos), records each price in the supply's history, and optionally adds the quantities to stock.
  "+ Nuevo insumo…" creates a supply on the spot. Deleting the expense also removes its prices from the cost history.
- **Preparaciones** (Más → Costos): cooked intermediates such as cooked meat, sauces or totopos. A batch uses supplies or
  other preparations and yields an amount (1 kg raw meat → 800 g cooked). Used for cost only; they don't move inventory.
- Product recipes can mix supplies (deducted from stock when sold) and preparations (cost only). Variants can use either.
- **Costos** tab (admins and super user only; cashiers don't see it, but can still record purchases in Gastos): every dish (and variant) with cost, price, profit and margin, flagged against a target margin (admins set it).
  The cost comes from the latest purchase or the average of the last 3–6 purchases (switch at the top, per phone).
  Tap a dish to see its breakdown. Admins can "Fijar costo" for a supply with no purchases yet.

## Selling
Payment defaults to Efectivo (tap another method if needed); "efectivo recibido" isn't asked. A sale is: products → Cobrar.
Optional **note per item** ("+ nota" on a cart line: "mucha azúcar", "sin crema"). With more than one unit, the note panel offers
"Misma nota para los N" (one note for the whole line; same product + same note merge) or "Una para cada uno" (one field per
unit, kept in order and never grouped; stored as `notes: [...]`, '' = no note). "+" adds a unit without a note. Notes show in the cart, Ventas and open
orders, print under the item on every ticket, appear in edit history, and export in the sales CSV (`nota_producto`).
(Older sales may still carry a sale-level `note`; it's still shown.)

## Pedidos (orders charged at the end)
- In the sale, **Pedido** saves the items (with their notes) as an open order in `orders/{id}`, synced to every phone, and
  prints a kitchen ticket (comanda): small "PEDIDO hh:mm · who" title, then each item in big letters with its note
  underneath; no logo or prices. No questions asked.
- A small "Pedidos abiertos: N" chip on Vender opens the list: **Abrir / cobrar** (loads it into the cart: change items and
  tap Guardar, or charge it), **Imprimir comanda** (marked MODIFICADO if it changed), **Cancelar**.
- An open order counts nowhere. Charging it creates a normal sale (with `orderId`) and closes the order in the same write.
- Needs the `orders` rule (in both `firestore.rules` and `firestore-qa.rules`).

## Receipt printer (per phone)
- Generic 58 mm Bluetooth thermal printers (ESC/POS). Más → Respaldo y ajustes → Impresora de tickets → Conectar impresora.
- Cobrar prints the business copy (COPIA NEGOCIO) when "Imprimir la copia del negocio al cobrar" is on.
- The customer copy is optional: tick "Ticket para el cliente" in the sale. It waits for a tap after the business copy,
  so there's time to tear off the first ticket (the printer has no cutter). Ventas → Imprimir reprints either copy.
- Uses Web Bluetooth: works in Chrome on Android. Browsers on iPhone don't support it; use the free "Bluefy" app there.
- A print failure never blocks or loses a sale.

## Offline behaviour
- First sign-in on each phone needs internet. After that the app opens and sells offline.
- The header shows "Sincronizado", "Subiendo…" or "Sin internet · cambios guardados aquí".
- Close the register only after every phone has synced, or their sales won't count yet.

## Publishing an update
1. Upload the changed files to the repo (GitHub Pages redeploys in about a minute).
2. Bump `VERSION = 'abastos-pos-v30'` in `sw.js` to the next number.
3. Phones pick up the new version the next times they open the app with internet.

## Backups
"Enviar respaldo" exports the cloud data (all phones) as a full backup `.txt` plus CSVs for sales,
inventory, movements, expenses and closures. The super user can re-upload a backup file with "Restaurar".

## PIN lock (optional, per phone)
Respaldo y ajustes → Seguridad. A quick lock on top of the login for a phone left on the counter.
