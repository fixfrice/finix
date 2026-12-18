import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTheme } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useColorScheme } from 'react-native';
import { palette } from '../shared/theme/colors';
import type {
  AccountsStackParamList,
  BudgetsStackParamList,
  RootTabParamList,
  SettingsStackParamList,
  TransactionsStackParamList,
} from './types';
import TransactionsListScreen from '../features/transactions/screens/TransactionsListScreen';
import TransactionFormScreen from '../features/transactions/screens/TransactionFormScreen';
import AccountsListScreen from '../features/accounts/screens/AccountsListScreen';
import AccountFormScreen from '../features/accounts/screens/AccountFormScreen';
import DepositFormScreen from '../features/deposits/screens/DepositFormScreen';
import DepositDetailScreen from '../features/deposits/screens/DepositDetailScreen';
import BudgetOverviewScreen from '../features/budgets/screens/BudgetOverviewScreen';
import BudgetCategoryFormScreen from '../features/budgets/screens/BudgetCategoryFormScreen';
import SettingsScreen from '../features/settings/screens/SettingsScreen';
import CategoriesListScreen from '../features/categories/screens/CategoriesListScreen';
import CategoryFormScreen from '../features/categories/screens/CategoryFormScreen';

const TransactionsStack = createNativeStackNavigator<TransactionsStackParamList>();
function TransactionsStackNavigator() {
  const { t } = useTranslation();
  return (
    <TransactionsStack.Navigator>
      <TransactionsStack.Screen
        name="TransactionsList"
        component={TransactionsListScreen}
        options={{ title: t('transactions.title') }}
      />
      <TransactionsStack.Screen
        name="TransactionForm"
        component={TransactionFormScreen}
        options={{ presentation: 'modal', title: t('transactions.add') }}
      />
    </TransactionsStack.Navigator>
  );
}

const AccountsStack = createNativeStackNavigator<AccountsStackParamList>();
function AccountsStackNavigator() {
  const { t } = useTranslation();
  return (
    <AccountsStack.Navigator>
      <AccountsStack.Screen name="AccountsList" component={AccountsListScreen} options={{ title: t('accounts.title') }} />
      <AccountsStack.Screen
        name="AccountForm"
        component={AccountFormScreen}
        options={{ presentation: 'modal', title: t('accounts.addAccount') }}
      />
      <AccountsStack.Screen
        name="DepositForm"
        component={DepositFormScreen}
        options={{ presentation: 'modal', title: t('deposits.add') }}
      />
      <AccountsStack.Screen name="DepositDetail" component={DepositDetailScreen} />
      <AccountsStack.Screen
        name="TransactionForm"
        component={TransactionFormScreen}
        options={{ presentation: 'modal', title: t('transactions.add') }}
      />
    </AccountsStack.Navigator>
  );
}

const BudgetsStack = createNativeStackNavigator<BudgetsStackParamList>();
function BudgetsStackNavigator() {
  const { t } = useTranslation();
  return (
    <BudgetsStack.Navigator>
      <BudgetsStack.Screen name="BudgetOverview" component={BudgetOverviewScreen} options={{ title: t('budgets.title') }} />
      <BudgetsStack.Screen
        name="BudgetCategoryForm"
        component={BudgetCategoryFormScreen}
        options={{ presentation: 'modal', title: t('budgets.setBudget') }}
      />
    </BudgetsStack.Navigator>
  );
}

const SettingsStack = createNativeStackNavigator<SettingsStackParamList>();
function SettingsStackNavigator() {
  const { t } = useTranslation();
  return (
    <SettingsStack.Navigator>
      <SettingsStack.Screen name="Settings" component={SettingsScreen} options={{ title: t('settings.title') }} />
      <SettingsStack.Screen
        name="Categories"
        component={CategoriesListScreen}
        options={{ title: t('categories.title') }}
      />
      <SettingsStack.Screen
        name="CategoryForm"
        component={CategoryFormScreen}
        options={{ presentation: 'modal', title: t('categories.addCategory') }}
      />
    </SettingsStack.Navigator>
  );
}

const Tab = createBottomTabNavigator<RootTabParamList>();

export default function RootNavigator() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const scheme = useColorScheme();
  const tokens = scheme === 'dark' ? palette.dark : palette.light;
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: tokens.textSecondary,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border },
      }}
    >
      <Tab.Screen
        name="TransactionsTab"
        component={TransactionsStackNavigator}
        options={{
          title: t('tabs.transactions'),
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'receipt' : 'receipt-outline'} size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="AccountsTab"
        component={AccountsStackNavigator}
        options={{
          title: t('tabs.accounts'),
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'wallet' : 'wallet-outline'} size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="BudgetsTab"
        component={BudgetsStackNavigator}
        options={{
          title: t('tabs.budgets'),
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'pie-chart' : 'pie-chart-outline'} size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="SettingsTab"
        component={SettingsStackNavigator}
        options={{
          title: t('tabs.settings'),
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'settings' : 'settings-outline'} size={size} color={color} />
          ),
        }}
      />
    </Tab.Navigator>
  );
}
