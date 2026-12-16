# Customers, Calls and Tickets

rosctl is also the support desk for the properties it manages: who lives where, who called, and what is being done about it. Three pages build on each other.

| Page | What it holds | Where the data comes from |
|------|---------------|---------------------------|
| **Customers** (`/customers`) | Units (apartments, suites) and the people reachable at each | Units from NetBox tenants; contacts are kept in rosctl |
| **Calls** (`/calls`) | The support lines' call log, and the unit each call was with | JustCall, copied every few minutes |
| **Tickets** (`/tickets`) | Support work on a unit, with comments and the calls behind it | Stored as tasks in Vikunja; unit, caller and assignee kept in rosctl |

Nothing is created automatically from a call. A call is matched to a unit when rosctl can be sure of it, and a person opens a ticket from a call, or adds the call to an open ticket, when there is work to do.

## Units come from NetBox

Units are read-only in rosctl. NetBox is where they are added, renamed and removed.

| NetBox object | Convention | Example |
|---------------|------------|---------|
| Tenant group | One per building: `<site>.<building>` | `000027.001` |
| Tenant | One per unit: `<group>.Unit<number>` | `000027.001.Unit101` |
| Tenant description | The account name agents use for the unit | `FedSunriseUnit101` |
| Custom field `building` on the tenant group | The building's address or name | `5010 N Nob Hill Rd, Sunrise, FL` |
| Custom field `unit_groups` on the site | The tenant groups that belong to the site | `000027.001` |

The units sync runs after every NetBox device sync (`netbox_sync_interval`) and on **Customers → Sync from NetBox**. It uses the NetBox address and token saved in Settings. A site named in NetBox that rosctl does not have yet is created. A tenant that disappears from NetBox is not deleted: the unit is marked removed (`units.removed_at`) so its contacts, calls and tickets are kept, and it comes back if the tenant returns.

Contacts (name, phone, email, notes) are added on the unit's page or saved from a call. Phone numbers are stored as digits so a caller can be looked up. The same number may be on several units (a property manager), and a unit may have several numbers.

## Calls come from JustCall

**Settings → JustCall** takes the API key and secret (stored encrypted) and the sync interval. The first sync reads 30 days; later syncs re-read the last 3 days, because notes and dispositions are added to a call after it ends. JustCall is only read, never changed.

Each call ends up in one of these states:

| State | When |
|-------|------|
| **Matched** | The number is recorded at exactly one unit (automatic), or a person picked the unit |
| **Suggested** | The agent's note names one unit's account (the tenant description). One click confirms it |
| **Needs a unit** | Neither of the above. Assigning it saves the number on the unit, so later calls match by themselves |
| **Set aside** | Not a customer (a vendor, a wrong number). Later calls from the number are set aside as they arrive |

A number recorded at several units is never matched automatically. Calls a person assigned are never changed by the sync. A call a person took the unit off stays without one. A waiting call whose notes name a different unit than the number's is left for a person. Assigning a set-aside call with the number remembered brings the number's other calls out of set-aside. Changing or deleting a contact's number sends the calls that were matched through it back to waiting; calls a person assigned stay.

Saving a ticket without changing its text leaves the description in Vikunja as it is, so formatting written there survives. A ticket is only removed from rosctl as "deleted in Vikunja" when Vikunja still answers for the project; a wrong address gives an error instead. A site that has units cannot be deleted.

A ticket opened from a call that had no unit yet takes the unit once one of its calls is given one (by a person, by Confirm, or by the number being saved on a unit). A ticket that already has a unit is never changed.

A call with no ticket shows a pointer ("TKT-6 open") when its unit, or failing that its number, already has an open ticket, so the call is added to that ticket instead of a second one being opened.

The dashboard carries a support row under the device tiles (with All devices selected, once there are calls or tickets): calls in the last 24 hours, callers waiting for a call back, numbers needing a unit, and open tickets. Each tile opens its list; the first names any property having a busy day.

The **By property** tab counts calls per property for the chosen period, busiest first. A call counts for the property of its unit, of the unit its notes suggest, or of the account its notes name when rosctl has no units for it. A property is marked busy when its last 24 hours hold at least five calls and three times its daily average. Clicking a property lists its calls. The Network column shows how many of the site's devices in service are offline right now, which is the first thing to check when a property's calls pile up.

The **Call back** tab lists callers who rang in the last 7 days without getting through (missed, abandoned, voicemail) and have not been spoken to since, most recent first, with how often they tried and whether an agent tried back. A caller leaves the list once a call with their number connects, when someone marks them **Done** (reached by text or in person; a later missed call puts them back), or when the number is set aside. The search box narrows the list.

**Confirm all clear ones** on the Suggested tab confirms every clear-cut suggestion in one step: a number whose waiting calls' notes name one unit and nothing else. It first shows how many numbers and calls that covers. A number whose notes name two units, also name an account with no unit, or that is already recorded at another unit is left for a person.

A site is shown by the property's name when it has one, as "Liberty Terrace (000017)". The name is the NetBox site's description, copied into the site's description in rosctl when that is empty; a description someone wrote in rosctl is kept.

**Missing units** lists the accounts agents name in notes that have no unit in rosctl, grouped by property. It is the priority list for adding units to NetBox: once a property's units exist, its waiting calls become one-click suggestions.

Transcripts come from JustCall AI's per-call record (`/calls_ai/{id}` with `fetch_transcription=true`); the call list never carries them. After each sync rosctl asks for the transcript of recorded calls that have none, newest first and at most 30 a sync, so a backlog fills in over a few hours. A call JustCall has nothing for is asked again hourly for a day, then left alone. Without JustCall AI on the account, calls carry agent notes, dispositions, voicemail text and a recording link.

## Tickets are stored in Vikunja

[Vikunja](https://vikunja.io) is a small task tracker (one container, about 50 MB of memory). rosctl uses one Vikunja project as the ticket store and talks to it as a single service account.

| Kept in Vikunja | Kept in rosctl |
|-----------------|----------------|
| Title, details, priority, open or closed, comments | Unit, caller number and name, linked calls, assignee (a rosctl user), who opened it |

rosctl keeps a copy of the title, state, priority and dates so tickets can be listed and searched with their units. The copy is refreshed on every change made here, whenever a ticket is opened, and every 5 minutes for changes made in Vikunja's own pages. A task created directly in Vikunja becomes a ticket with no unit. A task deleted in Vikunja disappears from rosctl the next time the ticket is opened.

Consequences of the single service account:

- Vikunja shows every task and comment as written by the service account. rosctl records the author's username at the top of each comment and shows it as the author.
- The assignee exists only in rosctl. Vikunja's own assignee field is not used.
- Vikunja's board does not show the unit or caller. Work tickets in rosctl; use Vikunja's pages for bulk views if wanted.

### Working a ticket

- **From a call**: the **Ticket** button on a call row opens a dialog that lists the open tickets for that unit or caller first (**Add call**), then a form for a new ticket prefilled from the agent's note and voicemail text. A call belongs to at most one ticket.
- **By hand**: **New ticket** on the Tickets page or on a unit's page.
- **On the ticket page**: edit the title and details, comment, **Comment and close**, reopen, change priority, assignee and unit. Linked calls are shown with their notes, voicemail, summary, transcript and recording, and can be removed from the ticket.
- A ticket without a unit or caller takes them from the first call added to it.

Opening, editing and commenting need the `tickets:write` permission. Editing contacts and assigning calls need `customers:write`. Reading is open to every signed-in user.

### Setting up Vikunja

The compose file runs Vikunja as `rosctl-vikunja` on port 3456 with registration turned off.

```bash
docker compose up -d vikunja
docker exec rosctl-vikunja /app/vikunja/vikunja user create -u rosctl -e rosctl@example.com -p '<password>'
```

1. Sign in at `http://<host>:3456` as that user and create a project (for example "Support tickets" with the identifier `TKT`). Its number is in the address: `/projects/2`.
2. Under **Settings → API Tokens** create a token with these permissions: tasks (create, read all, read one, update, delete), task comments (create, read all, read one, update, delete), projects (read all, read one).
3. In rosctl, **Settings → Tickets (Vikunja)**: enter the address the backend reaches Vikunja at (`http://vikunja:3456` inside compose), the project number and the token, enable it, save, and press **Test connection**.

The **Open in Vikunja** link on a ticket uses the same address, so it only works from a browser when that address is reachable from the browser too.

Set `VIKUNJA_SECRET` and `VIKUNJA_PUBLIC_URL` for anything but local use (see [Deployment](deployment.md#production-overrides)). Vikunja's data is in the `vikunja_db` volume (SQLite) and attachments in `vikunja_files`; back both up with the rosctl database, since a ticket's text lives only there.

Email is not connected: tickets are opened from calls or by hand.
