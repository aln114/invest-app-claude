import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AppRoot } from '../src/AppRoot';

export default function Layout() {
  return (
    <AppRoot>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShadowVisible: false, headerTitle: '' }} />
    </AppRoot>
  );
}
