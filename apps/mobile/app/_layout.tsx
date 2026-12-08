import { useEffect, useState } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AppRoot } from '../src/AppRoot';
import { loadSkia } from '../src/skiaReady';
import { useTheme } from '../src/theme';

export default function Layout() {
  const c = useTheme();
  const [ready, setReady] = useState(false);
  useEffect(() => { loadSkia().then(() => setReady(true), () => setReady(true)); }, []);
  if (!ready) return null;
  return (
    <AppRoot>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShadowVisible: false, headerTitle: '', headerStyle: { backgroundColor: c.bg }, headerTintColor: c.accent, contentStyle: { backgroundColor: c.bg } }} />
    </AppRoot>
  );
}
