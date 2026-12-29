# Open-source engine integration decision

Status: prototype only. This document records compatibility findings before any production integration.

## Decision summary

| Candidate | Reusable part | License | ASCEND 2 decision |
| --- | --- | --- | --- |
| `ts-fsrs` | Spaced-repetition scheduler | MIT | Adopt the Node 22-compatible 5.2.0 release behind a small server adapter. Do not change lesson completion, XP, hearts, or user progress yet. |
| LearnHouse | `@learnhouse/sdk` and `@learnhouse/react` | MIT packages; platform AGPL-3.0 | Keep as a possible external course-authoring/content service. The React renderer consumes activities from a LearnHouse instance; it is not a local lesson engine by itself. Evaluate a disposable integration before adopting. |
| Gami.Fied | `@gami.fied/sdk` and `@gami.fied/react` | MIT packages; server, worker and dashboard AGPL-3.0 | Do not self-host or copy server code into ASCEND until the AGPL obligations have been reviewed. The MIT client packages alone do not provide the gamification backend. |

## Why the FSRS version is pinned

The repository CI currently runs Node.js 22. The current `ts-fsrs` 6.x release requires Node.js 24 or newer, while 5.2.0 declares Node.js 18 or newer. Pinning 5.2.0 avoids silently raising the runtime requirement. Upgrade only alongside an explicit Node runtime and deployment compatibility change.

## Prototype boundary

This branch adds only:
- the `ts-fsrs@5.2.0` dependency;
- a small server-side adapter for creating, scheduling and serializing review cards;
- unit tests for scheduling, invalid ratings and restoring JSON-persisted card state.

It deliberately does not:
- add or run database migrations;
- alter existing lesson IDs, answers, XP, hearts, streaks, missions or achievements;
- send learner data to a third-party service;
- deploy or change production configuration.

## Next integration step

If the adapter passes CI, design a separate persistence migration for per-user/per-content review state. Only after that should the learning flow expose an optional review queue. Existing lesson completion remains the source of truth for XP and hearts; FSRS only decides when previously learned material should be reviewed.

## References

- https://github.com/open-spaced-repetition/ts-fsrs
- https://github.com/learnhouse/learnhouse
- https://github.com/gami-fied/gami.fied
