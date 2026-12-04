# The Gathering 0.29.0-beta1 — Percussion & Glass

**Полный Android-проект для сборки в GitHub Actions.** Основа — 0.27. Обновлены таймлайн, транспорт и настройки ритма. GLSL сохранён.

## Как получить APK

1. Распакуй `TheGathering_v0_29_GitHub.zip`. Загрузи **содержимое** распакованной папки (включая `.github`, `app`, `tests`, Gradle-файлы) в корень репозитория `saturnfq-creator/TheGathering` с заменой.
2. Нажми **Commit changes**. Проверь в `app/build.gradle.kts`: `versionCode = 29`, `versionName = "0.29.0-beta1"`.
3. В GitHub → Actions открой новую успешную сборку → Artifacts → `TheGathering-v0.29-beta1-APK`. Распакуй артефакт и установи `app-debug.apk`.

## Изменения

См. CHANGELOG-0.29.md. Настройки ритма действуют на WebGL-эффект; при отсутствии WebGL остаётся прежняя резервная подсветка.
