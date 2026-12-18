/**
 * S-12 timelapse: expo-video, no sound (the file has none), loops; tap ▶ to play / ‖ to pause; "0:21" badge. Only the
 * page on screen mounts a player (the pager shows the thumbnail elsewhere).
 */
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatDuration } from '@/domain/results';
import { t } from '@/i18n';
import { fixed } from '@/theme';
import { Icon, Txt } from '@/ui';

export function ResultVideo({ uri, width, height, durationMs }: { uri: string; width: number; height: number; durationMs: number }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
  });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  return (
    <View style={{ width, height }}>
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} allowsPictureInPicture={false} />
      <Pressable
        style={[StyleSheet.absoluteFill, styles.center]}
        accessibilityRole="button"
        accessibilityLabel={isPlaying ? t('results:s12.pause') : t('results:s12.play')}
        onPress={() => (isPlaying ? player.pause() : player.play())}
        testID="video-toggle"
      >
        {isPlaying ? null : (
          <View style={[styles.play, { backgroundColor: fixed.traceScrim }]}>
            <Icon name="play" size={28} color={fixed.traceInk} />
          </View>
        )}
      </Pressable>
      <View style={[styles.badge, { backgroundColor: fixed.traceScrim }]} pointerEvents="none">
        <Txt variant="caption" maxFontSizeMultiplier={1.3} style={{ color: fixed.traceInk }}>
          {formatDuration(durationMs)}
        </Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  play: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', right: 8, bottom: 28, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6 },
});
