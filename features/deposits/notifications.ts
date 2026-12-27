import * as Notifications from 'expo-notifications';
import { getDb } from '../../db/client';
import { getLiveDeposits } from '../../db/queries';
import { isRestoring } from '../../db/restoreGate';
import { readSavingsSettings } from '../../db/savingsSettings';
import i18n from '../../lib/i18n';
import { formatFullDate } from '../../shared/store/monthUtils';
import { palette } from '../../shared/theme/colors';
import { planReminders } from './reminders';

const CHANNEL_ID = 'deposit-ends';

Notifications.setNotificationHandler({
  // Without a sound Android does not drop the notification down over an open app.
  handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
});

async function schedule(): Promise<void> {
  if (isRestoring()) return;
  // Deposit reminders are the app's only notifications.
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  const db = getDb();
  for (const { accountId, name, kind, date, at } of planReminders(await getLiveDeposits(db), new Date(), readSavingsSettings(db).remindDaysBefore)) {
    await Notifications.scheduleNotificationAsync({
      identifier: `deposit-${accountId}`,
      content: {
        title: i18n.t(`deposits.reminder.${kind}Title`, { name }),
        body: i18n.t(`deposits.reminder.${kind}Text`, { date: formatFullDate(date) }),
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL_ID },
    });
  }
}

// One run at a time: overlapping ones would cancel each other's reminders.
let queue: Promise<void> = Promise.resolve();
function enqueue(task: () => Promise<void>): Promise<void> {
  queue = queue.then(task).catch((e) => console.warn('[deposits] reminders failed', e));
  return queue;
}

/** Plans the reminders anew from the current terms and settings; does nothing without permission. */
export function replanReminders(): Promise<void> {
  return enqueue(schedule);
}

/** The same, asking for permission first: call it when the user has just done something reminders are for. */
export function enableReminders(): Promise<void> {
  return enqueue(async () => {
    // Android 13+ shows the permission prompt only once a channel exists.
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: i18n.t('deposits.reminder.channel'),
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: palette.accent,
    });
    const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
    if (!granted && canAskAgain) await Notifications.requestPermissionsAsync();
    await schedule();
  });
}
