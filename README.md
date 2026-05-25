# Mafia — gra towarzyska (Vue + Quasar)

Wieloosobowa gra Mafia w przeglądarce: pokoje, czat na żywo, role (mafia, detektyw, medyk, harakiri), fazy nocy/dnia oraz tryb demo z botami AI.

## Stos technologiczny

| Warstwa | Co | Gdzie hostować |
|---|---|---|
| Frontend | Vue 3 + Quasar (statyki) | **Firebase Hosting** ✓ |
| Backend | Node + Express + Socket.io (stan w pamięci) | **Render / Fly.io / Railway / Cloud Run** (NIE Firebase Hosting) |

> ⚠️ Firebase Hosting nie obsługuje WebSocket / Socket.io. Backend musi działać na osobnym serwerze.

## Lokalny development

```bash
npm install
npm install --prefix server
npm install --prefix client
npm run dev
```

- Frontend: http://localhost:5173
- Backend: http://localhost:3001

## Zasady gry (skrót)

- **5–30 graczy** w pokoju
- **Mafia: ~20–25 %** wszystkich; jeśli wyliczenie daje &lt; 20 %, dodawana jest **jedna** mafia (np. 6 → 2)
- Zawsze: **detektyw**, **medyk**; przy **7+ graczach** dodatkowo **harakiri**
- Reszta: obywatele

Fazy: `lobby → role_reveal → discussion → night → day_announce → day_vote → discussion → …`

Wygrana: mafia gdy liczebność ≥ obywatele; miasto gdy mafia wyeliminowana.

## Deploy

### 1. Backend (najpierw)

Backend trzeba uruchomić zanim podepniesz frontend, bo wartość `VITE_SOCKET_URL` w buildzie klienta wskazuje na adres backendu.

**Render.com (najprostsze):**
1. Połącz repo z Render
2. Stwórz Web Service typu Node, root directory: `server`, build command: `npm install`, start command: `node index.js`
3. Ustaw zmienną środowiskową `CORS_ORIGIN=https://mafia-20487.web.app,https://mafia-20487.firebaseapp.com`
4. Otrzymasz URL typu `https://mafia-XXX.onrender.com`

**Fly.io / Railway / Cloud Run:** to samo — wystaw port 3001, ustaw `CORS_ORIGIN`.

### 2. Frontend (Firebase Hosting)

```bash
npm run firebase:login           # raz, pierwszy raz
echo "VITE_SOCKET_URL=https://twoj-backend.onrender.com" > client/.env.production
npm run deploy:hosting
```

Po wdrożeniu strona dostępna na:
- https://mafia-20487.web.app
- https://mafia-20487.firebaseapp.com

### 3. Lokalny podgląd produkcyjny (emulator Firebase)

```bash
npm run build
npm run firebase:emulator
```

## Zmienne środowiskowe

### Klient (`client/.env.production`)
```
VITE_SOCKET_URL=https://twoj-backend.onrender.com
# Firebase web config – pasują domyślne, można nadpisać:
# VITE_FIREBASE_API_KEY=...
# VITE_FIREBASE_PROJECT_ID=...
```

### Serwer
```
PORT=3001
CORS_ORIGIN=https://mafia-20487.web.app,https://mafia-20487.firebaseapp.com
```

## Testy

```bash
node server/tests/e2e.js   # pełna rozgrywka 5 graczy (reconnect, privacy medyka, restart)
node server/tests/bots.js  # tryb demo z botami AI + chat
```

## Struktura

```
Mafia/
├── client/                Vue + Quasar (Firebase Hosting)
│   ├── src/services/firebase.js
│   ├── src/services/socket.js
│   ├── src/pages/
│   ├── src/components/
│   └── .env.example
├── server/                Express + Socket.io (osobny hosting)
│   ├── game/engine.js
│   ├── game/bots.js
│   └── index.js
├── firebase.json          Konfiguracja hostingu
└── .firebaserc            Projekt Firebase
```
