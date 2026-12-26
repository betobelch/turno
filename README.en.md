<div align="center">

# Turno

**Work schedules on a single board: drag shifts, see which rule would break before you drop, and publish the week once it holds together.**

![Angular](https://img.shields.io/badge/Angular_22-0F0F11?style=flat-square&logo=angular&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![RxJS](https://img.shields.io/badge/RxJS-B7178C?style=flat-square&logo=reactivex&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-2EAD33?style=flat-square&logo=playwright&logoColor=white)
[![CI](https://github.com/betobelch/turno/actions/workflows/ci.yml/badge.svg)](https://github.com/betobelch/turno/actions/workflows/ci.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](LICENSE)

[🇧🇷 Português](README.md) · 🇺🇸 English

</div>

![Building a week: an afternoon shift lands on Monday, the next morning is refused for lack of rest, and the 5x2 pattern fills in the team](docs/montagem.gif)

**[Open Turno](https://turno.bittracos.workers.dev)**: runs in the browser, no sign-up.

> [!IMPORTANT]
> The rules here are configurable examples and **not legal advice**. Before any real use, check every value with HR and legal counsel against the applicable law and collective agreements.

## The problem

In garages, hospitals and stores, the schedule usually lives in a spreadsheet. It accepts anything: one person in two places, six hours of rest between shifts, an empty post on Sunday. The mistake only shows when someone is missing. And every swap agreed in the hallway has to be checked again by hand.

## The solution

- **Week and month board** with drag and drop, copy, click or keyboard. Undo and redo cover everything.
- **Validation while you drag:** cells that would break a rule change right away, and the piece says why. Blocks prevent; warnings inform.
- **Coverage by shift and post** at the foot of the board: scheduled, needed, missing and extra.
- **Batch fill:** 5x2, 6x1 and 12x36 patterns with staggered days off, and copy to the next week.
- **Draft, published and closed:** a week with a block cannot be published.
- **Swaps:** an employee asks for or offers a shift, a colleague accepts and the manager approves. Both people's rules are checked first.
- **Day panel:** who is working, who starts next and where people are missing.
- **Reports** on hours, night hours, days off and swaps, with CSV, plus the weekly schedule on one A4 sheet.
- **Portuguese and English**, light and dark themes, change history.

## Technologies

- **Angular 22** without Zone.js: standalone components, signals, `@if`/`@for`/`@defer` and typed reactive forms.
- **Angular CDK** for dragging, dialogs, menus and focus. The look is custom, with no Angular Material.
- Strict **TypeScript 6**, and **RxJS** for async flows.
- **Vitest**, **Angular Testing Library**, **Playwright** and **axe**.
- **ESLint**, **Prettier** and **GitHub Actions**.

### Architecture

```text
src/app/
  domain/      rules, coverage, patterns, swaps and reports: plain TypeScript
  core/        API client, session, guards, interceptors, languages and clock
    mock/      simulated API, with configurable delay and failures
  shared/      magnet, fields, dialogs, notices and icons
  features/    one folder per screen, loaded on demand
e2e/           full flow and accessibility, against the production build
docs/          OpenAPI contract
tools/         color checker and local server for the build
```

The domain knows nothing about Angular, and ESLint keeps it that way. Screens only talk to an HTTP client. In the demo an interceptor answers, checking role, week status and rules as a server would. The contract is in [docs/openapi.yaml](docs/openapi.yaml), and a test compares its routes and fields with the simulator's.

### Real server

[Turno API](https://github.com/betobelch/turno-api), in Java and Spring Boot, follows the same contract. With it running at `http://localhost:8080`:

```bash
npm run start:api
```

The command swaps `environment.ts` for `environment.api.ts`, which turns `useMockApi` off and sets `apiUrl`. Sign-in then asks for email and password, an expired token is renewed on its own, and the server confirms each rule while you drag. If two people edit the same week, the second one is told and nothing is silently lost.

To deploy this way, add the API address to `connect-src` in `public/_headers`.

### Rule engine

Each rule is a pure function: it takes one person's shifts and the context, and returns the problems. Whether to block, warn or switch it off is up to each site.

| Rule             | What it checks                                  |
| ---------------- | ----------------------------------------------- |
| Minimum rest     | Hours between the end of one shift and the next |
| Weekly rest      | One continuous stretch off during the week      |
| Weekly hours     | Total without breaks                            |
| Consecutive days | Run of days with a shift                        |
| Post skill       | What the post requires and the person lacks     |
| Unavailability   | Blocked period on the employee's record         |
| Overlap          | Two shifts at the same time. Always blocks      |

The engine compares before and after a change and only reports what the change **creates**. That way, someone who inherits a broken schedule can fix it step by step.

A shift belongs to the day it starts. All math uses running minutes, so a Saturday night shift crosses into the next week with no special case.

### Technical decisions

- **Signals for state, RxJS for time.** What is on screen is computed from signals. Debounced search, cancelled reads, retries and polling are streams.
- **One class per screen instead of a state library.** The board is the only complex state, and it fits in a service holding the server data plus a queue of edits.
- **Optimistic edits with a queue.** The magnet stays where you dropped it and saves follow in order. If the network drops, the edit waits; if the server refuses, the board returns to what the server says.
- **CDK without connected lists.** Making every cell a drop list would cost hundreds of targets. The board finds the cell from the pointer position.
- **The day panel stops while the tab is hidden** and refreshes when you return.

### Design decisions

The reference is the magnetic schedule board: thin lines, a board-like background and one piece per shift. Only the piece in your hand has a shadow. Every magnet carries a code and a time, so color is never the only cue, and the four main colors stay distinct under color blindness simulation (`npm run cores` checks it). Blocks and warnings have an icon and text.

## Results

- **The whole path works in the browser:** build the week, see the conflict, fix it, publish, offer a shift, accept and approve.
- **96** unit and component tests and **33** browser tests, plus **5** against the real server.
- **No axe violations** of WCAG 2.2 A and AA on 14 screens, in light and dark themes.
- **107 kB initial load**, compressed, per the build report. Screens arrive on demand.
- **Smooth dragging:** with 140 cells on screen, 95% of frames took up to 6.6 ms. The slowest took 82 ms. Measured once, in Edge, on an ordinary computer.
- Tests and hands-on browser checks caught mistakes a read-through would miss: overlapping blocked periods could be saved, and leaving the board before it loaded broke navigation.

## Running it

Requires Node.js 24.

```bash
npm install
npm start          # http://localhost:4200
npm test           # unit and component tests
npm run e2e        # build and browser tests
npm run lint
npm run typecheck
npm run cores      # magnet contrast and color blindness
npm run start:api  # with Turno API at http://localhost:8080
```

The first time, `npx playwright install chromium` downloads the test browser. If Edge is installed, `PW_CHANNEL=msedge` skips that step.

### Demo profiles

There is no password. Data stays in your browser and can be restored under **API simulation**, where you can also set the delay and failures.

| Profile       | Who                                | What they see                                |
| ------------- | ---------------------------------- | -------------------------------------------- |
| Administrator | Otávio Lemos                       | Everything, including records and rules      |
| Manager       | Marina Teixeira                    | Schedule, swaps and reports for their sector |
| Employee      | Caio Nogueira or another colleague | Their own published schedule and swaps       |

Weeks follow today's date: last week is closed, this one and the next are published. Two weeks ahead there is a draft with conflicts, and three weeks ahead an empty week to build.

### Deployment

The build is static, in `dist/turno/browser`, and routes must fall back to `index.html`. [wrangler.jsonc](wrangler.jsonc) already does this on Cloudflare.

## Limitations

- **The published demo has no server.** Its session offers no real security, and data lives in a single browser.
- Dates and times have no time zone, and daylight saving changes are not considered.
- Night hours count clock time, without Brazil's reduced night hour and without deducting the break.
- A closed week cannot be reopened.
- In English, stored names (shifts, posts, roles) stay in Portuguese.
- Browser tests only run in Chromium-based browsers. Firefox and Safari are untested.

**Next versions:** notifications, automatic scheduling and a mobile app.

## License

[MIT](LICENSE). People, sites and schedules are fictional. The system never asks for or stores a reason for absence: unavailability is just a blocked period.

---

Made by **Roberto Belchior** · [Bit & Traço](https://any.bittracos.workers.dev)
