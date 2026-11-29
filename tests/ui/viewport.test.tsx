// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTrayLayout, useViewport } from '../../src/ui/hud/trayLayout';

/** A stand-in for Safari's visualViewport: an event target whose listeners the test can count. */
class FakeVisualViewport extends EventTarget {
  added = vi.fn();
  removed = vi.fn();
  override addEventListener(...a: Parameters<EventTarget['addEventListener']>): void {
    this.added(a[0]);
    super.addEventListener(...a);
  }
  override removeEventListener(...a: Parameters<EventTarget['removeEventListener']>): void {
    this.removed(a[0]);
    super.removeEventListener(...a);
  }
}

const setSize = (width: number, height: number): void =>
  (window as unknown as { happyDOM: { setViewport(v: { width: number; height: number }): void } }).happyDOM.setViewport({ width, height });

const innerW = Object.getOwnPropertyDescriptor(window, 'innerWidth');
const innerH = Object.getOwnPropertyDescriptor(window, 'innerHeight');

/** Changes the window size with no event at all, so only the listener under test can notice. */
const setSizeSilently = (width: number, height: number): void => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
};

let root: HTMLElement;
let vv: FakeVisualViewport;
const seen: number[] = [];

function Probe() {
  const l = useTrayLayout(10);
  seen.push(l.rows);
  return <span data-rows={l.rows} data-card={l.card} />;
}

/**
 * The window as useViewport reads it. On a phone the bar is always one row (phoneTrayLayout,
 * mobile Task 8), so the phone listener tests watch the measured size itself, not the rows.
 */
function ViewProbe() {
  const v = useViewport();
  return <i data-size={`${v.width}x${v.height}`} />;
}
const size = (): string | null => root.querySelector('i')?.getAttribute('data-size') ?? null;

beforeEach(() => {
  vv = new FakeVisualViewport();
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
  setSize(1024, 768);
  window.dispatchEvent(new Event('resize'));
  root = document.createElement('div');
  document.body.appendChild(root);
  seen.length = 0;
});

afterEach(() => {
  act(() => render(null, root));
  root.remove();
  delete document.documentElement.dataset.device;
  if (innerW) Object.defineProperty(window, 'innerWidth', innerW);
  if (innerH) Object.defineProperty(window, 'innerHeight', innerH);
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: null });
});

const rows = (): string | null => root.querySelector('span')?.getAttribute('data-rows') ?? null;

describe('useTrayLayout and the window', () => {
  it("re-measures when Safari's bars move (visualViewport resize) with no window resize", () => {
    act(() => render(<Probe />, root));
    expect(rows()).toBe('2');
    act(() => {
      setSize(1180, 746); // the address bar shows: shorter, and no window 'resize' fires here
      vv.dispatchEvent(new Event('resize'));
    });
    expect(rows()).toBe('1');
  });

  it('re-measures on orientationchange', () => {
    act(() => render(<Probe />, root));
    act(() => {
      setSize(1440, 900);
      window.dispatchEvent(new Event('orientationchange'));
    });
    expect(rows()).toBe('1');
  });

  it('adds one visualViewport listener for any number of users and removes it when the last goes', () => {
    act(() => render(<><Probe /><Probe /></>, root));
    expect(vv.added.mock.calls.filter(([t]) => t === 'resize')).toHaveLength(1);
    act(() => render(<><Probe /></>, root)); // one of the two goes
    expect(vv.removed).not.toHaveBeenCalled();
    act(() => render(null, root));
    expect(vv.removed.mock.calls.filter(([t]) => t === 'resize')).toHaveLength(1);
  });

  it('on a non-phone document listens exactly as before: window resize and orientationchange, visualViewport resize, nothing on the document', () => {
    const onWindow = vi.spyOn(window, 'addEventListener');
    const onDoc = vi.spyOn(document, 'addEventListener');
    try {
      act(() => render(<Probe />, root));
      expect(onWindow.mock.calls.map(([t]) => t).sort()).toEqual(['orientationchange', 'resize']);
      expect(vv.added.mock.calls.map(([t]) => t)).toEqual(['resize']);
      expect(onDoc.mock.calls.map(([t]) => t)).not.toContain('fullscreenchange');
      act(() => render(null, root));
      expect(vv.removed.mock.calls.map(([t]) => t)).toEqual(['resize']);
    } finally {
      onWindow.mockRestore();
      onDoc.mockRestore();
    }
  });

  it('on a non-phone document a visualViewport scroll or fullscreenchange does not re-measure', () => {
    act(() => render(<Probe />, root));
    expect(rows()).toBe('2');
    act(() => {
      setSizeSilently(1180, 746);
      vv.dispatchEvent(new Event('scroll'));
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    expect(rows()).toBe('2');
  });

  it('on a phone re-measures on a visualViewport scroll', () => {
    document.documentElement.dataset.device = 'phone';
    act(() => render(<ViewProbe />, root));
    expect(size()).toBe('1024x768');
    act(() => {
      setSizeSilently(1180, 746);
      vv.dispatchEvent(new Event('scroll'));
    });
    expect(size()).toBe('1180x746');
  });

  it('on a phone re-measures when full screen is entered or left', () => {
    document.documentElement.dataset.device = 'phone';
    act(() => render(<ViewProbe />, root));
    expect(size()).toBe('1024x768');
    act(() => {
      setSizeSilently(1180, 746);
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    expect(size()).toBe('1180x746');
  });

  it('on a phone adds scroll and fullscreenchange once for any number of users and removes them with the last', () => {
    document.documentElement.dataset.device = 'phone';
    const onDoc = vi.spyOn(document, 'addEventListener');
    const offDoc = vi.spyOn(document, 'removeEventListener');
    try {
      act(() => render(<><Probe /><Probe /></>, root));
      expect(vv.added.mock.calls.map(([t]) => t).sort()).toEqual(['resize', 'scroll']);
      expect(onDoc.mock.calls.filter(([t]) => t === 'fullscreenchange')).toHaveLength(1);
      act(() => render(<><Probe /></>, root));
      expect(vv.removed).not.toHaveBeenCalled();
      act(() => render(null, root));
      expect(vv.removed.mock.calls.map(([t]) => t).sort()).toEqual(['resize', 'scroll']);
      expect(offDoc.mock.calls.filter(([t]) => t === 'fullscreenchange')).toHaveLength(1);
    } finally {
      onDoc.mockRestore();
      offDoc.mockRestore();
    }
  });

  it('removes the phone listeners it added even if the attribute goes while mounted', () => {
    document.documentElement.dataset.device = 'phone';
    act(() => render(<Probe />, root));
    delete document.documentElement.dataset.device;
    act(() => render(null, root));
    expect(vv.removed.mock.calls.map(([t]) => t).sort()).toEqual(['resize', 'scroll']);
  });
});

/** The top gutter as useViewport reads it ('none' when it is not read). */
function TopProbe() {
  const v = useViewport();
  return <b data-top={v.gutterTop === undefined ? 'none' : String(v.gutterTop)} />;
}
const top = (): string | null => root.querySelector('b')?.getAttribute('data-top') ?? null;

describe('useViewport and --gutter-top (spec §5.5, mobile Task 9)', () => {
  afterEach(() => {
    document.documentElement.style.removeProperty('--gutter-top');
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
  });

  it('on a phone reads --gutter-top, for the camera\'s free top', () => {
    document.documentElement.dataset.device = 'phone';
    document.documentElement.style.setProperty('--gutter-top', '20px');
    act(() => render(<TopProbe />, root));
    expect(top()).toBe('20');
  });

  it('on a phone a change of --gutter-top alone (same size, same other gutters) re-renders', () => {
    document.documentElement.dataset.device = 'phone';
    document.documentElement.style.setProperty('--gutter-top', '20px');
    act(() => render(<TopProbe />, root));
    expect(top()).toBe('20');
    act(() => {
      document.documentElement.style.setProperty('--gutter-top', '30px');
      window.dispatchEvent(new Event('resize'));
    });
    expect(top()).toBe('30');
  });

  it('off a phone does not read it: the viewport is exactly as before', () => {
    document.documentElement.style.setProperty('--gutter-top', '20px');
    act(() => render(<TopProbe />, root));
    expect(top()).toBe('none');
  });
});
