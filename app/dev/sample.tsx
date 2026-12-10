// iOS QA only (qa/maestro/3d): loads product.md §8 sample data from pictures pushed to cache/qa/ (prepare.sh).
// Development builds, and QA release builds made with EXPO_PUBLIC_DEV_BENCH=1 (qa-ios.yml); a store build redirects home.
import { File, Paths } from 'expo-file-system';

import { backupActions } from '@/backup';
import { inspectBackup } from '@/backup/service';
import { openInput } from '@/backup/native';
import { useEffect, useState } from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, Text } from 'react-native';

import { loadSampleData } from '@/sample';
import { appDeps } from '@/services/app';
import { completeOnboarding } from '@/services/appSettings';
import { storageUse } from '@/services/housekeeping';
import { normalize } from '@/features/import/imageOps';
import { toLineArt } from '@/features/import/lineArt';
import { deleteResult, saveResult, updateResult } from '@/services/results';
import { getResult } from '@/db/repos/results';
import { usedBytes } from '@/features/settings/storageNative';
import { expoFileStore } from '@/services/native/expoFiles';

const qa = (name: string) => `${Paths.cache.uri.replace(/\/$/, '')}/qa/${name}`;

const QA = __DEV__ || process.env.EXPO_PUBLIC_DEV_BENCH === '1';

export default function DevSampleRoute() {
  if (!QA) return <Redirect href="/" />;
  return <DevSample />;
}

function DevSample() {
  const [msg, setMsg] = useState('');
  const { auto } = useLocalSearchParams<{ auto?: string }>();
  useEffect(() => {
    if (auto !== '1') return;
    // A fresh install sits behind the S-01 gate (Stack.Protected): QA skips it so the 3D screens open by deep link.
    completeOnboarding(appDeps);
    loadSampleData(appDeps, {
      design: async () => qa('design.png'),
      result: async (key, kind) => (kind === 'video' ? { fileUri: qa(`${key}.mp4`), thumbUri: qa(`${key}.thumb.jpg`) } : { fileUri: qa(`${key}.jpg`) }),
    }).then(
      (r) => setMsg(`OK ${JSON.stringify(r)}`),
      (e) => setMsg(`ERR ${String(e)}`),
    );
  }, [auto]);
  return (
    <ScrollView contentContainerStyle={{ padding: 24, gap: 16, paddingTop: 80 }}>
      {/* First: Maestro (iOS QA) waits for this line, it must be on screen. */}
      <Text testID="sample-msg">{msg}</Text>
      <Pressable style={{ padding: 4, backgroundColor: '#dcc' }} onPress={async () => {
        try {
          for (const name of ['p12.jpg', 'p48.jpg']) {
            let t0 = performance.now();
            const img = await normalize({ uri: qa(name) });
            const tn = performance.now() - t0;
            const times: string[] = [];
            for (const [d, inv] of [[5, false], [5, false], [2, false], [9, false], [5, true]] as const) {
              t0 = performance.now();
              await toLineArt(img.uri, img, { detail: d, invert: inv, keepPhoto: false, preview: true });
              times.push(`d${d}${inv ? 'i' : ''} ${(performance.now() - t0).toFixed(0)}`);
            }
            t0 = performance.now();
            const full = await toLineArt(img.uri, img, { detail: 5, invert: false, keepPhoto: false });
            console.log(`QA lineart ${name} normalize ${tn.toFixed(0)} ms ${img.width}x${img.height} previews ${times.join(' / ')} ms full ${(performance.now() - t0).toFixed(0)} ms ${full.width}x${full.height} ${full.uri.slice(-40)}`);
          }
        } catch (e) { console.log(`QA lineart ERR ${String(e)}`); }
      }}><Text>QA lineart time</Text></Pressable>
      <Pressable style={{ padding: 4, backgroundColor: '#cdd' }} onPress={async () => {
        try {
          const t0 = performance.now();
          const r = await saveResult(appDeps, { kind: 'video', fileUri: qa('v.mp4'), durationMs: 6000, designRef: null, person: 'Me', occasion: null, drawnOn: 'hand', date: '2026-12-09', note: 'QA video thumb' });
          console.log(`QA video save ${(performance.now() - t0).toFixed(0)} ms ${JSON.stringify(r)}`);
        } catch (e) { console.log(`QA video ERR ${String(e)}`); }
      }}><Text>QA save video</Text></Pressable>
      <Pressable style={{ padding: 12, backgroundColor: '#cdc' }} onPress={() => {
        const h = (globalThis as { HermesInternal?: { getInstrumentedStats?: () => Record<string, number> } }).HermesInternal;
        const st = h?.getInstrumentedStats?.() ?? {};
        console.log(`QA hermes heap ${((st.js_heapSize ?? 0) / 1048576).toFixed(1)} MB alloc ${((st.js_allocatedBytes ?? 0) / 1048576).toFixed(1)} MB gcs ${st.js_numGCs}`);
      }}><Text>QA hermes</Text></Pressable>
      <Pressable
        testID="load-sample"
        style={{ padding: 16, backgroundColor: '#ddd' }}
        onPress={() =>
          loadSampleData(appDeps, {
            design: async () => qa('design.png'),
            result: async (key, kind) => (kind === 'video' ? { fileUri: qa(`${key}.mp4`), thumbUri: qa(`${key}.thumb.jpg`) } : { fileUri: qa(`${key}.jpg`) }),
          }).then(
            (r) => setMsg(`OK ${JSON.stringify(r)}`),
            (e) => setMsg(`ERR ${String(e)}`),
          )
        }
      >
        <Text>Load sample data</Text>
      </Pressable>
      <Pressable style={{ padding: 4, backgroundColor: '#ccd' }} onPress={() => {
        const r = getResult(appDeps.db, 250)!;
        let t0 = performance.now();
        const ok = updateResult(appDeps, 250, { person: r.person, occasion: r.occasion, drawnOn: r.drawnOn, date: r.date, note: 'Edited by QA', designRef: r.designRef } as never);
        const tEdit = performance.now() - t0;
        t0 = performance.now();
        deleteResult(appDeps, 251);
        console.log(`QA edit ${tEdit.toFixed(1)} ms ok=${JSON.stringify(ok).slice(0, 40)} delete ${(performance.now() - t0).toFixed(1)} ms`);
      }}><Text>QA time edit+delete</Text></Pressable>
      {['nopw.hennabackup', 'pw.hennabackup', 'notabackup.hennabackup'].map((name) => (
        <Pressable
          key={name}
          style={{ padding: 16, backgroundColor: '#ddd' }}
          onPress={() => {
            // QA only: the next "Restore from file" reads this file instead of the system picker (DocumentsUI on the
            // emulator does not take adb taps on files). Same bytes, same checks.
            backupActions.pickRestoreFile = async () => {
              const f = new File(qa(name));
              return { uri: f.uri, size: f.size ?? 0, ...(await inspectBackup(openInput(f.uri))) };
            };
            setMsg(`next restore reads ${name}`);
          }}
        >
          <Text>{`QA restore: ${name}`}</Text>
        </Pressable>
      ))}
      {['import.jpg', 'tiny.jpg', 'p12.jpg', 'p48.jpg'].map((name) => (
        <Pressable key={name} style={{ padding: 16, backgroundColor: '#ddd' }} onPress={() => ((globalThis as { __QA_PICK__?: string }).__QA_PICK__ = qa(name), setMsg(`pick = ${name}`))}>
          <Text>{`QA pick: ${name}`}</Text>
        </Pressable>
      ))}
      <Pressable style={{ padding: 16, backgroundColor: '#ddd' }} onPress={() => { const t0 = performance.now(); const u = storageUse(expoFileStore); console.log(`QA storageUse ${(performance.now() - t0).toFixed(1)} ms ${u.total}`); setMsg(`storageUse ${(performance.now() - t0).toFixed(0)} ms ${u.total}`); }}>
        <Text>QA time storageUse</Text></Pressable><Pressable style={{ padding: 16, backgroundColor: '#ddd' }} onPress={() => { const t0 = performance.now(); const u = usedBytes(); console.log(`QA usedBytes ${(performance.now() - t0).toFixed(1)} ms ${u}`); setMsg(`usedBytes ${(performance.now() - t0).toFixed(0)} ms ${u}`); }}><Text>QA time usedBytes</Text>
      </Pressable>
    </ScrollView>
  );
}
