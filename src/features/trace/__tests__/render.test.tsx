/**
 * S-05 / S-06 / S-09 pieces render with the mockup's words and react to presses: lock (2 s hold → unlock; a touch
 * elsewhere → hint), step row, palette, greyed controls while recording, every camera-permission state, safety card,
 * coach marks, making the video / its error (S-08 / S-09 fields = 3D's ResultForm, tested there). Light + dark theme, 100 % / 200 % text.
 */
import { act, type ReactElement } from 'react';
import { createRoot, type TestInstance } from 'test-renderer';

import { ThemeProvider, type Scheme } from '@/theme';

import { CameraStatePanel, CoachMarks, MakingFailed, MakingVideo, SafetyCard } from '../TracePanels';
import { BANNER_MSG_MIN, CaptureRow, LockLayer, Palette, PausedBanner, RecPill, RightColumn, StepRow, TopBar } from '../TraceControls';

jest.mock('@shopify/react-native-skia', () => ({
  Canvas: ({ children }: { children?: unknown }) => children ?? null,
  Path: () => null,
  Skia: { Path: { MakeFromSVGString: () => ({}) } },
}));
jest.mock('react-native-gesture-handler', () => ({
  GestureDetector: ({ children }: { children: unknown }) => children,
  usePanGesture: () => ({}),
}));
jest.mock('react-native-reanimated', () => ({
  useSharedValue: (v: unknown) => ({ value: v, get: () => v, set: () => {} }),
  withTiming: (v: unknown) => v,
  cancelAnimation: () => {},
  Easing: { linear: (x: number) => x },
}));
jest.mock('expo-router', () => ({ usePreventRemove: jest.fn(), useFocusEffect: jest.fn(), router: { back: jest.fn(), push: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }) }));

const mockWin = { width: 360, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWin.width, height: 800, scale: 2, fontScale: mockWin.fontScale }),
}));

async function render(el: ReactElement, scheme: Scheme = 'light') {
  const root = createRoot();
  await act(async () => {
    root.render(<ThemeProvider mode={scheme}>{el}</ThemeProvider>);
  });
  return root;
}

function texts(node: TestInstance): string[] {
  const out: string[] = [];
  const walk = (n: TestInstance | string) => {
    if (typeof n === 'string') out.push(n);
    else n.children.forEach(walk);
  };
  walk(node);
  return out;
}
type Root = Awaited<ReturnType<typeof render>>;
const all = (root: Root) => texts(root.container).join('|');
const queryId = (root: Root, id: string) => root.container.queryAll((n) => n.props.testID === id);
const byId = (root: Root, id: string) => {
  const n = queryId(root, id)[0];
  if (!n) throw new Error(`no ${id}`);
  return n;
};
/** test-renderer keeps host nodes only: a Pressable's press arrives as onClick. */
const press = async (root: Root, id: string) => {
  await act(async () => {
    byId(root, id).props.onClick();
  });
};

describe('S-05 controls', () => {
  it('top bar: name, Hand | Paper (current checked), greyed while recording', async () => {
    const onMode = jest.fn();
    const root = await render(<TopBar name="Lotus Palm Bloom" mode="hand" modeDimmed={false} top={24} onBack={jest.fn()} onMode={onMode} onMore={jest.fn()} />, 'dark');
    expect(all(root)).toContain('Lotus Palm Bloom');
    expect(all(root)).toContain('Hand');
    expect(all(root)).toContain('Paper');
    expect(byId(root, 'mode-hand').props.accessibilityState.checked).toBe(true);
    await press(root, 'mode-paper');
    expect(onMode).toHaveBeenCalledWith('paper');
  });

  it('right column: torch hidden without a torch; flip + zoom greyed while recording; pin active', async () => {
    const p = {
      hasTorch: false,
      torch: false,
      zoomLabel: '1×',
      flip: true,
      grid: false,
      lineColor: 'white' as const,
      colorEnabled: true,
      pinned: true,
      recording: true,
      compact: false,
      top: 80,
      onTorch: jest.fn(),
      onZoom: jest.fn(),
      onFlip: jest.fn(),
      onGrid: jest.fn(),
      onColor: jest.fn(),
      onPin: jest.fn(),
      onLock: jest.fn(),
      onHide: jest.fn(),
    };
    const root = await render(<RightColumn {...p} />);
    expect(queryId(root, 'trace-torch')).toHaveLength(0);
    expect(byId(root, 'trace-flip').props.accessibilityState.disabled).toBe(true);
    expect(byId(root, 'trace-zoom').props.accessibilityState.disabled).toBe(true);
    expect(byId(root, 'trace-pin').props.accessibilityState.checked).toBe(true);
    // greyed but still pressable (the screen says "Stop recording to change this")
    await press(root, 'trace-flip');
    expect(p.onFlip).toHaveBeenCalled();
    const compact = await render(<RightColumn {...p} hasTorch compact recording={false} />);
    expect(byId(compact, 'trace-torch')).toBeTruthy();
  });

  it('palette: 4 colours, the current one checked', async () => {
    const pick = jest.fn();
    const root = await render(<Palette value="henna" top={300} onPick={pick} onClose={jest.fn()} />);
    for (const c of ['black', 'white', 'henna', 'red']) expect(byId(root, `color-${c}`)).toBeTruthy();
    expect(byId(root, 'color-henna').props.accessibilityState.checked).toBe(true);
    await press(root, 'color-red');
    expect(pick).toHaveBeenCalledWith('red');
  });

  it('step row: "Step 2 of 4 · Big flowers", ‹ › and All', async () => {
    const f = { onPrev: jest.fn(), onNext: jest.fn(), onAll: jest.fn() };
    const root = await render(<StepRow label="Step 2 of 4 · Big flowers" showAll={false} canPrev canNext={false} {...f} />);
    expect(all(root)).toContain('Step 2 of 4 · Big flowers');
    expect(all(root)).toContain('All');
    expect(byId(root, 'step-next').props.accessibilityState.disabled).toBe(true);
    await press(root, 'step-prev');
    await press(root, 'step-all');
    expect(f.onPrev).toHaveBeenCalled();
    expect(f.onAll).toHaveBeenCalled();
  });

  it('capture row: idle = timelapse button; recording = pause + stop; paused = resume', async () => {
    const h = { onTimelapse: jest.fn(), onPause: jest.fn(), onStop: jest.fn(), onShutter: jest.fn(), onLast: jest.fn() };
    const idle = await render(<CaptureRow phase="idle" lastThumb={null} busy={false} {...h} />);
    expect(byId(idle, 'trace-timelapse')).toBeTruthy();
    await press(idle, 'trace-shutter');
    expect(h.onShutter).toHaveBeenCalled();
    const rec = await render(<CaptureRow phase="recording" lastThumb={null} busy={false} {...h} />);
    expect(byId(rec, 'trace-pause').props.accessibilityLabel).toBe('Pause recording');
    await press(rec, 'trace-stop');
    expect(h.onStop).toHaveBeenCalled();
    const paused = await render(<CaptureRow phase="paused" lastThumb={null} busy {...h} />);
    expect(byId(paused, 'trace-pause').props.accessibilityLabel).toBe('Resume recording');
    expect(byId(paused, 'trace-shutter').props.accessibilityState.busy).toBe(true);
  });

  it('recording clock pill', async () => {
    const root = await render(<RecPill clock="03:24" paused={false} top={80} />);
    expect(all(root)).toContain('03:24');
    expect(byId(root, 'rec-pill').props.accessibilityLabel).toBe('Recording 03:24');
  });

  it('slow phone: "Capturing every 0.7 s on this phone" under the pill (§3.8)', async () => {
    const root = await render(<RecPill clock="01:00" paused={false} top={80} slowEvery="0.7" />);
    expect(all(root)).toContain('Capturing every 0.7 s on this phone');
  });
});

describe('B4-22 "Recording paused" banner', () => {
  it('keeps room for whole words; Resume wraps under the message when the row is narrow', async () => {
    mockWin.width = 320;
    mockWin.fontScale = 2;
    const onResume = jest.fn();
    const root = await render(<PausedBanner top={120} onResume={onResume} />);
    const flat = (s: unknown) => Object.assign({}, ...[s].flat(Infinity as 1).filter(Boolean)) as Record<string, unknown>;
    expect(flat(byId(root, 'paused-banner').props.style).flexWrap).toBe('wrap');
    const msg = flat(byId(root, 'paused-banner-msg').props.style);
    expect(msg.minWidth).toBe(BANNER_MSG_MIN);
    expect(msg.flexGrow).toBe(1);
    expect(all(root)).toContain('Recording paused');
    await press(root, 'banner-resume');
    expect(onResume).toHaveBeenCalled();
    mockWin.width = 360;
    mockWin.fontScale = 1;
  });
});

describe('screen lock (§3.5)', () => {
  it('a touch anywhere shows the hint and does nothing else; the lock button is the only way out', async () => {
    for (const tone of ['dark', 'light'] as const) {
      const unlock = jest.fn();
      const hint = jest.fn();
      const root = await render(<LockLayer tone={tone} bottom={50} onUnlock={unlock} onTouchElsewhere={hint} />);
      await press(root, 'lock-catcher');
      expect(unlock).not.toHaveBeenCalled();
      expect(hint).toHaveBeenCalledTimes(1);
      const fab = byId(root, 'lock-fab');
      expect(fab.props.accessibilityLabel).toBe('Hold to unlock');
      // Screen readers: the button's action unlocks (no 2 s hold with TalkBack / VoiceOver).
      await act(async () => fab.props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } }));
      expect(unlock).toHaveBeenCalledTimes(1);
    }
  });
});

describe('S-05 states', () => {
  const h = { onAllow: jest.fn(), onOpenSettings: jest.fn(), onLightbox: jest.fn(), onRetry: jest.fn(), onBack: jest.fn() };

  it.each([
    ['ask', 'Show the design over your hand', ['Allow camera']],
    ['off', 'Camera is off', ['Open settings', 'Use Lightbox instead']],
    ['busy', 'Camera unavailable', ['Try again']],
    ['none', 'Camera is off', ['Use Lightbox instead']],
  ] as const)('camera %s', async (kind, title, buttons) => {
    const root = await render(<CameraStatePanel kind={kind} {...h} />, 'light');
    const s = all(root);
    expect(s).toContain(title);
    for (const b of buttons) expect(s).toContain(b);
  });

  it('permission screen text and buttons', async () => {
    const root = await render(<CameraStatePanel kind="ask" {...h} />);
    expect(all(root)).toContain('Henna Trace needs your camera to show the design over your hand. Photos stay on your phone.');
    await press(root, 'perm-allow');
    expect(h.onAllow).toHaveBeenCalled();
    const off = await render(<CameraStatePanel kind="off" {...h} />);
    await press(off, 'perm-lightbox');
    expect(h.onLightbox).toHaveBeenCalled();
  });

  it('safety card (On hand, first time) and coach marks', async () => {
    const ok = jest.fn();
    const root = await render(<SafetyCard top={100} onDismiss={ok} />);
    expect(all(root)).toContain('Natural henna only · Patch test first');
    await press(root, 'safety-ok');
    expect(ok).toHaveBeenCalled();
    const coach = await render(<CoachMarks pinY={400} lockY={456} midY={240} onDismiss={jest.fn()} />);
    const s = all(coach);
    expect(s).toContain('Pinch to resize · Twist to rotate');
    expect(s).toContain('Double-tap to reset');
    expect(s).toContain('Pin the design');
    expect(s).toContain('Lock the screen');
  });

  it('making the video 42 % + Cancel; the error with Try again / Discard video', async () => {
    const cancel = jest.fn();
    for (const scheme of ['light', 'dark'] as const) {
      const root = await render(<MakingVideo percent={42} minutes={12} seconds={24} onCancel={cancel} />, scheme);
      const s = all(root);
      expect(s).toContain('42%');
      expect(s).toContain('Making your timelapse…');
      expect(s).toContain('12 min of tracing → about 24 s of video. Keep the app open.');
    }
    const left = all(await render(<MakingVideo percent={42} leftMs={174_000} minutes={12} seconds={24} onCancel={cancel} />));
    expect(left).toContain('42% · about 3 min left');
    expect(all(await render(<MakingVideo percent={97} leftMs={5_000} minutes={12} seconds={24} onCancel={cancel} />))).toContain(
      '97% · less than a minute left',
    );
    const failed = await render(<MakingFailed onRetry={jest.fn()} onDiscard={jest.fn()} />);
    const s = all(failed);
    expect(s).toContain('Couldn’t make the video');
    expect(s).toContain('Your frames are kept — try again.');
    expect(s).toContain('Try again');
    expect(s).toContain('Discard video');
  });
});
