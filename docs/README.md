# rosctl Documentation

Technical reference for operators and contributors. For a product overview and quick start, see the [top-level README](../README.md).

| Page | What it covers |
|------|----------------|
| [Architecture](architecture.md) | System topology, components, background services, frontend structure and caching |
| [Connection Modes](connection-modes.md) | Direct, MQTT agent and container agent: capabilities, router setup, enrollment and adoption flow |
| [Customers, Calls and Tickets](customers-calls-tickets.md) | Units from NetBox tenants, the JustCall call log and how calls are matched, tickets stored in Vikunja and how to set it up |
| [API Reference](api.md) | Every REST and WebSocket endpoint with auth requirements, rate limits, and the CRUD whitelist |
| [Data Model](data-model.md) | Database tables, system settings keys, roles and permission sets |
| [Protocols](protocols.md) | MQTT topics, HTTP command polling, container-agent WebSocket, terminal and RoMON WebSocket frames |
| [Security](security.md) | Encryption, authentication, safety guards, what is and is not enforced server-side, hardening checklist |
| [Deployment](deployment.md) | Docker Compose, environment variables, migrations, CI/CD, local development |
| [Roadmap](roadmap.md) | What is done, what is planned, open questions |
| [Container Agent](../agent/README.md) | Go agent: build, configure, deploy, troubleshoot |

The web UI also ships end-user documentation at `/docs` (source: `frontend/app/docs/`). Those pages cover day-to-day usage; the pages here describe how the system actually works.
