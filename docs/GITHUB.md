# Загрузка на GitHub

## Через сайт

1. Создайте пустой репозиторий на GitHub, не добавляя README и .gitignore через форму.
2. Откройте **Add file → Upload files** и загрузите содержимое чистой папки шаблона, включая скрытые файлы `.github`, `.gitignore`, `.env.example` и остальные. Сам ZIP загружать вместо исходников не нужно.
3. Сохраните изменения. Во вкладке **Actions** появится проверка сборки и тестов на Windows и Linux.
4. Если хотите создавать из этого проекта новые репозитории, откройте **Settings → General → Template repository** и включите этот параметр.

## Через Git

В терминале внутри чистой папки:

```bash
git init -b main
git add .
git commit -m "Initial bookstore template"
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPOSITORY.git
git push -u origin main
```

Замените `YOUR_USERNAME` и `YOUR_REPOSITORY` своими значениями. Настройте имя и e-mail Git, если Git попросит их при первом коммите.

## Что входит в шаблон

Исходники React и Node.js, начальный каталог и четыре текста с указанием источников, тесты, workflow CI, lockfile, MIT-лицензия для кода, пример настроек и документация.

Локальная SQLite-база с аккаунтами, сессиями, заказами и изменениями из админки в шаблон не включена. При первом запуске создаётся новая база с начальным каталогом. Рабочая база исходного проекта остаётся на месте.

`node_modules`, `frontend/dist`, `.env`, логи и кэш источников не входят в чистый экспорт. Для повторного экспорта из проекта: `npm run export:template`. Папка появится в `exports/` и не попадёт в Git.

GitHub хранит исходники. Для работы Express API и SQLite нужен сервер с Node.js и сохраняемым диском; GitHub Pages сам бэкенд не запускает.
