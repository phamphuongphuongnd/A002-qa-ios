import { Link, Redirect, type Href } from 'expo-router';
import { ScrollView, Text } from 'react-native';

import { routes } from '@/routes';

/** Every route of product.md §4 with sample params — development builds only (QA opens each one). */
const ENTRIES: [string, Href][] = [
  ['S-01 Onboarding', routes.onboarding()],
  ['S-02 Library', routes.library()],
  ['S-02a Collection', routes.collection('bridal')],
  ['S-03 Filters', routes.filters()],
  ['S-04 Pattern detail', routes.pattern('sample')],
  ['S-05 Trace', routes.trace('catalog:sample', { mode: 'hand' })],
  ['S-06 Lightbox', routes.lightbox('catalog:sample')],
  ['S-07 Import your image', routes.importImage()],
  ['S-08 Save result', routes.saveResult('file:///sample.jpg', 'catalog:sample')],
  ['S-09 Timelapse preview', routes.timelapse('file:///sample.mp4', 'catalog:sample')],
  ['S-10 Favorites', routes.favorites()],
  ['S-11 My henna', routes.myHenna()],
  ['S-12 Result detail', routes.result(1)],
  ['S-13 Settings', routes.settings()],
  ['S-14 Backup & restore', routes.backup()],
  ['S-15 How to trace', routes.howToTrace()],
  ['S-16 Henna safety tips', routes.safety()],
  ['S-17 Design credits & licences', routes.credits()],
  ['S-18 Privacy & about', routes.about()],
  ['S-19 Delete all data', routes.deleteAll()],
  ['2D camera bench', '/dev/camera'],
];

export default function DevRoutesScreen() {
  if (!__DEV__) return <Redirect href={routes.library()} />;
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      {ENTRIES.map(([label, href]) => (
        <Link key={label} href={href} style={{ paddingVertical: 14, fontSize: 16 }}>
          <Text>{label}</Text>
        </Link>
      ))}
    </ScrollView>
  );
}
