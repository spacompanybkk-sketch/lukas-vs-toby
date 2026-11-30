import { describe, expect, it } from 'vitest';
import { phoneWebkitWanted } from '../../e2e/phone/projects';

// phone-webkit is opt-in (spec Risk 1: the frozen mac14 WebKit can crash at launch): it is in the
// Playwright config only when asked for.

const node = ['node', 'playwright', 'test'];

describe('phoneWebkitWanted', () => {
  it('a plain run, or one naming other projects, leaves it out', () => {
    expect(phoneWebkitWanted({}, node)).toBe(false);
    expect(phoneWebkitWanted({}, [...node, '--project=phone-chromium', '--project=ipad'])).toBe(false);
    expect(phoneWebkitWanted({ PHONE_WEBKIT: '0' }, [...node, 'e2e/phone'])).toBe(false);
    expect(phoneWebkitWanted({}, [...node, 'e2e/phone-webkit-notes.spec.ts'])).toBe(false);
  });

  it('PHONE_WEBKIT=1 puts it in', () => {
    expect(phoneWebkitWanted({ PHONE_WEBKIT: '1' }, node)).toBe(true);
  });

  it('naming it on the command line puts it in, in each spelling', () => {
    expect(phoneWebkitWanted({}, [...node, '--project=phone-webkit'])).toBe(true);
    expect(phoneWebkitWanted({}, [...node, '--project', 'phone-webkit'])).toBe(true);
    expect(phoneWebkitWanted({}, [...node, '-p', 'phone-webkit'])).toBe(true);
    expect(phoneWebkitWanted({}, [...node, '--project=phone-chromium,phone-webkit'])).toBe(true);
  });
});
