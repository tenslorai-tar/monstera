# ADR-0299 — A Store review is asked for twice a week, with no limit, until a person gives a final answer

- **Status:** Accepted
- **Date:** 2026-12-19
- **Decided by:** the owner, 2026-12-19.
- **Supersedes:** the founding record's E3 (`BUILD-PROMPT.md`, *Review prompt (Store rating)*) in two clauses: *"then
  every 3 days while unreviewed, max 5 prompts total"*, and *"**Rate now** … → sets `reviewedAt`"*. Everything else in
  E3 stands: the first request after 3 days and 2 sessions, a note that is never modal, never on a close, and an opt-out
  that is a Settings switch.
- **Builds on:** [ADR-0095](0095-the-title-bar-projects-the-applications-own-commands.md) and
  [ADR-0113](0113-the-applications-own-commands-sit-at-the-centre-of-the-menu-row.md): *Rate Us* answers through the same
  channel and the same record.

## Context

Main's engagement record decides when the note is shown; the window asks once, when it starts. Three things followed.
A person who leaves Monstera open for days is never asked. Five unanswered notes end the requests for ever. And *Rate
now* records a review the moment the Store opens, so a person who looked at the page and closed it is recorded as having
reviewed: the Store cannot be asked, and the record claimed more than it knew.

## Decision 1 — three and a half days between requests, and no limit on how many

The first request keeps E3's rule. Each later one comes at least three and a half days after the last request, or after
the answer that restarted the clock. The count of requests is still recorded and decides nothing.

## Decision 2 — opening the Store is not a review, so the next request asks whether one was posted

The record gains `storeOpenedAt`. *Rate now* and *Rate Us* set it when the Store opened, and only then; three and a half
days later the note asks *"Did you post your review?"* with *Yes*, *Open the Store again* and *Don't ask again*. *Yes*
records `reviewedAt`, which now means one thing: the person said so. *Open the Store again* sets `storeOpenedAt` anew, and
an unanswered question returns on the same schedule.

Two answers and the switch are final: *I've already reviewed* and *Yes* (`reviewedAt`), and *Don't ask again* (the
Settings switch, which stays that choice's one home).

## Decision 3 — main keeps the schedule, the window chooses the moment

Main's answer is *which question is due*: none, the invitation, or the follow-up. Asking is still recording, so the
window asks only at a calm moment: no dialog, palette or close under way, no tool in the tool slot, no pointer held down,
and no key or press for a few seconds, longer while a text field has the focus. It looks again while it runs, so an
application left open past the date asks too.

**A request shown and not yet answered is the same request when asked for again in the same run.** Main holds that, not
the record: the window's renderer reloads itself when idle ([ADR-0252](0252-a-closed-and-idle-window-gives-its-renderer-back.md)),
and without it a note nobody had seen would be counted, lost, and replaced only days later.

## Decision 4 — an older record loads as it is

A record holding five requests and no `reviewedAt` is simply due again. A record holding `reviewedAt` is never asked:
the old build set it both for *Already reviewed* and for a Store that opened, and nothing in it tells the two apart, so
those people are left alone. No field is dropped or rewritten.

## Decision 5 — what the note never does

It offers nothing in return, names no number of stars, and sends everybody to the same page whatever they think of the
application. It says that Monstera is free and that a review helps others find it.

## Rejected

- **A higher limit than five.** The owner chose none; a limit is a second rule beside the three final answers.
- **Asking the Store whether a review exists.** It has no such answer (E3 says so, and still does).
- **The schedule in the window.** Two opinions about one date (B3a), and a reload would reset one of them.
- **Recording a request only when the note is drawn.** A second message and a window in which both sides disagree; holding
  the unanswered request in main does the same with none.
