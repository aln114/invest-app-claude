/** Web: Skia (used by Victory Native charts) needs CanvasKit WebAssembly loaded before first render. */
import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';

export function loadSkia(): Promise<void> {
  return LoadSkiaWeb({ locateFile: (file: string) => `/${file}` });
}
