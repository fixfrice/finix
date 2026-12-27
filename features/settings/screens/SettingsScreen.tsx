import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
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
import { useIntegrityStore } from '../../../shared/store/useIntegrityStore';
import { useUndoStore } from '../../../shared/store/useUndoStore';
import { catchUpInterest, refreshDepositViolations } from '../../deposits/catchUp';
import { replanReminders } from '../../deposits/notifications';
import { syncEverything } from '../../sheets/sync';
import { refreshCategoryMismatches } from '../../transactions/categoryMismatches';
import { formatMoney } from '../../../lib/money';
import SavingsSettings from '../components/SavingsSettings';
import type { SettingsStackScreenProps } from '../../../navigation/types';

const BUILD_MARKER = 'full-ui-v7';

export default function SettingsScreen({ navigation }: SettingsStackScreenProps<'Settings'>) {
  const { t } = useTranslation();
  const [status, setStatus] = useState('');
  const { violations, depositViolations, categoryMismatches, setViolations } = useIntegrityStore();

  // An edit elsewhere may have fixed a deposit or a category since the last check.
  useFocusEffect(
    useCallback(() => {
      refreshDepositViolations();
      void refreshCategoryMismatches();
    }, [])
  );

  return (
    <ScrollView className="bg-white" contentContainerClassName="items-center gap-3 p-6">
      {__DEV__ ? <Text className="text-xs text-gray-400">build: {BUILD_MARKER}</Text> : null}

      <Text className="mt-2 self-start text-base font-semibold text-gray-900">
        {t('settings.categoriesSection')}
      </Text>
      <View className="w-full gap-3">
        <Button title={t('settings.manageCategories')} onPress={() => navigation.navigate('Categories')} />
        <Button title={t('import.title')} onPress={() => navigation.navigate('StatementImport')} />
        <Button title={t('sheets.title')} onPress={() => navigation.navigate('SheetsSync')} />
      </View>

      <SavingsSettings />

      <Text className="mt-4 self-start text-base font-semibold text-gray-900">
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
            // The restored data may hold another transaction under the same id.
            useUndoStore.getState().dismiss();
            const result = await importBackup();
            // The restore paused the catch-up; run it on whichever data is now live.
            catchUpInterest();
            void replanReminders();
            void refreshCategoryMismatches();
            void syncEverything();
            if (result.success) {
              setStatus(t('settings.importOk'));
              setViolations(result.violations);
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

      {violations.length > 0 ? (
        <View className="mt-4 gap-2 self-stretch rounded-lg bg-red-50 p-4">
          <Text className="text-base font-semibold text-red-700">
            {t('settings.integrityTitle', { count: violations.length })}
          </Text>
          <Text className="text-sm text-gray-700">{t('settings.integrityHint')}</Text>
          <Text selectable className="font-mono text-sm text-gray-800">
            {describeViolations(violations)}
          </Text>
        </View>
      ) : null}

      {depositViolations.length > 0 ? (
        <View className="mt-4 gap-2 self-stretch rounded-lg bg-red-50 p-4">
          <Text className="text-base font-semibold text-red-700">
            {t('settings.depositIssuesTitle', { count: depositViolations.length })}
          </Text>
          <Text className="text-sm text-gray-700">{t('settings.depositIssuesHint')}</Text>
          {depositViolations.map((v) => (
            <Text key={v.accountId} selectable className="text-sm text-gray-800">
              {v.reason === 'negative'
                ? t('settings.depositNegative', { name: v.name, balance: formatMoney(v.balance) })
                : t('settings.depositBelowMin', { name: v.name, balance: formatMoney(v.balance), min: formatMoney(v.minBalance ?? 0) })}
            </Text>
          ))}
        </View>
      ) : null}

      {categoryMismatches.length > 0 ? (
        <View className="mt-4 gap-2 self-stretch rounded-lg bg-red-50 p-4">
          <Text className="text-base font-semibold text-red-700">
            {t('settings.categoryIssuesTitle', { count: categoryMismatches.length })}
          </Text>
          <Text className="text-sm text-gray-700">{t('settings.categoryIssuesHint')}</Text>
          {categoryMismatches.map((m) => (
            <TouchableOpacity
              key={m.id}
              onPress={() => navigation.navigate('TransactionForm', { id: m.id })}
              className="flex-row items-center justify-between gap-3 rounded-lg bg-white px-3 py-3"
            >
              <View className="flex-1">
                <Text className="text-sm text-gray-900" numberOfLines={1}>
                  {t(m.type === 'income' ? 'transactions.typeIncome' : 'transactions.typeExpense')} · {m.categoryName}
                </Text>
                <Text className="text-xs text-gray-500">{m.date}</Text>
              </View>
              <Text className="text-sm font-semibold text-gray-900">{formatMoney(m.amount)}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {__DEV__ ? (
        <>
          <Text className="mt-4 self-start text-base font-semibold text-gray-900">
            {t('settings.devToolsSection')}
          </Text>
          <View className="w-full flex-row flex-wrap justify-center gap-3">
            <Button
              title="Verify journal_mode / migrations / view"
              onPress={async () => {
                const sqlite = getSqlite();
                const journalOk = verifyJournalMode(sqlite);
                const foreignKeysOk = verifyForeignKeys(sqlite);
                const migrationsOk = verifyMigrations(getDb());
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
                catchUpInterest();
            void replanReminders();
                void syncEverything();
                setStatus(result.pass ? 'Round-trip test: PASS' : 'Round-trip test: FAIL');

                const fmt = (s: typeof result.inserted) =>
                  s ? `id=${s.id} note="${s.note}" amount=${s.amount} date=${s.date} accountId=${s.accountId}` : '(none)';

                const detail = [
                  `Inserted before export:\n${fmt(result.inserted)}`,
                  `Found after import:\n${fmt(result.foundAfterImport)}`,
                  result.mismatches.length
                    ? `Mismatches:\n${result.mismatches.join('\n')}`
                    : result.pass
                      ? 'All fields match exactly.'
                      : null,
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

      <Text className="mt-4 text-center text-gray-500">{status}</Text>
    </ScrollView>
  );
}
