import './global.css';
import './lib/i18n';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavigationContainer } from '@react-navigation/native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AppState, Appearance, Text, View, useColorScheme } from 'react-native';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import migrations from './drizzle/migrations';
import { getDb } from './db/client';
import { migrateWithForeignKeys } from './db/pragmas';
import { seedDefaultCategories } from './db/seed';
import { accrueDeposits } from './db/interest';
import { currentDate } from './shared/store/monthUtils';
import { useIntegrityStore } from './shared/store/useIntegrityStore';
import { useThemeStore } from './shared/store/useThemeStore';
import RootNavigator from './navigation/RootNavigator';
import { navDarkTheme, navLightTheme } from './navigation/theme';

/**
 * Bridges our persisted theme choice to the app's actual dark/light appearance.
 *
 * Deliberately uses React Native's own Appearance API, NOT nativewind's useColorScheme().
 * setColorScheme() -- that function guards on an internal "darkMode" flag that's supposed
 * to get set from tailwind.config.js's darkMode:'class' at build time, but doing so throws
 * "Unable to manually set color scheme without using darkMode: class" even with that config
 * present. This is a known, still-open NativeWind v4 bug (nativewind/nativewind#587) that
 * multiple people confirm hitting on versions at and after ours (4.2.7). Per the maintainer's
 * own comment on that issue, NativeWind's native runtime doesn't actually distinguish
 * class-vs-media internally -- it just listens to Appearance change events -- so calling
 * Appearance.setColorScheme() directly (RN core, unaffected by the NativeWind bug) still
 * correctly drives `dark:` variants throughout the app.
 */
function ThemeSync() {
  const theme = useThemeStore((s) => s.theme);

  useEffect(() => {
    Appearance.setColorScheme(theme === 'system' ? 'unspecified' : theme);
  }, [theme]);

  return null;
}

/** Catches interest up to today; a failure is only logged and retried on the next run or write. */
function catchUpInterest(): void {
  try {
    accrueDeposits(getDb(), currentDate());
  } catch (e) {
    console.warn('[interest] accrual failed', e);
  }
}

export default function App() {
  const { t } = useTranslation();
  const [ready, setReady] = useState(false);
  const [startupError, setStartupError] = useState<string | null>(null);
  const resolvedScheme = useColorScheme();

  useEffect(() => {
    (async () => {
      try {
        const violations = await migrateWithForeignKeys(getDb(), () => migrate(getDb(), migrations));
        useIntegrityStore.getState().setViolations(violations);
        await seedDefaultCategories(getDb());
        catchUpInterest();
        setReady(true);
      } catch (e) {
        setStartupError(String(e));
      }
    })();
  }, []);

  // An app left open past an accrual date catches up when the user comes back to it.
  useEffect(() => {
    if (!ready) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') catchUpInterest();
    });
    return () => subscription.remove();
  }, [ready]);

  if (startupError) {
    return (
      <View className="flex-1 items-center justify-center bg-white p-6 dark:bg-slate-950">
        <Text className="text-center text-red-600 dark:text-red-400">
          {t('common.error')}: {startupError}
        </Text>
      </View>
    );
  }

  if (!ready) {
    return (
      <View className="flex-1 items-center justify-center bg-white dark:bg-slate-950">
        <Text className="text-gray-400 dark:text-slate-400">{t('common.loading')}</Text>
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeSync />
        <StatusBar style="auto" />
        <NavigationContainer theme={resolvedScheme === 'dark' ? navDarkTheme : navLightTheme}>
          <RootNavigator />
        </NavigationContainer>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
