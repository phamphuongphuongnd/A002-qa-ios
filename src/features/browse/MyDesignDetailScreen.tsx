import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { t } from '@/i18n';
import { useUserDesign } from '@/services/app';
import { fixed, useTheme } from '@/theme';
import { IconButton, Txt } from '@/ui';

import { UserDesignImage } from './userArt';
import { DesignDialogs, type DesignDialog } from './designDialogs';
import { DrawingHandRow, TraceActions, YourResults } from './detailParts';
import { formatDay } from './labels';
import { userRef } from './nav';
import { DetailFrame, DetailNotFound, heroHeight } from './detailFrame';
import { useMenu, type MenuAnchor } from './PopupMenu';

/**
 * S-04b My design detail (Phương 8/12): the lines image, name, import date, the 3 ways to draw, "Drawing on",
 * "Your results"; "⋯" → Rename / Delete. No chips, tips or credit line.
 */
export function MyDesignDetail({ id }: { id: number }) {
  const row = useUserDesign(id);
  const { space } = useTheme();
  const { height, fontScale } = useWindowDimensions();
  const menu = useMenu();
  const anchor = useRef<MenuAnchor>(null);
  const [dialog, setDialog] = useState<DesignDialog>(null);
  const [leaving, setLeaving] = useState(false);
  if (!row) return leaving ? null : <DetailNotFound />;
  const ref = userRef(row.id);
  return (
    <>
      <DetailFrame
        title={row.name}
        heroHeight={heroHeight(height, fontScale)}
        hero={
          <View style={[styles.hero, { backgroundColor: fixed.lightboxBg }]} accessible accessibilityRole="image" accessibilityLabel={row.name}>
            <UserDesignImage filePath={row.filePath} />
          </View>
        }
        actions={
          <View ref={anchor} collapsable={false}>
            <IconButton
              testID="design-more"
              icon="more"
              accessibilityLabel={t('library:s04b.more')}
              onPress={() =>
                menu.open([
                  { key: 'rename', label: t('library:s04b.rename'), icon: 'edit', onPress: () => setDialog({ kind: 'rename', id: row.id, name: row.name }) },
                  { key: 'delete', label: t('library:s04b.delete'), icon: 'trash', danger: true, onPress: () => setDialog({ kind: 'delete', id: row.id, name: row.name }) },
                ], anchor.current)
              }
            />
          </View>
        }
      >
        <View style={{ paddingHorizontal: space[4], paddingTop: space[4], gap: space[1] }}>
          <Txt variant="title" accessibilityRole="header">
            {row.name}
          </Txt>
          <Txt color="inkMuted">{t('library:s04b.imported', { date: formatDay(row.createdAt) })}</Txt>
        </View>
        <TraceActions design={ref} />
        <DrawingHandRow />
        <YourResults design={ref} />
      </DetailFrame>
      {menu.element}
      <DesignDialogs
        dialog={dialog}
        onClose={() => setDialog(null)}
        onDeleted={() => {
          setLeaving(true);
          router.back();
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  hero: { flex: 1, paddingTop: 40 },
});
