import type { CompositeScreenProps, NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';

// Form param shapes are provisional -- placeholder screens only exist so far, so these will
// likely be refined once the real forms (features/transactions, features/accounts, etc.) are
// designed in detail. { id } present means "edit", absent/undefined means "add".

export type TransactionsStackParamList = {
  TransactionsList: undefined;
  TransactionForm: { id?: number } | undefined;
};

export type AccountsStackParamList = {
  AccountsList: undefined;
  AccountForm: { id?: number } | undefined;
};

export type BudgetsStackParamList = {
  BudgetOverview: undefined;
  BudgetCategoryForm: { categoryId: number; categoryName: string; month: string; currentPlanned: number };
};

export type SettingsStackParamList = {
  Settings: undefined;
  Categories: undefined;
  CategoryForm: { id?: number } | undefined;
};

export type RootTabParamList = {
  TransactionsTab: NavigatorScreenParams<TransactionsStackParamList>;
  AccountsTab: NavigatorScreenParams<AccountsStackParamList>;
  BudgetsTab: NavigatorScreenParams<BudgetsStackParamList>;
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

export type SettingsStackScreenProps<T extends keyof SettingsStackParamList> = CompositeScreenProps<
  NativeStackScreenProps<SettingsStackParamList, T>,
  BottomTabScreenProps<RootTabParamList>
>;
