# NOVA — Real-Time Video Editing Task Assignment Portal

NOVA is a production-ready, real-time video editing task allocation platform featuring a Rapido-style first-come-first-served task acceptance engine, strict two-role RBAC (`ADMIN` and `EDITOR`), animated **"Catch the Button"** sign-in experience, live Socket.IO notifications, and secure task-scoped file management.

## Tech Stack

- **Frontend:** React 18, Vite, Tailwind CSS v4, Framer Motion, Lucide React, Socket.IO Client, Axios
- **Backend:** Node.js, Express, Socket.IO, Zod, Helmet, Express Rate Limit, Multer
- **Database:** MongoDB + Mongoose (atomic `findOneAndUpdate` task claiming)
- **Authentication:** `bcryptjs` password hashing + JWT in `HttpOnly` cookies (`token_version` session revocation)

## Quick Start

### 1. Environment Setup
Copy `server/.env.example` to `server/.env` and configure your MongoDB URI and JWT secret:

```bash
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/nova_portal
JWT_SECRET=your_strong_secret
CLIENT_ORIGIN=http://localhost:5173
```

### 2. Install Dependencies
```bash
npm install
npm --prefix server install
npm --prefix client install
```

### 3. Seed Demo Workspace (Optional)
Ensures the default Admin account from `server/.env` and creates 3 demo Editors + sample tasks:
```bash
npm run seed
```
- **Admin:** `dhanush1009` (or `sdhanush1009@gmail.com`) / `Dha@2005`
- **Editors:** `alex@nova.app`, `maya@nova.app`, `jordan@nova.app` / `Editor@Nova2026!`

### 4. Run Development Servers
```bash
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend API & Socket.IO: `http://localhost:5000`

### 5. Build & Run Production
```bash
npm run build
npm start
```

### 6. Run Integration & Concurrency Tests
Ensure MongoDB is running (or set `TEST_MONGODB_URI`):
```bash
npm test
```
