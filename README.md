# Alcovia assistant tools

[![API tests](https://github.com/karrtik18/alcovia-tool-service/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/karrtik18/alcovia-tool-service/actions/workflows/tests.yml)
![Node.js](https://img.shields.io/badge/Node.js-18%2B-357547)

[Live tool catalogue](https://alcovia-tool-service.onrender.com/tools) · [Health check](https://alcovia-tool-service.onrender.com/health) · [Data notes](DATA-TRAPS.md)

**Public demo** uses synthetic data. Anyone can supply a sample identity. Five reads are enabled. Run locally to test all eight tools and reset. Never submit real student information.

Run **`node server.js`** from the project root with Node.js 18 or newer. No install, API keys or database needed. The service listens at [127.0.0.1:3000](http://127.0.0.1:3000/tools). Set `PORT` to change the port.

Run **`node --test`** for the suite or **`node --test test/samples.test.js`** to compare all eight HTTP responses with [the examples](data/sample_calls.json). Tests use temporary logs and separate ports.

## API

- `GET /tools` lists descriptions, argument schemas and error guidance.
- `POST /tools/list_sessions` accepts JSON such as `{"caller_id":"P007","role":"parent","args":{"student_id":"ST008","status":"upcoming"}}`. Check `ok` before using `data`. Tool refusals return HTTP 200 with `ok:false` and an error code and message.
- `POST /reset` clears `actions_log.jsonl` and restores the original records. Use only in a trusted test environment.

## Decisions from the data

- **Access.** The app must authenticate and supply the exact caller ID and role. Teens see themselves. Parents and coaches need matching links in both records. P004 has two children with different coaches. ST008 has two parents. Only approved response fields leave the service, excluding contact details and internal notes. Unknown IDs return `not_found` and unrelated records return `forbidden`. This distinction reveals whether an ID exists.
- **Dates.** All decisions use `data/meta.json`. Compare UTC and IST as instants, collapse duplicate S057 and exclude stale S006 and cancelled S009 from upcoming sessions. Progress uses inclusive dates, day-first slash dates and normalized student IDs.
- **Missing or conflicting data.** ST015 has no roadmap (`not_found`) and no progress (empty list). ST002’s plan and later note L057 disagree. Each tool reports its own dated source. FAQ search prefers the newest visible version, restricts internal entries to coaches and can return no results for unfamiliar wording.
- **Moves.** Require a future scheduled session, an explicit time and offset, and no student or mentor overlap. I interpret F017 as 12 hours’ notice before the current start and three successful moves per student per IST calendar month of the request. F016 blocks new slots from Dec 30 through Jan 3 inclusive. Existing S068 stays visible.
- **Storage.** One process logs successful actions before applying them and replays the log on startup. Nothing is sent externally. Git ignores the private log.

## Render

Use a Node web service on `main`. Build with `node --test`, start with `node server.js` and check `/health`. Render supplies `PORT` and `RENDER=true`, enabling public binding and read-only mode. GitHub Actions tests pushes and pull requests on Node 24.
