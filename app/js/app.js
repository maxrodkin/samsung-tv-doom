/*
 * MaxDoom 001 - Tizen 6.0 application shell.
 *
 * Loads the Freedoom data and PrBoom WebAssembly engine entirely from local
 * files.  The data is supplied through Module.getPreloadedPackage() and the
 * wasm through Module.wasmBinary, so no XHR/fetch is needed (important for
 * file:// Tizen widgets).
 */
(function (global) {
  'use strict';

  var dom = {};
  var engineLoaded = false;
  var engineReady = false;
  var helpVisible = false;
  var hintTimer = null;
  var toastTimer = null;
  var bootTimer = null;
  var dataPercent = 0;

  global.__MAXDOOM_APP__ = {
    ready: false,
    engineLoaded: false,
    dataProgress: 0,
    status: 'booting',
    error: null
  };

  function byId(id) {
    return document.getElementById(id);
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function setProgress(percent, text) {
    dataPercent = clamp(Number(percent) || 0, 0, 100);
    global.__MAXDOOM_APP__.dataProgress = dataPercent;
    if (dom.bar) {
      dom.bar.style.width = dataPercent.toFixed(1) + '%';
    }
    if (dom.status && text) {
      dom.status.textContent = text + '\u2026 ' + Math.round(dataPercent) + '%';
    }
  }

  function setStatusText(text) {
    if (dom.status && text) {
      dom.status.textContent = text;
    }
  }

  function fitCanvas() {
    if (!dom.canvas) {
      return;
    }
    var viewportWidth = document.documentElement.clientWidth || global.innerWidth || 1280;
    var viewportHeight = document.documentElement.clientHeight || global.innerHeight || 720;
    var scale = Math.min(viewportWidth / 4, viewportHeight / 3);
    var width = Math.floor(scale * 4);
    var height = Math.floor(scale * 3);
    dom.canvas.style.width = width + 'px';
    dom.canvas.style.height = height + 'px';
    dom.canvas.style.left = Math.floor((viewportWidth - width) / 2) + 'px';
    dom.canvas.style.top = Math.floor((viewportHeight - height) / 2) + 'px';
  }

  function hideLoader() {
    if (dom.loader) {
      dom.loader.classList.add('hidden');
      dom.loader.setAttribute('aria-hidden', 'true');
    }
  }

  function showHint() {
    if (!dom.hint) {
      return;
    }
    dom.hint.classList.add('visible');
    if (hintTimer) {
      global.clearTimeout(hintTimer);
    }
    hintTimer = global.setTimeout(hideHint, 12000);
  }

  function hideHint() {
    if (hintTimer) {
      global.clearTimeout(hintTimer);
      hintTimer = null;
    }
    if (dom.hint) {
      dom.hint.classList.remove('visible');
    }
  }

  function toast(message, ms) {
    if (!dom.toast) {
      return;
    }
    dom.toast.textContent = message;
    dom.toast.classList.add('visible');
    if (toastTimer) {
      global.clearTimeout(toastTimer);
    }
    toastTimer = global.setTimeout(function () {
      dom.toast.classList.remove('visible');
      toastTimer = null;
    }, ms || 1800);
  }

  function toggleHelp(force) {
    helpVisible = typeof force === 'boolean' ? force : !helpVisible;
    if (dom.help) {
      dom.help.classList.toggle('visible', helpVisible);
      dom.help.setAttribute('aria-hidden', helpVisible ? 'false' : 'true');
    }
    if (helpVisible) {
      hideHint();
    }
  }

  function isHelpVisible() {
    return helpVisible;
  }

  function showError(error) {
    var message = error && error.message ? error.message : String(error || 'Unknown error');
    global.__MAXDOOM_APP__.error = message;
    global.__MAXDOOM_APP__.status = 'error';
    if (dom.errorText) {
      dom.errorText.textContent = message;
    }
    if (dom.error) {
      dom.error.classList.remove('hidden');
    }
    hideLoader();
    if (global.console && console.error) {
      console.error('[MaxDoom] ' + message);
    }
  }

  function installAudioHook() {
    var AudioContextClass = global.AudioContext || global.webkitAudioContext;
    if (!AudioContextClass) {
      return;
    }
    var contexts = [];
    function WrappedAudioContext() {
      var context = new AudioContextClass();
      contexts.push(context);
      return context;
    }
    WrappedAudioContext.prototype = AudioContextClass.prototype;
    global.AudioContext = WrappedAudioContext;
    if (global.webkitAudioContext) {
      global.webkitAudioContext = WrappedAudioContext;
    }
    global.__maxdoomResumeAudio = function () {
      for (var i = 0; i < contexts.length; i += 1) {
        try {
          if (contexts[i].state === 'suspended') {
            contexts[i].resume();
          }
        } catch (error) {
          /* ignore */
        }
      }
    };
  }

  function resumeAudio() {
    if (typeof global.__maxdoomResumeAudio === 'function') {
      global.__maxdoomResumeAudio();
    }
  }

  function markReady() {
    if (engineReady) {
      return;
    }
    engineReady = true;
    global.__MAXDOOM_APP__.ready = true;
    global.__MAXDOOM_APP__.status = 'ready';
    document.body.classList.add('engine-ready');
    if (bootTimer) {
      global.clearTimeout(bootTimer);
      bootTimer = null;
    }
    global.setTimeout(function () {
      hideLoader();
      showHint();
      fitCanvas();
      resumeAudio();
    }, 700);
  }

  function onStatus(status) {
    if (!status) {
      return;
    }
    global.__MAXDOOM_APP__.status = status;
    if (/Running/i.test(status)) {
      setStatusText('Starting PrBoom\u2026');
      if (engineReady) {
        hideLoader();
      }
      return;
    }
    var progress = status.match(/\((\d+)\s*\/\s*(\d+)\)/);
    if (progress && dom.bar) {
      var percent = Number(progress[1]) / Math.max(1, Number(progress[2])) * 100;
      dom.bar.style.width = clamp(percent, 0, 100).toFixed(1) + '%';
    }
    setStatusText(status);
  }

  function startEngine() {
    if (engineLoaded) {
      return;
    }
    engineLoaded = true;
    global.__MAXDOOM_APP__.engineLoaded = true;

    if (!global.__MAXDOOM_DATA_BUFFER) {
      showError(new Error('Game data was not preloaded'));
      return;
    }
    if (!global.__MAXDOOM_WASM_BINARY) {
      showError(new Error('Engine wasm was not preloaded'));
      return;
    }

    setProgress(99, 'Starting PrBoom');
    setStatusText('Starting PrBoom\u2026');

    global.Module = {
      canvas: dom.canvas,
      arguments: ['-width', '960', '-height', '720'],
      wasmBinary: global.__MAXDOOM_WASM_BINARY,
      getPreloadedPackage: function () {
        if (!global.__MAXDOOM_DATA_BUFFER) {
          throw new Error('Game data is unavailable');
        }
        return global.__MAXDOOM_DATA_BUFFER;
      },
      setStatus: onStatus,
      monitorRunDependencies: function (remaining) {
        if (remaining === 0 && dom.status) {
          setStatusText('Starting PrBoom\u2026');
        }
      },
      print: function (text) {
        if (global.console && console.log) {
          console.log('[doom] ' + text);
        }
      },
      printErr: function (text) {
        if (global.console && console.warn) {
          console.warn('[doom] ' + text);
        }
      },
      onRuntimeInitialized: function () {
        markReady();
      },
      onAbort: function (what) {
        showError(new Error('PrBoom aborted: ' + (what || 'unknown error')));
      }
    };

    var script = document.createElement('script');
    script.src = 'engine/doom.js';
    script.async = false;
    script.onerror = function () {
      showError(new Error('Failed to load local engine/doom.js'));
    };
    document.body.appendChild(script);

    bootTimer = global.setTimeout(function () {
      if (!engineReady) {
        showError(new Error('Timed out while starting the engine'));
      }
    }, 60000);
  }

  function boot() {
    dom.canvas = byId('doom');
    dom.loader = byId('loader');
    dom.bar = byId('bar');
    dom.status = byId('status');
    dom.hint = byId('hint');
    dom.help = byId('help');
    dom.toast = byId('toast');
    dom.error = byId('error');
    dom.errorText = byId('error-text');

    fitCanvas();
    global.addEventListener('resize', fitCanvas, false);
    installAudioHook();

    if (dom.canvas) {
      dom.canvas.addEventListener('contextmenu', function (event) {
        event.preventDefault();
      }, false);
    }
    if (byId('reload')) {
      byId('reload').addEventListener('click', function () {
        global.location.reload();
      }, false);
    }

    document.addEventListener('keydown', resumeAudio, true);
    document.addEventListener('mousedown', resumeAudio, true);
    document.addEventListener('touchstart', resumeAudio, true);

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (global.MaxDoomRemote && global.MaxDoomRemote.pause) {
          global.MaxDoomRemote.pause();
        }
      } else {
        fitCanvas();
        resumeAudio();
      }
    }, false);

    global.addEventListener('error', function (event) {
      if (!engineReady && event && event.message) {
        showError(new Error(event.message));
      }
    }, false);

    global.addEventListener('unhandledrejection', function (event) {
      if (!engineReady) {
        showError(event && event.reason ? event.reason : new Error('Unhandled promise rejection'));
      }
    }, false);

    global.MaxDoomUI = {
      toast: toast,
      toggleHelp: toggleHelp,
      isHelpVisible: isHelpVisible,
      hideHint: hideHint,
      showError: showError
    };

    global.MaxDoomData.start(setProgress, startEngine, showError);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, false);
  } else {
    boot();
  }
})(window);
