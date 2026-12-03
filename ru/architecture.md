# Архитектура

Веб-приложение Tizen → remote.js → события клавиатуры/мыши → WebDOOM/PrBoom Emscripten WebAssembly → canvas и звук. Ресурсы Freedoom Phase 1 встроены в base64-блоки JavaScript без локального XHR/fetch. Python-сборщик создаёт WGT. Raspberry Pi используется только для разработки и установки. Браузерные тесты в tools, проверка на ТВ ручная. Движок GPL-2.0, Freedoom BSD-3-Clause, обёртка MIT; точные условия в приложенных лицензиях.
