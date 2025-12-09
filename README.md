# rosctl

RouterOS fleet management controller - manage your MikroTik devices from a single dashboard.

## Current Status

**Backend: COMPLETE** - Ready to run
- FastAPI with async SQLAlchemy
- Device CRUD with encrypted credential storage
- SSH terminal WebSocket proxy (asyncssh)
- JWT authentication (login/register)
- Alembic migrations ready

**Frontend: PARTIAL** - UI exists, needs API integration
- Dashboard, device list, device detail pages (using mock data)
- xterm.js terminal component ready (`components/terminal.tsx`)
- API client ready (`lib/api.ts`)
- TODO: Wire pages to use real API instead of mock data
- TODO: Add login page

## Features

- **Device Management** - Add, edit, remove RouterOS devices
- **SSH Terminal** - Browser-based terminal to any managed device
- **Fleet Overview** - Dashboard showing device status at a glance
- **Real-time Status** - See which devices are online/offline

## Architecture

Controller-direct mode: the rosctl server connects TO your routers via SSH/API. Works with any RouterOS device with SSH enabled - no agent software required.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for full details.

## Quick Start

### Prerequisites

- Python 3.12+
- Node.js 20+
- PostgreSQL 16+
- pnpm

### Option 1: Docker Compose (Recommended)

```bash
# Start all services
docker compose up -d

# Backend API: http://localhost:8000
# Frontend: http://localhost:3000
```

### Option 2: Local Development

**1. Start PostgreSQL**

Either run PostgreSQL locally or via Docker:
```bash
docker run -d --name rosctl-db \
  -e POSTGRES_USER=rosctl \
  -e POSTGRES_PASSWORD=rosctl \
  -e POSTGRES_DB=rosctl \
  -p 5432:5432 \
  postgres:16-alpine
```

**2. Set up Backend**

```bash
cd backend

# Create virtual environment (optional but recommended)
python -m venv venv
venv\Scripts\activate  # Windows
# source venv/bin/activate  # Linux/Mac

# Install dependencies
pip install -r requirements.txt

# Copy environment file
cp .env.example .env
# Edit .env if needed

# Run database migrations
alembic upgrade head

# Start the server
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

**3. Set up Frontend**

```bash
cd frontend

# Install dependencies
pnpm install

# Start dev server
pnpm dev
```

## API Documentation

Once the backend is running, visit:
- Swagger UI: http://localhost:8000/docs
- ReDoc: http://localhost:8000/redoc

## First Steps

1. Register an admin account at `/api/v1/auth/register`
2. Login to get a JWT token
3. Add your first RouterOS device
4. Test the connection
5. Open a terminal session

## RouterOS Device Setup

On each router you want to manage:

```routeros
# Enable SSH
/ip/service/set ssh disabled=no port=22

# Create a user for rosctl
/user/add name=rosctl group=full password="your-strong-password"

# (Optional) Restrict access to controller IP
/ip/firewall/filter/add chain=input src-address=<controller-ip> \
    dst-port=22 protocol=tcp action=accept \
    comment="rosctl: Allow controller SSH" place-before=0
```

## Project Structure

```
rosctl/
├── backend/              # FastAPI backend
│   ├── app/
│   │   ├── api/          # API endpoints
│   │   ├── core/         # Security, SSH manager
│   │   ├── models/       # SQLAlchemy models
│   │   └── schemas/      # Pydantic schemas
│   └── alembic/          # Database migrations
├── frontend/             # Next.js frontend
│   ├── app/              # Pages
│   └── components/       # React components
├── ARCHITECTURE.md       # Full architecture spec
└── docker-compose.yml    # Local dev stack
```

## Next Steps (After Docker is Running)

1. **Start the stack:**
   ```bash
   docker compose up -d
   ```

2. **Run database migrations:**
   ```bash
   cd backend
   alembic upgrade head
   ```

3. **Test the API:**
   - Open http://localhost:8000/docs
   - Register a user: `POST /api/v1/auth/register`
   - Login: `POST /api/v1/auth/login`
   - Add a device: `POST /api/v1/devices`

4. **Wire up the frontend:**
   - Replace `mockDevices` imports with `api.getDevices()`
   - Add login page at `/login`
   - Use the new `<Terminal deviceId={id} />` component

## Key Files

| File | Purpose |
|------|---------|
| `backend/app/main.py` | FastAPI entry point |
| `backend/app/api/devices.py` | Device CRUD endpoints |
| `backend/app/api/terminal.py` | WebSocket SSH proxy |
| `backend/app/core/ssh_manager.py` | SSH session management |
| `frontend/lib/api.ts` | API client with all endpoints |
| `frontend/components/terminal.tsx` | xterm.js terminal component |

## License

MIT
