# Architecture

Samsung Tizen web app → remote.js → keyboard/mouse events → WebDOOM/PrBoom Emscripten WebAssembly → canvas and audio. Freedoom Phase 1 assets are embedded in base64 JavaScript chunks, avoiding local XHR/fetch. Python builder packages the app into WGT. Raspberry Pi is used for development and installation only. Browser smoke tests are in tools; real-TV testing is manual. Engine GPL-2.0, Freedoom BSD-3-Clause, upstream wrapper MIT; consult bundled notices for exact terms.
