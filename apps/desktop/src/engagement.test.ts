import { describe, expect, it } from 'vitest';

import { createEngagement, reviewPrompt } from './engagement.js';
import type { SettingsSurface } from './settingsFile.js';

const DAY = 86_400_000;
const INSTALL = Date.UTC(2026, 8, 1);

/** A JSON document over a variable, so a second store over it is a second launch. */
function aFile(values: Readonly<Record<string, unknown>> = {}): SettingsSurface {
  let stored = values;
  return {
    read: () => stored,
    write: (next) => {
      stored = next;
    },
  };
}

/** Launches the application over one record, `day` days after install. */
function launched(file: SettingsSurface, day: number, enabled = true) {
  return createEngagement(file, { now: () => new Date(INSTALL + day * DAY), enabled: () => enabled });
}

/** One launch left open, whose clock the case moves. */
function leftOpen(file: SettingsSurface, from: number) {
  let day = from;
  const engagement = createEngagement(file, { now: () => new Date(INSTALL + day * DAY), enabled: () => true });
  return {
    engagement,
    on: (next: number) => {
      day = next;
      return engagement.asks();
    },
  };
}

const opens = (): Promise<boolean> => Promise.resolve(true);
const opensNothing = (): Promise<boolean> => Promise.resolve(false);

describe('the review request’s record (E3 as ADR-0299 amends it)', () => {
  it('asks NOTHING on the first session, even long after install', () => {
    const file = aFile({ installDate: INSTALL, sessions: 0 });
    expect(launched(file, 10).asks()).toBe('nothing');
    // CONTROL: the next launch is the second, and the same day count is due.
    expect(launched(file, 10).asks()).toBe('review');
  });

  it('asks NOTHING before three days, with the sessions there, and asks at three', () => {
    const file = aFile();
    launched(file, 0);
    expect(launched(file, 2.9).asks()).toBe('nothing');
    expect(file.read()['promptCount']).toBe(0);
    expect(launched(file, 3).asks()).toBe('review');
    expect(file.read()['promptCount']).toBe(1);
  });

  it('waits three and a half days after a request, then asks again', () => {
    const file = aFile();
    launched(file, 0);
    expect(launched(file, 3).asks()).toBe('review');
    expect(launched(file, 6.49).asks()).toBe('nothing');
    expect(launched(file, 6.5).asks()).toBe('review');
  });

  it('never runs out: the 6th and the 20th request are asked like the first', () => {
    const file = aFile();
    launched(file, 0);
    const asked = Array.from({ length: 20 }, (_, index) => launched(file, 3 + index * 3.5).asks());
    expect(asked[5]).toBe('review');
    expect(asked[19]).toBe('review');
    expect(asked).toStrictEqual(Array.from({ length: 20 }, () => 'review'));
    expect(file.read()['promptCount']).toBe(20);
  });

  it('an application LEFT OPEN past the date asks, with no new launch', () => {
    const file = aFile();
    launched(file, 0);
    const { engagement, on } = leftOpen(file, 1);
    expect(on(2.5)).toBe('nothing');
    expect(on(3)).toBe('review');
    engagement.later();
    expect(on(6.4)).toBe('nothing');
    expect(on(6.5)).toBe('review');
    // ONE SESSION THROUGHOUT, so it is the clock that came round and not a launch.
    expect(file.read()['sessions']).toBe(2);
  });

  it('a request still on screen is given again UNCOUNTED, however long it stays', () => {
    const file = aFile();
    launched(file, 0);
    const { engagement, on } = leftOpen(file, 3);
    expect(on(3)).toBe('review');
    // THE RENDERER RELOADED UNDER IT (ADR-0252), at once and nine days on: the same request, not a second one.
    expect(on(3)).toBe('review');
    expect(on(12)).toBe('review');
    expect(file.read()).toMatchObject({ promptCount: 1, lastPromptAt: INSTALL + 3 * DAY });
    // CONTROL: answered, it is no longer on screen, and the gap applies.
    engagement.later();
    expect(on(12)).toBe('nothing');
  });

  it('LATER starts the gap again from the answer, not from the request', () => {
    const file = aFile();
    launched(file, 0);
    const { engagement, on } = leftOpen(file, 3);
    expect(on(3)).toBe('review');
    on(5);
    engagement.later();
    // Six and a half days after install is a gap after the request, and only a day and a half after *Later*.
    expect(launched(file, 6.5).asks()).toBe('nothing');
    expect(launched(file, 8.5).asks()).toBe('review');
  });

  it('asks nothing while the Settings switch is off, and records nothing as shown', () => {
    const file = aFile();
    launched(file, 0);
    expect(launched(file, 10, false).asks()).toBe('nothing');
    expect(file.read()['promptCount']).toBe(0);
    // CONTROL: the same record with the switch on is due, so the refusal above was the switch's.
    expect(launched(file, 10).asks()).toBe('review');
  });

  it('an older record that spent its FIVE requests is asked again, and nothing in it is lost', () => {
    // WHAT 1.1.2615.0 WROTE, whole: no `storeOpenedAt`, five requests, no answer that stuck.
    const old = { installDate: INSTALL, sessions: 40, lastPromptAt: INSTALL + 15 * DAY, promptCount: 5, reviewedAt: null };
    const file = aFile(old);
    const engagement = launched(file, 60);
    expect(file.read()).toStrictEqual({ ...old, sessions: 41, storeOpenedAt: null });
    expect(engagement.asks()).toBe('review');
    expect(file.read()['promptCount']).toBe(6);
  });

  it('an older record marked as reviewed is NOT asked, and neither is one whose owner turned the requests off', () => {
    const old = { installDate: INSTALL, sessions: 40, lastPromptAt: INSTALL + 3 * DAY, promptCount: 1 };
    expect(launched(aFile({ ...old, reviewedAt: INSTALL + 3 * DAY }), 60).asks()).toBe('nothing');
    expect(launched(aFile({ ...old, reviewedAt: null }), 60, false).asks()).toBe('nothing');
    // CONTROL: the same record with neither answer is asked.
    expect(launched(aFile({ ...old, reviewedAt: null }), 60).asks()).toBe('review');
  });

  it('a record that is not what this build writes starts again rather than throwing', () => {
    const file = aFile({
      installDate: 'yesterday',
      sessions: -3,
      promptCount: 1.5,
      lastPromptAt: Number.NaN,
      storeOpenedAt: true,
      reviewedAt: 'x',
    });
    expect(launched(file, 0).asks()).toBe('nothing');
    // THE WHOLE RECORD, because the answer alone is decided by the one session: every field it would not read today
    // must still have been cleaned, or a later launch reads `promptCount: 1.5` as a count.
    expect(file.read()).toStrictEqual({
      installDate: INSTALL,
      sessions: 1,
      lastPromptAt: null,
      promptCount: 0,
      storeOpenedAt: null,
      reviewedAt: null,
    });
  });
});

describe('what each answer does', () => {
  it('RATE that opened the Store leads to *did you post it*, three and a half days later and not before', async () => {
    const file = aFile();
    launched(file, 0);
    const { engagement, on } = leftOpen(file, 3);
    expect(on(3)).toBe('review');
    expect(await reviewPrompt(engagement, opens).answer('rate')).toBe(true);
    // NOT A REVIEW: opening the Store says nothing about one.
    expect(file.read()).toMatchObject({ reviewedAt: null, storeOpenedAt: INSTALL + 3 * DAY });
    expect(on(6.49)).toBe('nothing');
    expect(on(6.5)).toBe('posted');
  });

  it('a Store that did NOT open leads to no follow-up: the next request is the invitation again', async () => {
    const file = aFile();
    launched(file, 0);
    const { engagement, on } = leftOpen(file, 3);
    expect(on(3)).toBe('review');
    expect(await reviewPrompt(engagement, opensNothing).answer('rate')).toBe(false);
    expect(file.read()['storeOpenedAt']).toBeNull();
    // ANSWERED ALL THE SAME: the note left the screen, so it does not come straight back.
    expect(on(3.1)).toBe('nothing');
    expect(on(6.5)).toBe('review');
  });

  it('the follow-up’s YES stops the requests for good', async () => {
    const file = aFile({ installDate: INSTALL, sessions: 5, lastPromptAt: INSTALL, storeOpenedAt: INSTALL });
    const { engagement, on } = leftOpen(file, 4);
    expect(on(4)).toBe('posted');
    expect(await reviewPrompt(engagement, opens).answer('reviewed')).toBe(false);
    expect(on(400)).toBe('nothing');
    expect(launched(file, 400).asks()).toBe('nothing');
  });

  it('the follow-up’s OPEN THE STORE AGAIN brings the same question back a gap later', async () => {
    const file = aFile({ installDate: INSTALL, sessions: 5, lastPromptAt: INSTALL, storeOpenedAt: INSTALL });
    const { engagement, on } = leftOpen(file, 4);
    expect(on(4)).toBe('posted');
    expect(await reviewPrompt(engagement, opens).answer('rate')).toBe(true);
    expect(on(7.4)).toBe('nothing');
    expect(on(7.5)).toBe('posted');
  });

  it('a follow-up nobody answered comes back on the same schedule, at the next launch that is due', () => {
    const file = aFile({ installDate: INSTALL, sessions: 5, lastPromptAt: INSTALL, storeOpenedAt: INSTALL });
    expect(launched(file, 4).asks()).toBe('posted');
    expect(launched(file, 7).asks()).toBe('nothing');
    expect(launched(file, 7.5).asks()).toBe('posted');
  });

  it('RATE US before any request follows the same rule, without waiting for a second session', async () => {
    const file = aFile();
    const { engagement, on } = leftOpen(file, 0);
    await reviewPrompt(engagement, opens).answer('rate');
    expect(on(3.4)).toBe('nothing');
    expect(on(3.5)).toBe('posted');
  });

  it('*I’ve already reviewed* records it and opens nothing; *Later* opens nothing either', async () => {
    let asked = 0;
    const open = (): Promise<boolean> => {
      asked += 1;
      return Promise.resolve(true);
    };
    const file = aFile();
    launched(file, 0);
    expect(await reviewPrompt(launched(file, 1), open).answer('later')).toBe(false);
    expect(file.read()['reviewedAt']).toBeNull();
    expect(await reviewPrompt(launched(file, 2), open).answer('reviewed')).toBe(false);
    expect(asked).toBe(0);
    expect(launched(file, 30).asks()).toBe('nothing');
  });

  it('a person who reviewed and presses *Rate Us* again is still never asked', async () => {
    const file = aFile({ installDate: INSTALL, sessions: 5, reviewedAt: INSTALL + DAY });
    expect(await reviewPrompt(launched(file, 2), opens).answer('rate')).toBe(true);
    expect(launched(file, 30).asks()).toBe('nothing');
  });
});
