/**
 * S-07 Import your image (product.md §3.9 / §5 S-07, mockup `screens.import`), three steps in one screen:
 * 1 Choose (system photo picker — no permission — or "Take a photo"), 2 Crop (Free / Square / 3:4, Rotate, Next),
 * 3 Make lines (preview, Detail 1–10, Invert, Keep photo, name "My design N", Save / Save & trace → S-05 On paper).
 * Too small (< 300 px) / unreadable images say so. Back steps back inside S-07: Make lines → Crop, Crop → "Discard this
 * image?" → Choose; from Choose it leaves (to Library when S-07 is the only screen — after Android restarted the app for
 * the camera's photo, leaving the app would show the camera again). Leaving from step 2–3 any other way asks too.
 * The line-art core is 2D's `src/lineart` (through ./lineArt.ts).
 */
import { Image } from 'expo-image';
import { useRouter, type Href } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, BackHandler, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { devLog } from '@/diag/devLog';
import { LINEART_MAX_LONG_SIDE, processSize } from '@/lineart/params';
import { DETAIL_DEFAULT, imageSizeProblem, MAX_DESIGN_NAME_LENGTH, validateDesignName } from '@/domain/userDesigns';
import { t } from '@/i18n';
import { routes } from '@/routes';
import { appDeps } from '@/services/app';
import { finishDesignJobs, saveDesignQuickly } from '@/services/designJobs';
import { defaultDesignName, saveImportedDesign } from '@/services/designs';
import { useTheme, withAlpha } from '@/theme';
import { Button, ConfirmDialog, DiscardDialog, IconButton, ListGroup, ListRow, Note, Segmented, TextField, Txt, showToast, useDiscardGuard } from '@/ui';

import { openAppSettings } from '../results/photosNative';
import { AppBar, COLUMN_MAX, Page } from '../settings/AppBar';
import { useRevealFocused } from '@/ui/keyboard';
import { useAndroidKeyboardRoom, useIosKeyboardFrame } from '../settings/keyboardRoom';
import { fitRect, initialCrop, RATIOS, toImagePixels, type Ratio, type Rect } from './crop';
import { cameraNeedsExplain, cameraRefused, chooseFromPhotos, cropTo, dropKept, pendingPhoto, rotate90, takePhoto, type PickOutcome, type Picked } from './imageOps';
import { BigChoice, CropFrame, DetailSlider, Stepper } from './ImportParts';
import { drawFullDesign, forgetLineArtSource, removeFile, toLineArt, type LineArtResult } from './lineArt';

type Problem = 'too_small' | 'unreadable' | null;

/** "Save" → My designs: start the full-size file once the screen change is over. */
const FULL_SIZE_AFTER_MS = 700;

export function ImportScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const kbRoom = useAndroidKeyboardRoom(scroll);
  const kbFrame = useIosKeyboardFrame();
  useRevealFocused(scroll, true);
  const { width: winW, height: winH } = useWindowDimensions();
  const { colors, radius, space } = useTheme();
  const col = Math.min(winW, COLUMN_MAX) - 32;

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [picked, setPicked] = useState<Picked | null>(null);
  /** The normalised (≤ 2,048 px) image behind `picked` — what rotate / crop use. */
  const source = useRef<Promise<Picked> | null>(null);
  const pickSeq = useRef(0);
  const returnedAt = useRef(0);
  const painted = (uri: string) => {
    devLog(`[import] preview painted ${uri.split('/').pop()} +${Date.now() - returnedAt.current} ms after the result`);
  };
  const [cropped, setCropped] = useState<Picked | null>(null);
  const [problem, setProblem] = useState<Problem>(null);
  const [hideCamera, setHideCamera] = useState(false);
  const [explainCamera, setExplainCamera] = useState(false);
  const [askDiscard, setAskDiscard] = useState(false);
  const [working, setWorking] = useState(false);
  const [ratio, setRatio] = useState<Ratio>('free');
  const [rect, setRect] = useState<Rect | null>(null);
  const [detail, setDetail] = useState(DETAIL_DEFAULT);
  const [shownDetail, setShownDetail] = useState(DETAIL_DEFAULT);
  const [invert, setInvert] = useState(false);
  const [keepPhoto, setKeepPhoto] = useState(false);
  const [preview, setPreview] = useState<LineArtResult | null>(null);
  /** Detail / Invert the preview on screen was drawn with ("Save" keeps it only when they are still the chosen ones). */
  const previewFor = useRef<{ detail: number; invert: boolean } | null>(null);
  const [name, setName] = useState(() => defaultDesignName(appDeps));
  const [nameError, setNameError] = useState<string | undefined>();
  const [leaveTo, setLeaveTo] = useState<Href | null>(null);
  const saving = useRef(false);
  const renderSeq = useRef(0);
  // Leaving S-07 frees the decoded crop (≤ 2,048 px) and the last preview PNG.
  useEffect(() => forgetLineArtSource, []);
  // …and deletes the cuts kept in files/incoming for "Save" (A003 B-21).
  useEffect(() => dropKept, []);

  const discard = useDiscardGuard(!!picked && !leaveTo, { title: t('results:s07.discardTitle'), body: t('results:s07.discardBody') });

  // Leave only after the render that turned the discard guard off.
  useEffect(() => {
    if (!leaveTo) return;
    // Back to the My designs that is already underneath: `replace` pushed a second copy of the tabs on every Save, so
    // Back walked through them and each kept its lists (+25 MB per import on the emulator, A002 B5-05). "Save & trace"
    // goes to S-05, which really replaces S-07.
    if (leaveTo === routes.favorites({ segment: 'designs' })) router.dismissTo(leaveTo);
    else router.replace(leaveTo);
  }, [leaveTo, router]);

  useEffect(() => {
    let live = true;
    void cameraRefused().then((r) => live && setHideCamera(r));
    // The camera may have closed the app on a low-memory phone: its photo comes back here.
    void pendingPhoto().then((r) => live && r && accept(r));
    return () => {
      live = false;
    };
  }, []);

  // ---------------------------------------------------------------- step 1
  function accept(r: PickOutcome) {
    if (!r.ok) {
      if (r.reason === 'unreadable') setProblem('unreadable');
      if (r.reason === 'denied') {
        void cameraRefused().then(setHideCamera);
        showToast({ message: t('results:s07.cameraOff'), icon: 'alert', duration: 4000, action: { label: t('results:s07.openSettings'), onPress: openAppSettings } });
      }
      return;
    }
    returnedAt.current = Date.now();
    const p = imageSizeProblem(r.image.width, r.image.height);
    setProblem(p);
    if (p) return;
    // Crop shows the quick preview at once; rotate / Next work on the normalised JPEG (`source`), ready meanwhile —
    // and then shown instead of the preview (sharper), keeping the picture's own size for the crop maths.
    const mine = r.ready;
    source.current = mine;
    pickSeq.current++;
    void mine.then((img) => {
      if (source.current !== mine) return;
      setPicked((p) => (p && p.uri !== img.uri ? { ...p, uri: img.uri } : p));
    }, () => undefined);
    mine.catch(() => {
      if (source.current !== mine) return;
      source.current = null;
      setPicked(null);
      setStep(1);
      setProblem('unreadable');
    });
    setPicked(r.image);
    setRatio('free');
    setRect(null);
    setStep(2);
  }
  const run = async (f: () => Promise<PickOutcome>) => {
    if (working) return;
    setWorking(true);
    setProblem(null);
    const r = await f();
    setWorking(false);
    accept(r);
    if (r.ok) devLog(`[import] picker returned, Crop shown (${r.image.width}x${r.image.height})`);
  };
  const onTakePhoto = async () => {
    if (working) return;
    forgetLineArtSource(); // memory for the camera app (see freeMemoryForCamera)
    if (await cameraNeedsExplain()) setExplainCamera(true);
    else await run(takePhoto);
  };

  // ---------------------------------------------------------------- step 2
  const frame = { w: col, h: Math.round(Math.min(420, winH * 0.52)) };
  const area = useMemo(() => (picked ? fitRect(picked.width, picked.height, frame.w, frame.h) : null), [picked, frame.w, frame.h]);
  const crop = rect ?? (area ? initialCrop(area, ratio) : null);

  const rotate = async () => {
    if (!picked || working) return;
    setWorking(true);
    try {
      const turned = await rotate90(await (source.current ?? picked));
      source.current = Promise.resolve(turned);
      setPicked(turned);
      setRect(null);
    } catch {
      setProblem('unreadable');
    }
    setWorking(false);
  };

  const toLines = async () => {
    if (!picked || !area || !crop || working) return;
    setWorking(true);
    try {
      // Same aspect ratio as the shown image, so the on-screen rect maps onto it directly.
      const base = await (source.current ?? picked);
      const out = await cropTo(base, toImagePixels(crop, area, base.width, base.height));
      const p = imageSizeProblem(out.width, out.height);
      if (p) {
        setProblem(p);
        setWorking(false);
        return;
      }
      setProblem(null);
      setCropped(out);
      setStep(3);
      const mine = ++renderSeq.current;
      const first = await toLineArt(out.uri, out, { detail, invert, keepPhoto, preview: true });
      if (mine === renderSeq.current) {
        previewFor.current = { detail, invert };
        setPreview(first);
      }
    } catch {
      setProblem('unreadable');
    }
    setWorking(false);
  };

  // ---------------------------------------------------------------- step 3
  const render = async (opts: { detail?: number; invert?: boolean; keepPhoto?: boolean }) => {
    if (!cropped) return;
    const mine = ++renderSeq.current;
    setWorking(true);
    try {
      const o = { detail, invert, keepPhoto, ...opts };
      const next = await toLineArt(cropped.uri, cropped, { ...o, preview: true });
      // Quick slider moves: only the newest request may show (an older one can finish later).
      if (mine === renderSeq.current) {
        previewFor.current = { detail: o.detail, invert: o.invert };
        setPreview(next);
      }
    } catch {
      setProblem('unreadable');
    }
    if (mine === renderSeq.current) setWorking(false);
  };

  const save = async (trace: boolean) => {
    if (!cropped || saving.current) return;
    const err = validateDesignName(name);
    if (err) return setNameError(err === 'empty' ? t('results:s07.nameEmpty') : t('results:s07.nameTooLong'));
    saving.current = true;
    setWorking(true);
    const started = Date.now();
    // "Save" (lines) leaves at once with the preview on screen as the design's file; its full-size file is drawn
    // afterwards (services/designJobs.ts). "Save & trace" needs the full one now; Keep photo has nothing to draw.
    const quick = !trace && !keepPhoto && preview?.mode === 'lines' && previewFor.current?.detail === detail && previewFor.current.invert === invert;
    let made: string | null = null;
    try {
      let out;
      if (quick) {
        const full = processSize(cropped.width, cropped.height, LINEART_MAX_LONG_SIDE);
        out = await saveDesignQuickly(appDeps, { previewUri: preview.uri, sourceUri: cropped.uri, width: full.width, height: full.height, detail, inverted: invert, name });
      } else {
        const art = await toLineArt(cropped.uri, cropped, { detail, invert, keepPhoto });
        made = art.mode === 'lines' ? art.uri : null;
        out = await saveImportedDesign(appDeps, { imageUri: art.uri, width: art.width, height: art.height, mode: art.mode, detail, inverted: invert, name });
      }
      if (!out.ok) {
        saving.current = false;
        setWorking(false);
        return setNameError(out.error === 'empty' ? t('results:s07.nameEmpty') : t('results:s07.nameTooLong'));
      }
      devLog(`[design] saved in ${Date.now() - started} ms (${quick ? 'preview; full size next' : 'full size'})`);
      showToast({ message: t('results:s07.saved') });
      setLeaveTo(trace ? routes.trace(`user:${out.id}`, { mode: 'paper' }) : routes.favorites({ segment: 'designs' }));
      // After My designs has drawn: the full-size file takes the JS thread for a moment.
      if (quick) setTimeout(() => void finishDesignJobs(appDeps, drawFullDesign), FULL_SIZE_AFTER_MS);
    } catch {
      previewFor.current = null; // the next try draws the full size first
      // The files given are kept when Save fails (A003 B-08); the next try makes its own.
      if (made) removeFile(made);
      saving.current = false;
      setWorking(false);
      showToast({ message: t('results:s07.saveFailed'), tone: 'error', icon: 'alert' });
    }
  };

  // ---------------------------------------------------------------- Back (app bar ← and Android Back)
  const toChoose = () => {
    renderSeq.current++;
    source.current = null;
    forgetLineArtSource();
    setAskDiscard(false);
    setPicked(null);
    setCropped(null);
    setPreview(null);
    setRect(null);
    setProblem(null);
    setStep(1);
  };
  /** true = handled here; false = let the navigator leave S-07 (it asks first when an image is open). */
  const stepBack = (): boolean => {
    if (step === 3) {
      if (working && saving.current) return true;
      renderSeq.current++;
      setPreview(null);
      setCropped(null);
      setWorking(false);
      setStep(2);
      return true;
    }
    if (step === 2) {
      setAskDiscard(true);
      return true;
    }
    if (router.canGoBack()) return false;
    router.replace(routes.library());
    return true;
  };
  const latestBack = useRef(stepBack);
  latestBack.current = stepBack;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => latestBack.current());
    return () => sub.remove();
  }, []);

  const title = step === 1 ? t('results:s07.title') : step === 2 ? t('results:s07.cropTitle') : t('results:s07.linesTitle');
  const problemNote = problem ? (
    <Note icon="alert" tone="error">
      <Txt variant="label">{problem === 'too_small' ? t('results:s07.tooSmall') : t('results:s07.unreadable')}</Txt>
      <Txt variant="bodySm">{problem === 'too_small' ? t('results:s07.tooSmallHint') : t('results:s07.unreadableHint')}</Txt>
    </Note>
  ) : null;
  const spinner = (
    <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: withAlpha(colors.paper, 0.6) }]} accessibilityLabel={t('results:s07.working')} accessible>
      <ActivityIndicator size="large" color={colors.henna} />
    </View>
  );

  return (
    <Page>
      <AppBar title={title} onLeft={() => stepBack() || router.back()} />
      <Stepper step={step} />
      <View {...kbFrame}>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.body, { paddingBottom: kbRoom + insets.bottom + 24, gap: space[3] }]}>
          {step === 1 ? (
            <>
              <BigChoice icon="image" title={t('results:s07.chooseTitle')} body={t('results:s07.chooseBody')} onPress={() => void run(chooseFromPhotos)} testID="choose-photos" />
              {hideCamera ? null : <BigChoice icon="camera" title={t('results:s07.takeTitle')} body={t('results:s07.takeBody')} onPress={() => void onTakePhoto()} testID="take-photo" />}
              <Note icon="shield">{t('results:s07.privacy')}</Note>
              {problemNote}
              {working ? <ActivityIndicator color={colors.henna} style={{ marginTop: space[4] }} /> : null}
            </>
          ) : null}

          {step === 2 && picked && area && crop ? (
            <>
              <View>
                <CropFrame uri={picked.uri} imageKey={`pick-${pickSeq.current}`} onPainted={painted} frame={frame} area={area} rect={crop} ratio={ratio} onChange={setRect} />
                {working ? spinner : null}
              </View>
              <View style={styles.row}>
                <Segmented<Ratio>
                  style={{ flex: 1 }}
                  options={RATIOS.map((r) => ({ value: r, label: t(`results:s07.ratio.${r}`) }))}
                  value={ratio}
                  onChange={(r) => {
                    setRatio(r);
                    setRect(null);
                  }}
                />
                <IconButton icon="rotate" tone="sunken" accessibilityLabel={t('results:s07.rotate')} onPress={rotate} disabled={working} testID="rotate" />
              </View>
              {problemNote}
              <Button label={t('results:s07.next')} block onPress={toLines} disabled={working} testID="next" />
            </>
          ) : null}

          {step === 3 && cropped ? (
            <>
              <View style={[styles.preview, { height: Math.round(Math.min(250, winH * 0.32)), borderRadius: radius.lg, borderColor: colors.line, backgroundColor: invert && !keepPhoto ? '#1A1A1A' : '#FFFFFF' }]}>
                {preview ? <Image source={{ uri: preview.uri }} style={StyleSheet.absoluteFill} contentFit="contain" accessibilityLabel={t('results:s07.preview')} /> : null}
                {working ? spinner : null}
              </View>
              {problemNote}
              <View style={{ gap: space[1] }}>
                <View style={styles.between}>
                  <Txt variant="label">{t('results:s07.detail')}</Txt>
                  <Txt variant="label">{String(shownDetail)}</Txt>
                </View>
                <DetailSlider
                  value={shownDetail}
                  disabled={keepPhoto}
                  onChange={setShownDetail}
                  onRelease={(v) => {
                    setDetail(v);
                    void render({ detail: v });
                  }}
                />
              </View>
              <ListGroup style={styles.flat}>
                <ListRow
                  title={t('results:s07.invert')}
                  subtitle={t('results:s07.invertHint')}
                  switchValue={invert}
                  onSwitch={(v) => {
                    if (keepPhoto) return;
                    setInvert(v);
                    void render({ invert: v });
                  }}
                  testID="invert"
                />
                <ListRow
                  title={t('results:s07.keepPhoto')}
                  switchValue={keepPhoto}
                  onSwitch={(v) => {
                    setKeepPhoto(v);
                    void render({ keepPhoto: v });
                  }}
                  testID="keep-photo"
                />
              </ListGroup>
              <TextField
                label={t('results:s07.name')}
                defaultValue={name}
                onChangeText={(v) => {
                  setName(v);
                  if (nameError) setNameError(undefined);
                }}
                maxLength={MAX_DESIGN_NAME_LENGTH + 10}
                error={nameError}
                autoCapitalize="sentences"
                testID="design-name"
              />
              <View style={styles.row}>
                <Button label={t('results:s07.save')} variant="secondary" onPress={() => void save(false)} disabled={working} style={styles.saveBtn} testID="save" />
                <Button label={t('results:s07.saveTrace')} icon="paper" onPress={() => void save(true)} disabled={working} style={{ flex: 1 }} block testID="save-trace" />
              </View>
            </>
          ) : null}
        </ScrollView>
      </View>
      {discard}
      <DiscardDialog visible={askDiscard} title={t('results:s07.discardTitle')} body={t('results:s07.discardBody')} onKeep={() => setAskDiscard(false)} onDiscard={toChoose} />
      <ConfirmDialog
        visible={explainCamera}
        title={t('results:s07.cameraWhyTitle')}
        body={t('results:s07.cameraWhyBody')}
        cancelLabel={t('results:s07.notNow')}
        confirmLabel={t('results:s07.cameraAllow')}
        onCancel={() => setExplainCamera(false)}
        onConfirm={() => {
          setExplainCamera(false);
          void run(takePhoto);
        }}
      />
    </Page>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 16, paddingTop: 16, width: '100%', maxWidth: COLUMN_MAX, alignSelf: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  between: { flexDirection: 'row', justifyContent: 'space-between' },
  preview: { overflow: 'hidden', borderWidth: 1 },
  flat: { marginHorizontal: 0 },
  saveBtn: { minWidth: 108 },
});
