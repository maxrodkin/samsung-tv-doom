# Установка

Нужны Raspberry Pi, Python 3 и Apps2Samsung CLI 3.3.1. Обновлять ОС не требуется. Проверьте пакет: `cd dist && sha256sum -c SHA256SUMS`, `unzip -t MaxDoom001.wgt`.

На телевизоре откройте Apps и введите 12345 через цифровую панель пульта (при необходимости попробуйте настройки Apps). Включите Developer Mode, запишите прежний Host PC IP, временно укажите локальный IP Raspberry Pi и перезагрузите ТВ. Задайте TV_IP — адрес ТВ, A2S — путь к CLI.

```sh
"$A2S" install dist/MaxDoom001.wgt --tv "$TV_IP" --samsung-cert --launch --no-browser
```

Для пересборки клонируйте https://github.com/UstymUkhman/webDOOM.git в third_party/webDOOM, checkout d859ca74907f8306c4f17a22e1d38980ea864ecc. Скачайте официальный ZIP Freedoom 0.13.0 в third_party/freedoom и распакуйте там. Запустите `python3 tools/build.py`. Сборщик проверяет контрольную сумму архива. Нужны готовые файлы движка, перечисленные в build.py.

Если Vetro ранее использовал localhost, верните Host PC IP 127.0.0.1 и перезагрузите ТВ. Откройте http://TV_IP:8099/ (подставьте адрес), Refresh, включите launcher. При необходимости добавьте MaxDoom на Home через Apps. Настройки VPN не меняйте.
