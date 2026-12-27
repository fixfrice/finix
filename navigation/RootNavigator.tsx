import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { palette } from '../shared/theme/colors';
import type {
  AccountsStackParamList,
  BudgetsStackParamList,
  InsightsStackParamList,
  RootTabParamList,
  SettingsStackParamList,
  TransactionsStackParamList,
} from './types';
import UndoBar from '../features/transactions/components/UndoBar';
import TransactionsListScreen from '../features/transactions/screens/TransactionsListScreen';
import TransactionFormScreen from '../features/transactions/screens/TransactionFormScreen';
import TransactionWizardScreen from '../features/transactions/screens/TransactionWizardScreen';
import AccountsListScreen from '../features/accounts/screens/AccountsListScreen';
import AccountDetailScreen from '../features/accounts/screens/AccountDetailScreen';
import AccountFormScreen from '../features/accounts/screens/AccountFormScreen';
import DepositFormScreen from '../features/deposits/screens/DepositFormScreen';
import DepositDetailScreen from '../features/deposits/screens/DepositDetailScreen';
import BudgetOverviewScreen from '../features/budgets/screens/BudgetOverviewScreen';
import BudgetCategoryFormScreen from '../features/budgets/screens/BudgetCategoryFormScreen';
import RecurringFormScreen from '../features/recurring/screens/RecurringFormScreen';
import GoalFormScreen from '../features/insights/screens/GoalFormScreen';
import InsightsScreen from '../features/insights/screens/InsightsScreen';
import SettingsScreen from '../features/settings/screens/SettingsScreen';
import ImportScreen from '../features/import/screens/ImportScreen';
import SheetsSyncScreen from '../features/sheets/screens/SheetsSyncScreen';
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
        options={{ title: t('transactions.title'), headerShown: false }}
      />
      <TransactionsStack.Screen
        name="TransactionForm"
        component={TransactionFormScreen}
        options={{ presentation: 'modal', title: t('transactions.edit') }}
      />
      <TransactionsStack.Screen
        name="TransactionWizard"
        component={TransactionWizardScreen}
        options={{ presentation: 'modal', headerShown: false }}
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
      <AccountsStack.Screen name="AccountDetail" component={AccountDetailScreen} options={{ headerShown: false }} />
      <AccountsStack.Screen name="DepositDetail" component={DepositDetailScreen} options={{ headerShown: false }} />
      <AccountsStack.Screen
        name="TransactionForm"
        component={TransactionFormScreen}
        options={{ presentation: 'modal', title: t('transactions.edit') }}
      />
      <AccountsStack.Screen
        name="TransactionWizard"
        component={TransactionWizardScreen}
        options={{ presentation: 'modal', headerShown: false }}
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
      <BudgetsStack.Screen
        name="RecurringForm"
        component={RecurringFormScreen}
        options={{ presentation: 'modal', title: t('recurring.add') }}
      />
    </BudgetsStack.Navigator>
  );
}

const InsightsStack = createNativeStackNavigator<InsightsStackParamList>();
function InsightsStackNavigator() {
  const { t } = useTranslation();
  return (
    <InsightsStack.Navigator>
      <InsightsStack.Screen name="Insights" component={InsightsScreen} options={{ title: t('insights.title') }} />
      <InsightsStack.Screen
        name="RecurringForm"
        component={RecurringFormScreen}
        options={{ presentation: 'modal', title: t('recurring.add') }}
      />
      <InsightsStack.Screen
        name="GoalForm"
        component={GoalFormScreen}
        options={{ presentation: 'modal', title: t('goals.add') }}
      />
      <InsightsStack.Screen
        name="TransactionWizard"
        component={TransactionWizardScreen}
        options={{ presentation: 'modal', headerShown: false }}
      />
    </InsightsStack.Navigator>
  );
}

const SettingsStack = createNativeStackNavigator<SettingsStackParamList>();
function SettingsStackNavigator() {
  const { t } = useTranslation();
  return (
    <SettingsStack.Navigator>
      <SettingsStack.Screen name="Settings" component={SettingsScreen} options={{ title: t('settings.title') }} />
      <SettingsStack.Screen name="SheetsSync" component={SheetsSyncScreen} options={{ title: t('sheets.title') }} />
      <SettingsStack.Screen name="StatementImport" component={ImportScreen} options={{ title: t('import.title') }} />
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
      <SettingsStack.Screen
        name="TransactionForm"
        component={TransactionFormScreen}
        options={{ presentation: 'modal', title: t('transactions.edit') }}
      />
    </SettingsStack.Navigator>
  );
}

const Tab = createBottomTabNavigator<RootTabParamList>();
// Space under the floating tab bar, above the system navigation area.
const TAB_BAR_GAP = 8;
// Keeps the undo bar above the round «+» button, so the next entry can start at once.
const FAB_SPACE = 88;

function TabIcon({ name, color, focused }: { name: keyof typeof Ionicons.glyphMap; color: string; focused: boolean }) {
  return (
    <View
      style={{
        width: 44,
        height: 32,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: focused ? '#e0e7ff' : 'transparent',
      }}
    >
      <Ionicons name={name} size={22} color={color} />
    </View>
  );
}

export default function RootNavigator() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const tabBarHeight = 72 + TAB_BAR_GAP + insets.bottom;
  return (
    <View className="flex-1">
      <Tab.Navigator
        safeAreaInsets={{ bottom: 0 }}
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: palette.accent,
          tabBarInactiveTintColor: palette.textSecondary,
          tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
          tabBarStyle: {
            backgroundColor: palette.background,
            borderTopWidth: 0,
            elevation: 0,
            height: tabBarHeight,
            paddingTop: 8,
            paddingBottom: 8 + TAB_BAR_GAP + insets.bottom,
            paddingHorizontal: 12,
          },
          tabBarBackground: () => (
            <View
              style={{
                position: 'absolute',
                left: 12,
                right: 12,
                top: 0,
                bottom: TAB_BAR_GAP + insets.bottom,
                borderRadius: 28,
                backgroundColor: palette.card,
                shadowColor: '#1e3a8a',
                shadowOpacity: 0.08,
                shadowRadius: 16,
                shadowOffset: { width: 0, height: 4 },
                elevation: 8,
              }}
            />
          ),
        }}
      >
        <Tab.Screen
          name="TransactionsTab"
          component={TransactionsStackNavigator}
          options={{
            title: t('tabs.transactions'),
            tabBarIcon: ({ color, focused }) => (
              <TabIcon name={focused ? 'list' : 'list-outline'} color={color} focused={focused} />
            ),
          }}
        />
        <Tab.Screen
          name="AccountsTab"
          component={AccountsStackNavigator}
          options={{
            title: t('tabs.accounts'),
            tabBarIcon: ({ color, focused }) => (
              <TabIcon name={focused ? 'wallet' : 'wallet-outline'} color={color} focused={focused} />
            ),
          }}
        />
        <Tab.Screen
          name="BudgetsTab"
          component={BudgetsStackNavigator}
          options={{
            title: t('tabs.budgets'),
            tabBarIcon: ({ color, focused }) => (
              <TabIcon name={focused ? 'pie-chart' : 'pie-chart-outline'} color={color} focused={focused} />
            ),
          }}
        />
        <Tab.Screen
          name="InsightsTab"
          component={InsightsStackNavigator}
          options={{
            title: t('tabs.insights'),
            tabBarIcon: ({ color, focused }) => (
              <TabIcon name={focused ? 'bulb' : 'bulb-outline'} color={color} focused={focused} />
            ),
          }}
        />
        <Tab.Screen
          name="SettingsTab"
          component={SettingsStackNavigator}
          options={{
            title: t('tabs.settings'),
            tabBarIcon: ({ color, focused }) => (
              <TabIcon name={focused ? 'settings' : 'settings-outline'} color={color} focused={focused} />
            ),
          }}
        />
      </Tab.Navigator>
      <UndoBar bottom={tabBarHeight + FAB_SPACE} />
    </View>
  );
}
