import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { ScrollView, SectionList, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/client';
import {
  getTransactionsForMonth,
  getAccountsWithBalances,
  getCategories,
  getMonthTotals,
  getNetWorthAtMonthEnds,
  type MonthTotals,
} from '../../../db/queries';
import MonthSelector from '../../../shared/components/MonthSelector';
import TransactionRow from '../components/TransactionRow';
import BalanceCard from '../components/BalanceCard';
import { refreshCategoryMismatches } from '../categoryMismatches';
import { displayAmount } from '../displayAmount';
import { useSelectedMonthStore } from '../../../shared/store/useSelectedMonthStore';
import { useIntegrityStore } from '../../../shared/store/useIntegrityStore';
import { useUndoStore } from '../../../shared/store/useUndoStore';
import { currentMonth, formatDayLabel, formatMonthName, shiftMonth } from '../../../shared/store/monthUtils';
import { DEFAULT_CATEGORY_COLOR, DEFAULT_CATEGORY_ICON, type IoniconName } from '../../../shared/theme/categoryPresets';
import { TRANSFER_COLOR } from '../../../shared/theme/colors';
import { formatMoney } from '../../../lib/money';
import { useTransactionFiltersStore, type TypeFilter } from '../store/useTransactionFiltersStore';
import type { TransactionsStackScreenProps } from '../../../navigation/types';

type TransactionListRow = Awaited<ReturnType<typeof getTransactionsForMonth>>[number];
type Account = Awaited<ReturnType<typeof getAccountsWithBalances>>[number];
type Category = Awaited<ReturnType<typeof getCategories>>[number];

const HISTORY_MONTHS = 6;
const cardShadow = { shadowColor: '#1e3a8a', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 };

function Chip({ label, icon, active, onPress }: { label: string; icon?: IoniconName; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      className={`h-9 flex-row items-center gap-1.5 rounded-full border px-4 ${
        active ? 'border-blue-600 bg-blue-600' : 'border-gray-200 bg-white'
      }`}
    >
      {icon ? <Ionicons name={icon} size={15} color={active ? '#fff' : '#374151'} /> : null}
      <Text className={`text-sm ${active ? 'font-semibold text-white' : 'text-gray-700'}`}>{label}</Text>
    </TouchableOpacity>
  );
}

function RoundButton({ icon, onPress, label, dot }: { icon: IoniconName; onPress: () => void; label: string; dot?: boolean }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityLabel={label}
      className="h-11 w-11 items-center justify-center rounded-full bg-white"
      style={cardShadow}
    >
      <Ionicons name={icon} size={20} color="#111827" />
      {dot ? <View className="absolute right-2.5 top-2.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-red-500" /> : null}
    </TouchableOpacity>
  );
}

export default function TransactionsListScreen({ navigation }: TransactionsStackScreenProps<'TransactionsList'>) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { month, nextMonth, prevMonth, setMonth } = useSelectedMonthStore();
  const { accountId, categoryId, unplannedOnly, type, setAccountId, setUnplannedOnly, setType, showCategory, reset } = useTransactionFiltersStore();
  const filtered = type !== 'all' || unplannedOnly || accountId !== null || categoryId !== null;
  const hasIssues = useIntegrityStore((s) => s.violations.length + s.depositViolations.length + s.categoryMismatches.length > 0);

  const undone = useUndoStore((s) => s.undone);
  const [rows, setRows] = useState<TransactionListRow[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [history, setHistory] = useState<number[]>([]);
  const [totals, setTotals] = useState<MonthTotals>({ income: 0, expense: 0 });
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const months = Array.from({ length: HISTORY_MONTHS }, (_, i) => shiftMonth(month, i - HISTORY_MONTHS + 1));
    const [tx, acc, cat, worth, monthTotals] = await Promise.all([
      getTransactionsForMonth(getDb(), { month, accountId, categoryId, unplannedOnly }),
      getAccountsWithBalances(getDb()),
      // includeArchived: true -- this list resolves category names for historical
      // transactions, which may reference a category that's since been archived. Excluding
      // archived ones here would break those labels, unlike the transaction form's category
      // picker (getCategories() with no args), which correctly hides them from new entries.
      getCategories(getDb(), { includeArchived: true }),
      getNetWorthAtMonthEnds(getDb(), months),
      getMonthTotals(getDb(), month),
    ]);
    setRows(tx);
    setAccounts(acc);
    setCategories(cat);
    setHistory(worth);
    setTotals(monthTotals);
    setLoading(false);
  }, [month, accountId, categoryId, unplannedOnly]);

  useFocusEffect(
    useCallback(() => {
      load();
      void refreshCategoryMismatches();
    }, [load, undone])
  );

  const accountNameById = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const labelFor = useCallback(
    (row: TransactionListRow): string => {
      if (row.type === 'transfer') {
        const from = accountNameById.get(row.accountId) ?? '?';
        const to = row.toAccountId != null ? accountNameById.get(row.toAccountId) ?? '?' : '?';
        return `${from} → ${to}`;
      }
      return row.categoryId != null ? categoryById.get(row.categoryId)?.name ?? '?' : accountNameById.get(row.accountId) ?? '?';
    },
    [accountNameById, categoryById]
  );

  const sections = useMemo(() => {
    const byDate = new Map<string, TransactionListRow[]>();
    for (const row of rows) {
      if (type !== 'all' && row.type !== type) continue;
      const list = byDate.get(row.date) ?? [];
      list.push(row);
      byDate.set(row.date, list);
    }
    return Array.from(byDate.entries())
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .map(([date, data]) => ({ title: formatDayLabel(date), data }));
  }, [rows, type]);

  const delta = useMemo(() => {
    if (history.length < 2) return null;
    const cur = history[history.length - 1];
    const prev = history[history.length - 2];
    const diff = cur - prev;
    const value =
      prev > 0
        ? `${diff >= 0 ? '+' : '−'}${Math.round((Math.abs(diff) / prev) * 100)}%`
        : formatMoney(diff, { signDisplay: 'always' });
    return { label: t('transactions.balanceDelta', { delta: value, month: formatMonthName(shiftMonth(month, -1), 'dative') }), positive: diff >= 0 };
  }, [history, month, t]);

  const typeFilters: { value: TypeFilter; label: string; icon?: IoniconName }[] = [
    { value: 'all', label: t('transactions.filterAll') },
    { value: 'expense', label: t('transactions.filterExpense'), icon: 'arrow-down' },
    { value: 'income', label: t('transactions.filterIncome'), icon: 'arrow-up' },
    { value: 'transfer', label: t('transactions.filterTransfer'), icon: 'swap-horizontal' },
  ];

  const header = (
    <View style={{ paddingTop: insets.top + 12 }}>
      <View className="flex-row items-start justify-between px-5">
        <View className="flex-1 pr-3">
          <Text className="text-3xl font-bold text-slate-900">{t('transactions.title')}</Text>
          <Text className="mt-1 text-sm text-slate-500">{t('transactions.subtitle')}</Text>
        </View>
        <View className="flex-row gap-2">
          {hasIssues ? (
            <RoundButton
              icon="notifications-outline"
              dot
              label={t('transactions.dataIssues')}
              onPress={() => navigation.navigate('SettingsTab', { screen: 'Settings' })}
            />
          ) : null}
          <RoundButton
            icon="settings-outline"
            label={t('transactions.openSettings')}
            onPress={() => navigation.navigate('SettingsTab', { screen: 'Settings' })}
          />
        </View>
      </View>

      <View className="px-4 pt-5">
        <BalanceCard
          label={t('transactions.balanceEnd')}
          totalsLabel={t('transactions.monthTotals', {
            income: `+${formatMoney(totals.income)}`,
            expense: `−${formatMoney(totals.expense)}`,
          })}
          history={history}
          deltaLabel={delta?.label ?? null}
          deltaPositive={delta?.positive ?? true}
        />
      </View>

      <View className="pt-3">
        <MonthSelector
          month={month}
          onPrev={prevMonth}
          onNext={nextMonth}
          onPressMonth={() => setMonth(currentMonth())}
          monthAccessibilityLabel={t('transactions.currentMonth')}
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 px-4 pt-1">
        {categoryId !== null ? (
          <Chip label={categoryById.get(categoryId)?.name ?? '?'} icon="close" active onPress={() => showCategory(null)} />
        ) : null}
        {typeFilters.map((f) => (
          <Chip key={f.value} label={f.label} icon={f.icon} active={type === f.value} onPress={() => setType(f.value)} />
        ))}
        <Chip
          label={t('transactions.filterUnplanned')}
          icon="alert-circle-outline"
          active={unplannedOnly}
          onPress={() => setUnplannedOnly(!unplannedOnly)}
        />
      </ScrollView>

      {accounts.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 px-4 pt-2">
          <Chip label={t('transactions.filterAllAccounts')} icon="wallet-outline" active={accountId === null} onPress={() => setAccountId(null)} />
          {accounts.map((a) => (
            <Chip key={a.id} label={a.name} active={accountId === a.id} onPress={() => setAccountId(a.id)} />
          ))}
        </ScrollView>
      ) : null}
      <View className="h-3" />
    </View>
  );

  // With a filter on, an empty list may still hide transactions of the month: say so and offer the way back.
  const noMatches = (
    <View className="items-center px-8 pt-10">
      <View className="h-20 w-20 items-center justify-center rounded-full bg-blue-100/70">
        <Ionicons name="search-outline" size={36} color="#2563eb" />
      </View>
      <Text className="mt-5 text-center text-xl font-bold text-slate-900">{t('transactions.noMatches')}</Text>
      <TouchableOpacity
        onPress={reset}
        className="mt-5 h-12 flex-row items-center gap-2 rounded-full border border-blue-600 px-6"
      >
        <Ionicons name="close-circle-outline" size={20} color="#2563eb" />
        <Text className="text-base font-semibold text-blue-600">{t('transactions.resetFilter')}</Text>
      </TouchableOpacity>
    </View>
  );

  const emptyMonth = (
    <View className="items-center px-8 pt-6">
      <View className="h-36 w-36 items-center justify-center rounded-full bg-blue-100/70">
        <View className="h-24 w-24 items-center justify-center rounded-3xl bg-white" style={cardShadow}>
          <Ionicons name="receipt-outline" size={52} color="#2563eb" />
        </View>
        <View className="absolute bottom-5 right-5 h-11 w-11 items-center justify-center rounded-full border-4 border-white bg-blue-600">
          <Ionicons name="time-outline" size={20} color="#fff" />
        </View>
      </View>
      <Text className="mt-6 text-center text-xl font-bold text-slate-900">{t('transactions.empty')}</Text>
      <Text className="mt-2 text-center text-sm text-slate-500">{t('transactions.emptyHint')}</Text>
      <TouchableOpacity
        onPress={() => navigation.navigate('TransactionWizard')}
        className="mt-6 h-14 flex-row items-center gap-2 rounded-full bg-blue-600 px-8"
        style={{ shadowColor: '#2563eb', shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6 }}
      >
        <Ionicons name="add" size={22} color="#fff" />
        <Text className="text-base font-semibold text-white">{t('transactions.add')}</Text>
      </TouchableOpacity>
    </View>
  );

  const empty = loading ? null : filtered ? noMatches : emptyMonth;
  // The empty month has its own big «Добавить»; everywhere else, the floating one stays.
  const showFab = sections.length > 0 || filtered;

  return (
    <View className="flex-1 bg-[#f4f6fd]">
      <SectionList
        sections={sections}
        keyExtractor={(item) => `tx-${item.id}`}
        ListHeaderComponent={header}
        stickySectionHeadersEnabled={false}
        renderItem={({ item }) => {
          const { value, signed } = displayAmount(item, accountId);
          const category = item.categoryId != null ? categoryById.get(item.categoryId) : undefined;
          return (
            <TransactionRow
              label={labelFor(item)}
              icon={item.type === 'transfer' ? 'swap-horizontal' : ((category?.icon as IoniconName | null) ?? DEFAULT_CATEGORY_ICON)}
              iconColor={item.type === 'transfer' ? TRANSFER_COLOR : category?.color ?? DEFAULT_CATEGORY_COLOR}
              amount={value}
              colorBySign={signed}
              isUnplanned={item.isUnplanned}
              onPress={() => navigation.navigate('TransactionForm', { id: item.id })}
            />
          );
        }}
        renderSectionHeader={({ section }) => (
          <Text className="px-5 pb-2 pt-3 text-xs font-semibold uppercase text-slate-500">{section.title}</Text>
        )}
        ListEmptyComponent={empty}
        contentContainerStyle={{ paddingBottom: 96 }}
      />

      {showFab ? (
        <TouchableOpacity
          onPress={() => navigation.navigate('TransactionWizard')}
          accessibilityLabel={t('transactions.add')}
          className="absolute bottom-5 right-5 h-14 w-14 items-center justify-center rounded-full bg-blue-600"
          style={{ shadowColor: '#2563eb', shadowOpacity: 0.4, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 8 }}
        >
          <Ionicons name="add" size={28} color="#fff" />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
