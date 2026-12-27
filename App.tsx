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
import { replanReminders } from './features/deposits/notifications';
import { startSheetsSync, syncPendingChanges } from './features/sheets/sync';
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
        void replanReminders();
        setReady(true);
      } catch (e) {
        setStartupError(String(e));
      }
    })();
  }, []);

  // Coming back to the app catches up what it missed: accrual dates and a sync that had no network.
  useEffect(() => {
    if (!ready) return;
    const stopSheetsSync = startSheetsSync();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      catchUpInterest();
      void replanReminders();
      void syncPendingChanges();
    });
    return () => {
      subscription.remove();
      stopSheetsSync();
    };
  }, [ready]);

  if (startupError) {
    return (
      <View className="flex-1 items-center justify-center bg-white p-6">
        <Text className="text-center text-red-600">
          {t('common.error')}: {startupError}
        </Text>
      </View>
    );
  }

  if (!ready) {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <Text className="text-gray-400">{t('common.loading')}</Text>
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
