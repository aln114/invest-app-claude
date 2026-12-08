import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useI18n } from '../i18n';
import { space, useTheme } from '../theme';

export function Card({ children, testID }: { children: ReactNode; testID?: string }) {
  const c = useTheme();
  return <View testID={testID} style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>{children}</View>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  const c = useTheme();
  return <Text accessibilityRole="header" style={[s.section, { color: c.text }]}>{children}</Text>;
}

/** Loading / error (with retry) / empty, one look everywhere. */
export function StateView({ kind, message, onRetry, testID }: { kind: 'loading' | 'error' | 'empty'; message?: string; onRetry?: () => void; testID?: string }) {
  const c = useTheme();
  const { t } = useI18n();
  return (
    <View testID={testID ?? `state-${kind}`} style={s.state}>
      {kind === 'loading' ? <ActivityIndicator color={c.muted} /> : null}
      <Text style={{ color: c.muted, textAlign: 'center' }}>{message ?? t(kind === 'loading' ? 'state.loading' : kind === 'error' ? 'state.error' : 'state.empty')}</Text>
      {kind === 'error' && onRetry ? (
        <Pressable accessibilityRole="button" onPress={onRetry} style={[s.retry, { borderColor: c.border }]}><Text style={{ color: c.accent }}>{t('state.retry')}</Text></Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, padding: space.lg, marginBottom: space.md },
  section: { fontSize: 16, fontWeight: '500', marginTop: space.lg, marginBottom: space.sm },
  state: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl },
  retry: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: space.lg, paddingVertical: space.sm },
});
