import { useState, type ReactNode } from 'react';
import { Alert, Button, ScrollView, Share, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/client';
import { ensureSheetsSettings, saveSheetsConnection } from '../../../db/sheetsSettings';
import scriptSource from '../../../google-sheets/Code.gs';
import { isWebAppUrl, postToSheet, SheetsError } from '../client';
import { MIN_KEY_LENGTH, scriptWithKey } from '../script';
import { syncEverything, useSheetsSyncStore } from '../sync';

const inputClass = 'rounded-lg border border-gray-200 px-3 py-2 text-base text-gray-900';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View>
      <Text className="mb-1 text-sm text-gray-500">{label}</Text>
      {children}
    </View>
  );
}

export default function SheetsSyncScreen() {
  const { t } = useTranslation();
  // Re-renders when a sync starts or ends, and the row is read again on every render.
  const syncing = useSheetsSyncStore((s) => s.syncing);
  const saved = ensureSheetsSettings(getDb());
  const [url, setUrl] = useState(saved.url);
  const [secret, setSecret] = useState(saved.secret);
  const [message, setMessage] = useState('');
  const [checking, setChecking] = useState(false);
  const steps = t('sheets.steps', { returnObjects: true }) as string[];

  /** Saves both fields; returns null and says why if one of them cannot work. */
  function save({ needsUrl }: { needsUrl: boolean }) {
    const next = { url: url.trim(), secret: secret.trim() };
    const problem =
      next.secret.length < MIN_KEY_LENGTH
        ? t('sheets.keyTooShort', { count: MIN_KEY_LENGTH })
        : (needsUrl || next.url) && !isWebAppUrl(next.url)
          ? t('sheets.badUrl')
          : null;
    if (problem) {
      setMessage(problem);
      return null;
    }
    if (next.url !== saved.url || next.secret !== saved.secret) saveSheetsConnection(getDb(), next);
    setUrl(next.url);
    setSecret(next.secret);
    return next;
  }

  async function copyScript() {
    const connection = save({ needsUrl: false });
    if (!connection) return;
    const copied = await Clipboard.setStringAsync(scriptWithKey(scriptSource, connection.secret));
    setMessage(t(copied ? 'sheets.copied' : 'sheets.copyFailed'));
  }

  async function shareScript() {
    const connection = save({ needsUrl: false });
    if (!connection) return;
    try {
      await Share.share({ message: scriptWithKey(scriptSource, connection.secret) });
    } catch (e) {
      setMessage(String(e));
    }
  }

  async function check() {
    const connection = save({ needsUrl: true });
    if (!connection) return;
    setChecking(true);
    setMessage(t('sheets.checking'));
    try {
      await postToSheet(fetch, connection, { action: 'ping' });
      setMessage(t('sheets.checkOk'));
    } catch (e) {
      setMessage(e instanceof SheetsError ? t(`sheets.errors.${e.code}`) : String(e));
    } finally {
      setChecking(false);
    }
  }

  function sync() {
    if (!save({ needsUrl: true })) return;
    setMessage('');
    void syncEverything();
  }

  function disconnect() {
    Alert.alert(t('sheets.disconnectTitle'), t('sheets.disconnectMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('sheets.disconnect'),
        style: 'destructive',
        onPress: () => {
          saveSheetsConnection(getDb(), { url: '', secret: saved.secret });
          setUrl('');
          setMessage(t('sheets.disconnected'));
        },
      },
    ]);
  }

  const status = !saved.url
    ? t('sheets.statusOff')
    : syncing
      ? t('sheets.statusSyncing')
      : saved.syncedAt
        ? t('sheets.statusSynced', { time: new Date(saved.syncedAt).toLocaleString('ru-RU') })
        : t('sheets.statusNever');

  return (
    <ScrollView className="bg-white" contentContainerClassName="gap-4 p-6" keyboardShouldPersistTaps="handled">
      <View className="gap-1 rounded-lg bg-gray-50 p-4">
        <Text className="text-base text-gray-900">{status}</Text>
        {saved.url && saved.lastError && !syncing ? (
          <Text className="text-sm text-red-700">{t(`sheets.errors.${saved.lastError}`)}</Text>
        ) : null}
      </View>

      <Field label={t('sheets.url')}>
        <TextInput
          value={url}
          onChangeText={setUrl}
          placeholder="https://script.google.com/macros/s/…/exec"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          className={inputClass}
        />
      </Field>
      <Field label={t('sheets.key')}>
        <TextInput
          value={secret}
          onChangeText={setSecret}
          autoCapitalize="none"
          autoCorrect={false}
          className={inputClass}
        />
      </Field>

      <Button title={t('sheets.check')} onPress={check} disabled={checking} />
      <Button title={t('sheets.syncNow')} onPress={sync} disabled={syncing} />
      {message ? <Text className="text-center text-gray-700">{message}</Text> : null}

      <Text className="mt-2 text-base font-semibold text-gray-900">{t('sheets.howTo')}</Text>
      <Button title={t('sheets.copyScript')} onPress={copyScript} />
      <Button title={t('sheets.shareScript')} onPress={shareScript} />
      {steps.map((step, i) => (
        <Text key={i} className="text-sm text-gray-700">
          {i + 1}. {step}
        </Text>
      ))}
      <Text className="text-sm text-gray-500">{t('sheets.warning')}</Text>

      {saved.url ? <Button title={t('sheets.disconnect')} color="#b91c1c" onPress={disconnect} /> : null}
    </ScrollView>
  );
}
