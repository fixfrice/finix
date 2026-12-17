import { useState } from 'react';
import { Alert, Button, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getDb, getSqlite } from '../../../db/client';
import {
  verifyJournalMode,
  verifyForeignKeys,
  verifyMigrations,
  verifyAccountBalancesView,
  verifyBackupRoundTrip,
  verifyDataLayer,
} from '../../../db/verify';
import { exportBackup, importBackup } from '../../backup/backup';
import { describeViolations } from '../../../db/pragmas';
import { useThemeStore, type ThemeMode } from '../../../shared/store/useThemeStore';
import type { SettingsStackScreenProps } from '../../../navigation/types';

const BUILD_MARKER = 'full-ui-v7';

export default function SettingsScreen({ navigation }: SettingsStackScreenProps<'Settings'>) {
  const { t } = useTranslation();
  const [status, setStatus] = useState('');
  const { theme, setTheme } = useThemeStore();

  const themeOptions: { key: ThemeMode; label: string }[] = [
    { key: 'system', label: t('settings.themeSystem') },
    { key: 'light', label: t('settings.themeLight') },
    { key: 'dark', label: t('settings.themeDark') },
  ];

  return (
    <ScrollView className="bg-white dark:bg-black" contentContainerClassName="items-center gap-3 p-6">
      {__DEV__ ? <Text className="text-xs text-gray-400">build: {BUILD_MARKER}</Text> : null}

      <Text className="mt-2 self-start text-base font-semibold text-gray-900 dark:text-gray-100">
        {t('settings.themeSection')}
      </Text>
      <View className="flex-row self-stretch rounded-lg bg-gray-100 p-1 dark:bg-gray-800">
        {themeOptions.map((opt) => {
          const active = theme === opt.key;
          return (
            <TouchableOpacity
              key={opt.key}
              onPress={() => setTheme(opt.key)}
              className={`flex-1 items-center rounded-md py-2 ${active ? 'bg-white dark:bg-gray-700' : ''}`}
            >
              <Text
                className={
                  active
                    ? 'text-sm font-semibold text-gray-900 dark:text-gray-100'
                    : 'text-sm text-gray-500 dark:text-gray-400'
                }
              >
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text className="mt-4 self-start text-base font-semibold text-gray-900 dark:text-gray-100">
        {t('settings.categoriesSection')}
      </Text>
      <View className="w-full">
        <Button title={t('settings.manageCategories')} onPress={() => navigation.navigate('Categories')} />
      </View>

      <Text className="mt-4 self-start text-base font-semibold text-gray-900 dark:text-gray-100">
        {t('settings.backupSection')}
      </Text>
      <View className="w-full flex-row flex-wrap justify-center gap-3">
        <Button
          title={t('settings.exportBackup')}
          onPress={async () => {
            setStatus(t('settings.exportStarting'));
            const result = await exportBackup();
            if (result.success) {
              setStatus(t('settings.exportOk', { fileName: result.fileName }));
            } else {
              setStatus(t('settings.exportFailed', { error: result.error }));
              Alert.alert(t('settings.exportFailedTitle'), result.error);
            }
          }}
        />
        <Button
          title={t('settings.importBackup')}
          onPress={async () => {
            setStatus(t('settings.importStarting'));
            const result = await importBackup();
            if (result.success) {
              setStatus(t('settings.importOk'));
              if (result.violations.length > 0) {
                Alert.alert(
                  t('common.fkViolationsTitle', { count: result.violations.length }),
                  `${t('common.fkViolationsHint')}\n\n${describeViolations(result.violations)}`
                );
              }
            } else {
              const detail = `${result.reason}${result.error ? ` — ${result.error}` : ''}`;
              setStatus(t('settings.importFailed', { detail }));
              if (result.reason !== 'cancelled' && result.reason !== 'confirmation-declined') {
                Alert.alert(t('settings.importFailedTitle'), detail);
              }
            }
          }}
        />
      </View>

      {__DEV__ ? (
        <>
          <Text className="mt-4 self-start text-base font-semibold text-gray-900 dark:text-gray-100">
            {t('settings.devToolsSection')}
          </Text>
          <View className="w-full flex-row flex-wrap justify-center gap-3">
            <Button
              title="Verify journal_mode / migrations / view"
              onPress={async () => {
                const sqlite = getSqlite();
                const journalOk = verifyJournalMode(sqlite);
                const foreignKeysOk = verifyForeignKeys(sqlite);
                const migrationsOk = verifyMigrations(sqlite);
                const viewOk = await verifyAccountBalancesView(getDb());
                const pass = journalOk && foreignKeysOk && migrationsOk && viewOk;
                setStatus(pass ? 'Basic checks: PASS' : 'Basic checks: FAIL — see console');
                Alert.alert(
                  pass ? 'Basic checks: PASS' : 'Basic checks: FAIL',
                  `journal_mode: ${journalOk ? 'OK' : 'FAIL'}\nforeign_keys: ${foreignKeysOk ? 'OK' : 'FAIL'}\nmigrations: ${migrationsOk ? 'OK' : 'FAIL'}\naccount_balances view: ${viewOk ? 'OK' : 'FAIL'}`
                );
              }}
            />
            <Button
              title="Test round-trip"
              onPress={async () => {
                setStatus('Round-trip test: starting…');
                const result = await verifyBackupRoundTrip();
                setStatus(result.pass ? 'Round-trip test: PASS' : 'Round-trip test: FAIL');

                const fmt = (s: typeof result.inserted) =>
                  s ? `id=${s.id} note="${s.note}" amount=${s.amount} date=${s.date} accountId=${s.accountId}` : '(none)';

                const detail = [
                  `Inserted before export:\n${fmt(result.inserted)}`,
                  `Found after import:\n${fmt(result.foundAfterImport)}`,
                  result.mismatches.length ? `Mismatches:\n${result.mismatches.join('\n')}` : 'All fields match exactly.',
                  result.error ? `Error:\n${result.error}` : null,
                ]
                  .filter(Boolean)
                  .join('\n\n');

                Alert.alert(result.pass ? 'Round-trip test: PASS' : 'Round-trip test: FAIL', detail);
              }}
            />
            <Button
              title="Test data layer"
              onPress={async () => {
                setStatus('Data layer test: starting…');
                const { pass, results } = await verifyDataLayer();
                setStatus(pass ? 'Data layer test: PASS' : 'Data layer test: FAIL');
                const detail = results.map((r) => `${r.pass ? '✅' : '❌'} ${r.name}\n${r.detail}`).join('\n\n');
                Alert.alert(pass ? 'Data layer test: PASS' : 'Data layer test: FAIL', detail);
              }}
            />
          </View>
        </>
      ) : null}

      <Text className="mt-4 text-center text-gray-500 dark:text-gray-400">{status}</Text>
    </ScrollView>
  );
}
