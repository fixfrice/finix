import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, usePreventRemove } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { getDb } from '../../../db/client';
import { getAccountsWithBalances, getBalanceOn, getCategories, getImportBatches, getImportContext } from '../../../db/queries';
import { saveImport, undoImport } from '../../../db/writes';
import PrimaryButton from '../../../shared/components/PrimaryButton';
import { currentDate, formatDayLabel } from '../../../shared/store/monthUtils';
import { writeErrorText } from '../../../shared/writeErrorText';
import type { SettingsStackScreenProps } from '../../../navigation/types';
import { selectDefaultAccount } from '../../transactions/accountSelection';
import FilingStep from '../components/FilingStep';
import ImportReview from '../components/ImportReview';
import { NotAStatementError, parseKaspiStatement, reconcile, type Statement } from '../kaspi/parseStatement';
import PdfReader from '../pdf/PdfReader';
import type { PdfMessage } from '../pdf/types';
import {
  assign,
  filingQueue,
  planImport,
  postpone,
  reviewImport,
  toSaveInput,
  updateRow,
  type ImportContext,
  type ImportPlan,
  type Target,
} from '../plan';

type Account = Awaited<ReturnType<typeof getAccountsWithBalances>>[number];
type Batch = Awaited<ReturnType<typeof getImportBatches>>[number];
type Reading = { base64: string; fileName: string; accountId: number };
type Session = {
  fileName: string;
  accountId: number;
  statement: Statement;
  unpaid: ImportContext['unpaid'];
  balanceBefore: number;
};
/** 'queue' goes merchant by merchant; a number is one row opened from the list. */
type Filing = 'queue' | number | null;

export default function ImportScreen({ navigation }: SettingsStackScreenProps<'StatementImport'>) {
  const { t } = useTranslation();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [names, setNames] = useState<Map<number, string>>(new Map());
  const [error, setError] = useState<string | null>(null);

  const [reading, setReading] = useState<Reading | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [filing, setFiling] = useState<Filing>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const db = getDb();
    const [acc, all, categories] = await Promise.all([
      getAccountsWithBalances(db),
      getImportBatches(db),
      getCategories(db, { includeArchived: true }),
    ]);
    setAccounts(acc);
    setBatches(all);
    setNames(new Map(categories.map((c) => [c.id, c.name])));
    setAccountId((prev) => prev ?? all[0]?.batch.accountId ?? selectDefaultAccount(acc));
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const rows = useMemo(() => (plan && session ? reviewImport(plan, session.unpaid) : []), [plan, session]);
  const queue = useMemo(() => filingQueue(rows), [rows]);
  const mismatches = useMemo(() => (session ? reconcile(session.statement) : []), [session]);

  const current =
    filing === 'queue' ? queue[0] : filing != null ? { row: rows[filing], count: 1 } : undefined;

  // The wizard draws its own header.
  useEffect(() => navigation.setOptions({ headerShown: !current }), [current, navigation]);

  // The wizard steps back by itself; from the review, leaving throws the choices away.
  usePreventRemove(session != null, ({ data }) => {
    Alert.alert(t('import.leaveTitle'), t('import.leaveMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('import.leave'), style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  const handlePick = async () => {
    if (accountId == null) return setError(t('transactions.accountRequired'));
    setError(null);
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
      if (picked.canceled) return;
      const { uri, name } = picked.assets[0];
      const copy = new File(uri);
      const base64 = await copy.base64();
      // The picker's copy holds the statement in the clear; the original stays where the user keeps it.
      copy.delete();
      setReading({ base64, fileName: name, accountId });
    } catch (e) {
      setError(t('import.readFailed', { error: String(e) }));
    }
  };

  const handleRead = async (result: PdfMessage) => {
    const { fileName, accountId: target } = reading!;
    setReading(null);
    if (!result.ok) {
      setError(result.error.includes('Password') ? t('import.passwordProtected') : t('import.readFailed', { error: result.error }));
      return;
    }
    try {
      const statement = parseKaspiStatement(result.pages);
      const context = await getImportContext(getDb(), target, statement.period);
      const balanceBefore = await getBalanceOn(getDb(), target, statement.period.end);
      setPlan(planImport(statement.rows, target, context));
      setSession({ fileName, accountId: target, statement, unpaid: context.unpaid, balanceBefore });
    } catch (e) {
      setError(e instanceof NotAStatementError ? t('import.notAStatement') : t('import.readFailed', { error: String(e) }));
    }
  };

  const save = async () => {
    if (!plan || !session || saving) return;
    setSaving(true);
    try {
      const { accountId: target, fileName, statement } = session;
      const input = toSaveInput(rows, plan.learned, { accountId: target, fileName, period: statement.period });
      await saveImport(getDb(), input, currentDate());
      setSession(null);
      setPlan(null);
      await load();
      Alert.alert(t('import.done'), t('import.doneMessage', { count: input.rows.length, recognized: input.recognized.length }));
    } catch (e) {
      Alert.alert(t('import.saveFailed'), writeErrorText(e, t) ?? String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleSave = () => {
    if (mismatches.length === 0 && session?.statement.unreadable.length === 0) return void save();
    Alert.alert(t('import.notReconciled'), t('import.saveAnyway'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('import.saveAnywayButton'), style: 'destructive', onPress: save },
    ]);
  };

  const handleUndo = ({ batch }: Batch) =>
    Alert.alert(t('import.undoTitle'), t('import.undoMessage', { count: batch.rowCount }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('import.undo'),
        style: 'destructive',
        onPress: async () => {
          try {
            await undoImport(getDb(), batch.id, currentDate());
            await load();
          } catch (e) {
            Alert.alert(t('import.undoFailed'), writeErrorText(e, t) ?? String(e));
          }
        },
      },
    ]);

  const nameOf = (target: Target) =>
    target.type === 'transfer'
      ? `↔ ${accounts.find((a) => a.id === target.accountId)?.name ?? '?'}`
      : names.get(target.categoryId) ?? '?';

  if (plan && session && current) {
    const { index } = current.row;
    const handleFile = async (target: Target, remember: boolean) => {
      const next = assign(plan, index, target, remember);
      setPlan(next);
      // The wizard may have created the category just now.
      setNames(new Map((await getCategories(getDb(), { includeArchived: true })).map((c) => [c.id, c.name])));
      if (filing !== 'queue' || filingQueue(reviewImport(next, session.unpaid)).length === 0) setFiling(null);
    };
    const handlePostpone = () => {
      if (queue.length === 1) setFiling(null);
      setPlan(postpone(plan, index));
    };
    return (
      <FilingStep
        key={index}
        row={current.row}
        count={current.count}
        accountId={session.accountId}
        onFile={handleFile}
        onPostpone={filing === 'queue' ? handlePostpone : undefined}
        onClose={() => setFiling(null)}
      />
    );
  }

  if (plan && session) {
    return (
      <ImportReview
        statement={session.statement}
        mismatches={mismatches}
        rows={rows}
        queueLength={queue.length}
        balanceBefore={session.balanceBefore}
        nameOf={nameOf}
        saving={saving}
        onChange={(index, change) => setPlan(updateRow(plan, index, change))}
        onFile={setFiling}
        onStartQueue={() => setFiling('queue')}
        onSave={handleSave}
      />
    );
  }

  return (
    <ScrollView className="flex-1 bg-white" contentContainerClassName="gap-6 p-4">
      <Text className="text-base text-gray-600">{t('import.intro')}</Text>

      <View className="gap-2">
        <Text className="text-base text-gray-500">{t('import.account')}</Text>
        <View className="flex-row flex-wrap gap-2">
          {accounts.map((a) => {
            const active = a.id === accountId;
            return (
              <TouchableOpacity
                key={a.id}
                onPress={() => setAccountId(a.id)}
                disabled={reading != null}
                className={`h-12 justify-center rounded-full px-5 ${active ? 'bg-blue-600' : 'bg-gray-100'}`}
              >
                <Text className={`text-base ${active ? 'text-white' : 'text-gray-700'}`}>{a.name}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {accounts.length === 0 ? <Text className="text-sm text-gray-500">{t('accounts.empty')}</Text> : null}
      </View>

      <PrimaryButton label={t(reading ? 'import.reading' : 'import.pick')} disabled={reading != null} onPress={handlePick} />
      {reading ? (
        <>
          <ActivityIndicator />
          <PdfReader base64={reading.base64} onResult={handleRead} />
        </>
      ) : null}
      {error ? <Text className="text-center text-red-600">{error}</Text> : null}

      {batches.length > 0 ? (
        <View className="gap-2">
          <Text className="text-base font-semibold text-gray-900">{t('import.history')}</Text>
          {batches.map((b) => (
            <View key={b.batch.id} className="flex-row items-center rounded-2xl bg-gray-50 pl-4">
              <View className="flex-1 py-3">
                <Text className="text-base text-gray-900">
                  {t('import.period', { start: formatDayLabel(b.batch.periodStart), end: formatDayLabel(b.batch.periodEnd) })}
                </Text>
                <Text className="text-sm text-gray-500">
                  {b.accountName} · {t('import.rowCount', { count: b.batch.rowCount })}
                </Text>
              </View>
              <TouchableOpacity onPress={() => handleUndo(b)} className="h-14 justify-center px-4">
                <Text className="text-sm font-semibold text-red-600">{t('import.undo')}</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}
