// This file is required for Expo/React Native SQLite migrations - https://orm.drizzle.team/quick-sqlite/expo

import journal from './meta/_journal.json';
import m0000 from './0000_demonic_justin_hammer.sql';
import m0001 from './0001_ambitious_captain_america.sql';
import m0002 from './0002_deposits.sql';
import m0003 from './0003_category_system_key.sql';
import m0004 from './0004_sheets_settings.sql';
import m0005 from './0005_recurring_expenses.sql';
import m0006 from './0006_statement_import.sql';
import m0007 from './0007_deposit_day_count.sql';
import m0008 from './0008_card_last4.sql';
import m0009 from './0009_deposit_analytics.sql';
import m0010 from './0010_cash_withdrawal.sql';
import m0011 from './0011_savings_goals.sql';

  export default {
    journal,
    migrations: {
      m0000,
m0001,
m0002,
m0003,
m0004,
m0005,
m0006,
m0007,
m0008,
m0009,
m0010,
m0011
    }
  }
  