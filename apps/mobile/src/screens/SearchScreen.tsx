import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { StateView } from '../components/ui';
import { useAsync, useData } from '../data/context';
import { useI18n } from '../i18n';
import { space, useTheme } from '../theme';

export function SearchScreen() {
  const c = useTheme();
  const { t } = useI18n();
  const { api } = useData();
  const router = useRouter();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => { const h = setTimeout(() => setQ(text.trim()), 200); return () => clearTimeout(h); }, [text]);
  const r = useAsync(() => (q ? api.search(q) : Promise.resolve({ items: [] })), [api, q]);
  return (
    <View testID="search" style={[st.page, { backgroundColor: c.bg }]}>
      <TextInput testID="search-input" autoFocus value={text} onChangeText={setText} placeholder={t('app.searchPlaceholder')} placeholderTextColor={c.faint}
        autoCapitalize="characters" autoCorrect={false} style={[st.input, { color: c.text, borderColor: c.border, backgroundColor: c.card }]} />
      {!q ? <StateView kind="empty" message={t('search.hint')} /> : r.state === 'loading' ? <StateView kind="loading" /> : r.state === 'error' ? <StateView kind="error" onRetry={r.reload} /> :
        r.data.items.length === 0 ? <StateView kind="empty" message={t('search.noResults', { q })} /> : (
          <FlatList data={r.data.items} keyExtractor={(i) => i.key} keyboardShouldPersistTaps="handled" renderItem={({ item }) => (
            <Pressable testID={`result-${item.key}`} onPress={() => router.push({ pathname: '/stock/[key]', params: { key: item.key } })} style={[st.row, { borderColor: c.border }]}>
              <Text style={{ color: c.text, fontWeight: '500' }}>{item.symbol}</Text>
              <Text style={{ color: c.muted, fontSize: 12 }}>{`${item.name} · ${item.exchange} · ${item.segment}`}</Text>
            </Pressable>
          )} />
        )}
    </View>
  );
}

const st = StyleSheet.create({
  page: { flex: 1, padding: space.lg },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: space.md, fontSize: 16 },
  row: { paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth },
});
