import { useState } from 'react';
import { SectionList, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { formatMoney } from '../../../lib/money';
import Money from '../../../shared/components/Money';
import PrimaryButton from '../../../shared/components/PrimaryButton';
import { formatDayLabel } from '../../../shared/store/monthUtils';
import type { Mismatch, Statement } from '../kaspi/parseStatement';
import type { ImportGroup, ImportRow, ReviewedRow, Target } from '../plan';

const GROUPS: ImportGroup[] = ['uncategorized', 'obligation', 'new', 'transfer', 'entered', 'blocked', 'duplicate'];

type Props = {
  statement: Statement;
  mismatches: Mismatch[];
  rows: ReviewedRow[];
  /** Merchants still to be filed. */
  queueLength: number;
  /** The account's balance in Fnix at the end of the period, before the import. */
  balanceBefore: number;
  nameOf: (target: Target) => string;
  saving: boolean;
  onChange: (index: number, change: Partial<ImportRow>) => void;
  onFile: (index: number) => void;
  onStartQueue: () => void;
  onSave: () => void;
};

export default function ImportReview(props: Props) {
  const { statement, mismatches, rows, queueLength, balanceBefore, nameOf, saving, onChange, onFile, onStartQueue, onSave } = props;
  const { t } = useTranslation();
  const [open, setOpen] = useState<ReadonlySet<ImportGroup>>(new Set(['uncategorized', 'obligation', 'blocked']));

  const sum = (list: ReviewedRow[]) => list.reduce((total, r) => total + r.row.amount, 0);
  const saved = rows.filter((r) => r.willSave);
  const recognized = rows.filter((r) => r.group === 'entered');
  const left = rows.filter((r) => !r.willSave && r.group === 'uncategorized');
  const blocked = rows.filter((r) => !r.willSave && r.group === 'blocked');
  const balanceAfter = balanceBefore + sum(saved);
  const unexplained = statement.closingBalance - balanceAfter - sum(left) - sum(blocked);
  const isBroken = mismatches.length > 0 || statement.unreadable.length > 0;

  const sections = GROUPS.map((group) => {
    const all = rows.filter((r) => r.group === group);
    return { group, count: all.length, total: sum(all), data: open.has(group) ? all : [] };
  }).filter((s) => s.count > 0);

  const toggleGroup = (group: ImportGroup) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(group)) next.add(group);
      return next;
    });

  const header = (
    <View className="gap-3 p-4">
      <View className="gap-1 rounded-3xl bg-white p-5">
        <Text className="text-base font-semibold text-gray-900">
          {t('import.period', { start: formatDayLabel(statement.period.start), end: formatDayLabel(statement.period.end) })}
          {statement.cardLast4 ? ` · *${statement.cardLast4}` : ''}
        </Text>
        <Text className={`text-sm ${isBroken ? 'text-red-700' : 'text-green-700'}`}>
          {isBroken ? t('import.notReconciled') : t('import.reconciled', { count: statement.rows.length })}
        </Text>
        {mismatches.map((m) => (
          <Text key={m.label ?? 'balance'} className="text-sm text-red-700">
            {t('import.mismatch', { label: m.label ?? t('import.balance'), amount: formatMoney(m.difference) })}
          </Text>
        ))}
        {statement.unreadable.length > 0 ? (
          <Text className="text-sm text-red-700">
            {t('import.unreadable', { dates: [...new Set(statement.unreadable)].map(formatDayLabel).join(', ') })}
          </Text>
        ) : null}
      </View>

      <View className="gap-1 rounded-3xl bg-white p-5">
        <Text className="text-sm text-gray-500">{t('import.balanceOn', { date: formatDayLabel(statement.period.end) })}</Text>
        <Text className="text-base text-gray-900">{t('import.balanceInFnix', { amount: formatMoney(balanceAfter) })}</Text>
        <Text className="text-base text-gray-900">{t('import.balanceInBank', { amount: formatMoney(statement.closingBalance) })}</Text>
        {blocked.length > 0 ? (
          <Text className="text-sm text-gray-500">{t('import.blockedPart', { amount: formatMoney(sum(blocked)) })}</Text>
        ) : null}
        {left.length > 0 ? (
          <Text className="text-sm text-gray-500">{t('import.leftPart', { amount: formatMoney(sum(left)) })}</Text>
        ) : null}
        {unexplained !== 0 ? (
          <Text className="text-sm text-amber-700">{t('import.unexplained', { amount: formatMoney(unexplained) })}</Text>
        ) : null}
      </View>

      {queueLength > 0 ? (
        <PrimaryButton label={t('import.startQueue', { count: queueLength })} onPress={onStartQueue} />
      ) : null}
    </View>
  );

  /** What the tick means depends on the group: for a recognised row it is «create anyway». */
  const tick = (r: ReviewedRow) => {
    if (r.group === 'entered') return { checked: false, toggle: { asNew: true, excluded: false } };
    if (r.asNew) return { checked: r.willSave, toggle: { asNew: false } };
    return { checked: !r.excluded, toggle: { excluded: !r.excluded } };
  };

  return (
    <View className="flex-1 bg-[#f4f6fd]">
      <SectionList
        sections={sections}
        keyExtractor={(r) => String(r.index)}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={header}
        contentContainerStyle={{ paddingBottom: 16 }}
        renderSectionHeader={({ section }) => (
          <TouchableOpacity onPress={() => toggleGroup(section.group)} className="min-h-14 flex-row items-center gap-2 px-5 py-2">
            <View className="flex-1">
              <Text className="text-base font-semibold text-slate-700">
                {t(`import.group.${section.group}`)} · {section.count}
              </Text>
              <Text className="text-xs text-slate-500">{t(`import.groupHint.${section.group}`)}</Text>
            </View>
            <Text className="text-sm text-slate-500">{formatMoney(section.total)}</Text>
            <Ionicons name={open.has(section.group) ? 'chevron-up' : 'chevron-down'} size={18} color="#64748b" />
          </TouchableOpacity>
        )}
        renderItem={({ item: r }) => {
          const { checked, toggle } = tick(r);
          const isFixed = r.group === 'duplicate';
          return (
            <View className="mx-4 mb-2 rounded-2xl bg-white">
              <View className="flex-row items-center">
                {isFixed ? null : (
                  <TouchableOpacity
                    onPress={() => onChange(r.index, toggle)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked }}
                    accessibilityLabel={t('import.include', { name: r.row.details })}
                    className="h-14 w-12 items-center justify-center"
                  >
                    <Ionicons
                      name={checked ? 'checkbox' : 'square-outline'}
                      size={24}
                      color={checked ? '#2563eb' : '#94a3b8'}
                    />
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  onPress={() => onFile(r.index)}
                  disabled={isFixed || r.group === 'entered'}
                  className={`flex-1 flex-row items-center gap-2 py-3 pr-4 ${isFixed ? 'pl-4' : ''}`}
                >
                  <View className="flex-1">
                    <Text numberOfLines={1} className="text-base text-gray-900">
                      {r.row.details || r.row.operation}
                    </Text>
                    <Text numberOfLines={1} className="text-xs text-gray-500">
                      {[
                        formatDayLabel(r.row.date),
                        r.target ? nameOf(r.target) : t('import.noCategory'),
                        r.row.isFxDifference ? t('import.fxDifference') : null,
                        r.row.original,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                  <Money value={r.row.amount} colorBySign className="text-base font-semibold" />
                </TouchableOpacity>
              </View>
              {r.obligation || r.obligationDeclined ? (
                <TouchableOpacity
                  onPress={() => onChange(r.index, { obligationDeclined: !r.obligationDeclined })}
                  className="h-11 flex-row items-center gap-2 border-t border-gray-100 px-3"
                >
                  <Ionicons
                    name={r.obligation ? 'checkmark-circle' : 'ellipse-outline'}
                    size={20}
                    color={r.obligation ? '#16a34a' : '#94a3b8'}
                  />
                  <Text className="text-sm text-gray-700">
                    {r.obligation ? t('import.markPaid', { name: r.obligation.name }) : t('import.markPaidOff')}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          );
        }}
      />
      <View className="gap-2 bg-white px-4 pb-4 pt-3">
        {left.length > 0 ? (
          <Text className="text-center text-sm text-gray-500">{t('import.leftOut', { count: left.length })}</Text>
        ) : null}
        <PrimaryButton
          label={t('import.save', { count: saved.length })}
          disabled={saving || saved.length + recognized.length === 0}
          onPress={onSave}
        />
      </View>
    </View>
  );
}
