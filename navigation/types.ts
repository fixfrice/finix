import type { CompositeScreenProps, NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { Subscription } from '../features/insights/subscriptions';
import type { WizardPreset } from '../features/transactions/wizard';

// Form param shapes are provisional -- placeholder screens only exist so far, so these will
// likely be refined once the real forms (features/transactions, features/accounts, etc.) are
// designed in detail. { id } present means "edit", absent/undefined means "add".

// The form only edits; new transactions come from the wizard, which may be prefilled,
// e.g. a deposit's "Пополнить"/"Снять" opens a transfer with one side set.
export type TransactionFormParams = { id: number };

/** `from`: a subscription found in past expenses, to be checked and saved as a template. */
export type RecurringFormParams = { id?: number; from?: Subscription } | undefined;

export type TransactionWizardParams = WizardPreset | undefined;

export type TransactionsStackParamList = {
  TransactionsList: undefined;
  TransactionWizard: TransactionWizardParams;
  TransactionForm: TransactionFormParams;
};

export type AccountsStackParamList = {
  AccountsList: undefined;
  AccountForm: { id?: number } | undefined;
  AccountDetail: { accountId: number };
  // accountId: give an existing deposit terms instead of creating a new one.
  DepositForm: { accountId?: number } | undefined;
  DepositDetail: { accountId: number };
  // Same screens as in the Transactions stack, so "back" returns to the account.
  TransactionWizard: TransactionWizardParams;
  TransactionForm: TransactionFormParams;
};

export type BudgetsStackParamList = {
  BudgetOverview: undefined;
  BudgetCategoryForm: { categoryId: number; categoryName: string; month: string; currentPlanned: number };
  RecurringForm: RecurringFormParams;
};

export type InsightsStackParamList = {
  Insights: undefined;
  RecurringForm: RecurringFormParams;
  GoalForm: { id?: number } | undefined;
  TransactionWizard: TransactionWizardParams;
};

export type SettingsStackParamList = {
  Settings: undefined;
  SheetsSync: undefined;
  StatementImport: undefined;
  Categories: undefined;
  CategoryForm: { id?: number } | undefined;
  // Opened from the list of transactions with a category of the other type.
  TransactionForm: TransactionFormParams;
};

export type RootTabParamList = {
  TransactionsTab: NavigatorScreenParams<TransactionsStackParamList>;
  AccountsTab: NavigatorScreenParams<AccountsStackParamList>;
  BudgetsTab: NavigatorScreenParams<BudgetsStackParamList>;
  InsightsTab: NavigatorScreenParams<InsightsStackParamList>;
  SettingsTab: NavigatorScreenParams<SettingsStackParamList>;
};

export type TransactionsStackScreenProps<T extends keyof TransactionsStackParamList> = CompositeScreenProps<
  NativeStackScreenProps<TransactionsStackParamList, T>,
  BottomTabScreenProps<RootTabParamList>
>;

export type AccountsStackScreenProps<T extends keyof AccountsStackParamList> = CompositeScreenProps<
  NativeStackScreenProps<AccountsStackParamList, T>,
  BottomTabScreenProps<RootTabParamList>
>;

export type BudgetsStackScreenProps<T extends keyof BudgetsStackParamList> = CompositeScreenProps<
  NativeStackScreenProps<BudgetsStackParamList, T>,
  BottomTabScreenProps<RootTabParamList>
>;

export type InsightsStackScreenProps<T extends keyof InsightsStackParamList> = CompositeScreenProps<
  NativeStackScreenProps<InsightsStackParamList, T>,
  BottomTabScreenProps<RootTabParamList>
>;

export type SettingsStackScreenProps<T extends keyof SettingsStackParamList> = CompositeScreenProps<
  NativeStackScreenProps<SettingsStackParamList, T>,
  BottomTabScreenProps<RootTabParamList>
>;
