# Football Live

Автоматическая публикация голов и итоговых счетов из топовых футбольных турниров в Telegram.

## Стек

- Cloudflare Worker — приложение и API.
- Cloudflare Durable Object (SQLite) — самостоятельный цикл проверки каждые 20 секунд.
- Cloudflare D1 — история матчей и защита от повторных публикаций.
- ESPN public JSON — экспериментальный неофициальный источник.
- Telegram Bot API — публикации в канал.

## Частота проверок

В проекте используется Durable Object Alarm, а не Cron. После каждого цикла объект назначает следующий запуск через 20 секунд. Фактический интервал — 20 секунд плюс длительность предыдущего цикла. Если запросы занимают больше 20 секунд, частота станет ниже.

Бесплатный тариф Cloudflare Durable Objects включает 100 000 запросов и 13 000 GB-s в сутки; alarm invocations учитываются как запросы. Ожидаемые 4 320 запусков в сутки укладываются в лимит запросов, но нужно следить за временем выполнения, D1 и лимитами аккаунта. Бесплатность не гарантируется при превышении лимитов или изменении тарифов.

## Турниры-кандидаты

- Англия — Премьер-лига (eng.1)
- Испания — Ла Лига (esp.1)
- Германия — Бундеслига (ger.1)
- Италия — Серия А (ita.1)
- Франция — Лига 1 (fra.1)
- Лига чемпионов (uefa.champions)
- Лига Европы (uefa.europa)

Доступность каждого турнира и полноту live-событий необходимо проверить через /test-source.

## Настройка Cloudflare

1. Создать D1 database с именем football-live.
2. Выполнить schema.sql в этой базе.
3. В wrangler.jsonc заменить REPLACE_WITH_D1_DATABASE_ID на настоящий ID базы.
4. Установить Wrangler: npm install --save-dev wrangler.
5. Создать Telegram-бота через BotFather и добавить его администратором канала с правом публикации.
6. Задать секреты:
   - npx wrangler secret put TG_BOT_TOKEN
   - npx wrangler secret put TG_CHANNEL_ID (например, @your_channel)
   - npx wrangler secret put ADMIN_KEY (длинный случайный ключ)
7. Выполнить npx wrangler deploy. При первом деплое Wrangler создаст SQLite Durable Object namespace по migration v1.
8. Запустить цикл запросом POST /start с заголовком Authorization: Bearer <ADMIN_KEY>.
9. Проверить GET /poller-status.

## Проверка и управление

- GET /health — состояние Worker.
- GET /leagues — список турниров.
- GET /test-source — проверка доступности scoreboard ESPN.
- POST /run с Authorization: Bearer <ADMIN_KEY> — ручной тестовый цикл.
- POST /start — запустить автоматическую проверку каждые 20 секунд.
- POST /stop — остановить автоматическую проверку.
- GET /poller-status — состояние планировщика.

## Логика событий

- При первом обнаружении уже идущего матча текущие голы записываются как baseline и не публикуются задним числом.
- Новые голы публикуются один раз по стабильному ключу события.
- Итоговый счёт публикуется при переходе матча из live в завершённый статус.

## Ограничения прототипа

- ESPN JSON — неофициальный интерфейс без гарантии доступности, стабильности или SLA.
- Soccer scoreboard details и summary keyEvents используются для поиска голов; автор и минута могут отсутствовать в конкретном событии.
- Нужно отдельно проверить VAR-отмены, исправления счёта и структуру каждого турнира.
- Публикация в Telegram и запись дедупликации не атомарны; возможен редкий повтор при сбое между этими действиями.
- Некоторые хостинги могут блокировать запросы из серверных IP. Нужен реальный тест с Cloudflare Worker.
- Перед публичным использованием проверьте условия ESPN по автоматизированному доступу и распространению данных.

Проект пока является тестовым прототипом, а не готовым гарантированным live-сервисом.


## Автоматический деплой через GitHub Actions

Workflow находится в `.github/workflows/deploy.yml`. При push в `main` или ручном запуске он:
1. Устанавливает зависимости.
2. Применяет идемпотентную схему `schema.sql` к D1 `football-live`.
3. Выполняет `wrangler deploy`.

В GitHub открой Settings → Secrets and variables → Actions и добавь Repository secrets:
- `CLOUDFLARE_API_TOKEN` — API Token Cloudflare.
- `CLOUDFLARE_ACCOUNT_ID` — Account ID Cloudflare.

Для первого развёртывания токену нужны права на создание Worker (Developer Platform Admin на время первого деплоя) и D1 Edit для выполнения SQL. После успешного создания Worker права можно сузить до Workers Editor и D1 Edit. Ограничь токен нужным аккаунтом. Не добавляй токен в файлы репозитория и не отправляй его в чат.

Затем открой Actions → Deploy Football Live → Run workflow. При последующих push в `main` деплой будет запускаться автоматически.

## Первый запуск после добавления GitHub Secrets

После добавления `CLOUDFLARE_API_TOKEN` и `CLOUDFLARE_ACCOUNT_ID` в GitHub Actions автоматически запускается workflow `Deploy Football Live`. Результат смотри во вкладке Actions. Перед настройкой Telegram деплой может завершиться успешно, но публикации не начнутся, пока не добавлены секреты `TG_BOT_TOKEN`, `TG_CHANNEL_ID` и `ADMIN_KEY`.


## Telegram secrets в CI/CD

Workflow автоматически передаёт `TG_BOT_TOKEN`, `TG_CHANNEL_ID` и `ADMIN_KEY` в Cloudflare Worker как Worker Secrets, затем развёртывает Worker и вызывает `POST /start`. При смене Telegram-бота достаточно обновить GitHub Repository Secret `TG_BOT_TOKEN` и запустить workflow повторно (например, push в `main`). Значения секретов не хранятся в репозитории.


### Schedule test

A commit containing `[publish-schedule]` triggers a one-time publication of the next seven days of fixtures to the configured Telegram channel after deployment.


<!-- One-time publication trigger: December 11 match results recovery. -->
<!-- MAX webhook setup retry -->

<!-- MAX webhook setup retry [setup-max] -->

<!-- MAX webhook setup retry after User-Agent fix [setup-max] -->


## Карточка прогноза

Для карточек прогноза используется шрифт Manrope и облегчённая композиция без тяжёлых подложек.
