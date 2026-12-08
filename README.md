# RHTHM

A calm, subscription-free family command center with shared calendars, dinner planning + grocery aisle sync, chore charts with streaks & Buddy timers, Star Rewards, shared lists, Magic Import ("Sidekick"), Kid Focus Mode, and an ambient Photo Frame wall display.

## Quick Start (Zero Dependencies)

Requires **Node.js 22+**.

```bash
cd /home/antigravity/brandondithberry/rhthm
npm start
```

Open `http://localhost:3847` on any device on your home network (or mount an iPad / Android tablet in the kitchen and add it to the Home Screen via the built-in PWA manifest!).

## Multi-Device Live Sync & Persistence

- All changes persist atomically to `data/rhthm-state.json` (override path with `DATA_DIR=/path/to/data`).
- Connected phones, laptops, and kitchen tablets receive instant updates over Server-Sent Events (`/api/events`).
- Uploaded family photos are stored in `data/photos/`.

## Live `.ics` Calendar Sync & Export

- Subscribe to Google Calendar, Apple iCloud (`webcal://`), or Outlook `.ics` feed URLs in **Magic Import**.
- Export the entire family calendar anytime at `/api/export.ics`.

## Docker Deployment

```bash
docker build -t rhthm .
docker run -d -p 3847:3847 -v rhthm_data:/data --name rhthm rhthm
```

## Run Automated Tests

```bash
npm test
```
