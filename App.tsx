import './global.css';
import './lib/i18n';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavigationContainer } from '@react-navigation/native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AppState, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import migrations from './drizzle/migrations';
import { getDb } from './db/client';
import { migrateWithForeignKeys } from './db/pragmas';
import { seedDefaultCategories } from './db/seed';
import { catchUpInterest } from './features/deposits/catchUp';
import { useIntegrityStore } from './shared/store/useIntegrityStore';
import RootNavigator from './navigation/RootNavigator';
import { navTheme } from './navigation/theme';

export default function App() {
  const { t } = useTranslation();
  const [ready, setReady] = useState(false);
  const [startupError, setStartupError] = useState<string | null>(null);

  useEffect(() => {
    // Leftover from the removed theme switcher.
    AsyncStorage.removeItem('fnix-theme').catch(() => {});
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
        <StatusBar style="dark" />
        <NavigationContainer theme={navTheme}>
          <RootNavigator />
        </NavigationContainer>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
