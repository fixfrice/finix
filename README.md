# Fnix

Личный учёт финансов для Android. Всё хранится на телефоне: без аккаунтов, серверов и рекламы.
Суммы в тенге, интерфейс на русском.

<!-- Скриншоты: положите PNG в docs/screenshots/ с этими именами и раскомментируйте блок.
<p>
  <img src="docs/screenshots/accounts.png" width="220" alt="Счета">
  <img src="docs/screenshots/transactions.png" width="220" alt="Транзакции">
  <img src="docs/screenshots/deposit.png" width="220" alt="Депозит">
  <img src="docs/screenshots/budget.png" width="220" alt="Бюджет">
</p>
-->

## Возможности

- **Счета:** карты, наличные, депозиты. Баланс по каждому и общий.
- **Транзакции:** доходы, расходы и переводы между счетами.
- **Категории** доходов и расходов.
- **Бюджет:** лимиты по категориям на месяц.
- **Депозиты с процентами:** условия вклада, начисление и капитализация, история.
- **Резервная копия:** экспорт всех данных в файл и импорт обратно.
- **Офлайн:** данные лежат в локальной SQLite и никуда не уходят.

План развития: [docs/spec.md](docs/spec.md).

## Стек

Expo SDK 57 (React Native 0.86, новая архитектура), TypeScript, SQLite через expo-sqlite и Drizzle ORM,
Zustand, NativeWind, Victory Native, i18next.

## Запуск для разработки

Нужны Node.js 24, JDK 17 и Android SDK.

```sh
npm ci
npm run android     # собирает dev build и ставит его на телефон или эмулятор
npm start           # Metro, если dev build уже установлен
```

Dev build ставится отдельным приложением «Fnix Dev» (`io.github.fixfrice.fnix.dev`) и не мешает
release-версии «Fnix» (`io.github.fixfrice.fnix`): у каждой свои данные.

Проверки (их же запускает CI):

```sh
npx tsc --noEmit
npx tsc -p tsconfig.jest.json
npm test
```

## Release-сборка

Папка `android/` не хранится в git: её создаёт `npx expo prebuild`. Подпись release подключает
плагин [plugins/withReleaseSigning.js](plugins/withReleaseSigning.js). Ключ и пароли в репозиторий не попадают.

1. Создайте keystore **вне папки проекта**, один раз:

   ```sh
   keytool -genkeypair -v -storetype PKCS12 -keystore ~/keys/fnix-upload.keystore \
     -alias fnix -keyalg RSA -keysize 2048 -validity 10000
   ```

2. Укажите его в `~/.gradle/gradle.properties` (файл в домашней папке, не в проекте):

   ```properties
   FNIX_UPLOAD_STORE_FILE=/полный/путь/fnix-upload.keystore
   FNIX_UPLOAD_STORE_PASSWORD=...
   FNIX_UPLOAD_KEY_ALIAS=fnix
   FNIX_UPLOAD_KEY_PASSWORD=...
   ```

   Подойдут и переменные окружения с теми же именами.

3. Соберите APK:

   ```sh
   npx expo prebuild --platform android
   cd android && ./gradlew assembleRelease
   ```

   Готовый файл: `android/app/build/outputs/apk/release/app-release.apk`.

Без этих настроек получится неподписанный `app-release-unsigned.apk`. Установить его нельзя.

Сохраните keystore и пароли в надёжном месте, например в менеджере паролей. Без них не выйдет
обновление поверх установленного приложения: придётся удалить его вместе с данными.

## Лицензия

[MIT](LICENSE)
