import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { getLocales } from 'expo-localization';
import en from './i18n/en.json';
import hi from './i18n/hi.json';

export type Locale = 'en' | 'hi';
export type MsgKey = keyof typeof en;
const tables: Record<Locale, Record<MsgKey, string>> = { en, hi };

function deviceLocale(): Locale {
  try { return getLocales()[0]?.languageCode === 'hi' ? 'hi' : 'en'; } catch { return 'en'; }
}

interface Ctx { locale: Locale; setLocale: (l: Locale) => void; t: (key: MsgKey, params?: Record<string, string | number>) => string }
const I18nCtx = createContext<Ctx | null>(null);

export function I18nProvider({ children, initial }: { children: ReactNode; initial?: Locale }) {
  const [locale, setLocale] = useState<Locale>(initial ?? deviceLocale());
  const t = useCallback((key: MsgKey, params?: Record<string, string | number>) => {
    let s = tables[locale][key] ?? tables.en[key];
    for (const [k, v] of Object.entries(params ?? {})) s = s.replace(`{${k}}`, String(v));
    return s;
  }, [locale]);
  const v = useMemo(() => ({ locale, setLocale, t }), [locale, t]);
  return <I18nCtx.Provider value={v}>{children}</I18nCtx.Provider>;
}

export function useI18n(): Ctx {
  const c = useContext(I18nCtx);
  if (!c) throw new Error('I18nProvider missing');
  return c;
}
