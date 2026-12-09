// QA-3D only (never on wt/3d-results): loads product.md §8 sample data from pictures pushed to cache/qa/.
import { File, Paths } from 'expo-file-system';

import { backupActions } from '@/backup';
import { inspectBackup } from '@/backup/service';
import { useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { loadSampleData } from '@/sample';
import { appDeps } from '@/services/app';

const qa = (name: string) => `${Paths.cache.uri.replace(/\/$/, '')}/qa/${name}`;

export default function DevSample() {
  const [msg, setMsg] = useState('');
  const { auto } = useLocalSearchParams<{ auto?: string }>();
  useEffect(() => {
    if (auto !== '1') return;
    loadSampleData(appDeps, {
      design: async () => qa('design.png'),
      result: async (key, kind) => (kind === 'video' ? { fileUri: qa(`${key}.mp4`), thumbUri: qa(`${key}.thumb.jpg`) } : { fileUri: qa(`${key}.jpg`) }),
    }).then(
      (r) => setMsg(`OK ${JSON.stringify(r)}`),
      (e) => setMsg(`ERR ${String(e)}`),
    );
  }, [auto]);
  return (
    <View style={{ flex: 1, padding: 24, gap: 16, paddingTop: 80 }}>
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
      {['restore.hennabackup', 'notabackup.hennabackup'].map((name) => (
        <Pressable
          key={name}
          style={{ padding: 16, backgroundColor: '#ddd' }}
          onPress={() => {
            // QA only: the next "Restore from file" reads this file instead of the system picker (DocumentsUI on the
            // emulator does not take adb taps on files). Same bytes, same checks.
            backupActions.pickRestoreFile = async () => {
              const file = await new File(qa(name)).bytes();
              return { file, ...inspectBackup(file) };
            };
            setMsg(`next restore reads ${name}`);
          }}
        >
          <Text>{`QA restore: ${name}`}</Text>
        </Pressable>
      ))}
      {['import.jpg', 'tiny.jpg'].map((name) => (
        <Pressable key={name} style={{ padding: 16, backgroundColor: '#ddd' }} onPress={() => ((globalThis as { __QA_PICK__?: string }).__QA_PICK__ = qa(name), setMsg(`pick = ${name}`))}>
          <Text>{`QA pick: ${name}`}</Text>
        </Pressable>
      ))}
      <Text testID="sample-msg">{msg}</Text>
    </View>
  );
}
