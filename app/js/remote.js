/*
 * MaxDoom 001 - Samsung Tizen TV remote adapter.
 *
 * Tizen delivers TV remote keys as DOM keydown/keyup events.  PrBoom's
 * Emscripten SDL layer understands normal desktop key codes only, so this
 * file adapts Samsung-specific key codes to game keys and supplements the
 * engine's modified WASD bindings with the TV arrow keys.
 */
(function (global) {
  'use strict';

  var KEY = {
    BACK: 10009,
    EXIT: 10182,
    MENU: 10133,
    TOOLS: 10135,
    INFO: 457,
    GUIDE: 458,
    SOURCE: 10072,
    RED: 403,
    GREEN: 404,
    YELLOW: 405,
    BLUE: 406,
    CHANNEL_UP: 427,
    CHANNEL_DOWN: 428,
    MEDIA_PLAYPAUSE: 10252,
    MEDIA_PLAY: 415,
    MEDIA_PAUSE: 19,
    MEDIA_STOP: 413,
    MEDIA_REWIND: 412,
    MEDIA_FF: 417,
    ENTER: 13,
    ESCAPE: 27,
    SPACE: 32,
    TAB: 9,
    SHIFT: 16,
    UP: 38,
    DOWN: 40,
    LEFT: 37,
    RIGHT: 39
  };

  /* Arrow key -> PrBoom's modified WASD movement binding. */
  var MOVEMENT = {
    38: { code: 87, key: 'w', dom: 'KeyW' },
    40: { code: 83, key: 's', dom: 'KeyS' },
    37: { code: 81, key: 'q', dom: 'KeyQ' },
    39: { code: 69, key: 'e', dom: 'KeyE' }
  };

  /* Tizen key names to request explicitly.  Unsupported names are ignored. */
  var TIZEN_KEYS = [
    'MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop',
    'MediaRewind', 'MediaFastForward',
    'Info', 'Menu', 'Tools', 'Guide',
    'ChannelUp', 'ChannelDown',
    'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue',
    'Exit'
  ];

  var canvas = null;
  var backTimer = null;
  var backConsumed = false;
  var weaponSlot = 2;
  var registered = [];
  var failed = [];
  var last = null;
  var tizenRegistered = false;

  function getCanvas() {
    if (!canvas) {
      canvas = document.getElementById('doom');
    }
    return canvas;
  }

  function makeKeyboardEvent(type, code, key, domCode) {
    var event;
    try {
      event = new KeyboardEvent(type, {
        bubbles: true,
        cancelable: true,
        key: key,
        code: domCode,
        location: 0,
        repeat: false
      });
    } catch (error) {
      event = document.createEvent('Event');
      event.initEvent(type, true, true);
      event.key = key;
      event.code = domCode;
    }
    try {
      Object.defineProperty(event, 'keyCode', { get: function () { return code; } });
      Object.defineProperty(event, 'which', { get: function () { return code; } });
      Object.defineProperty(event, 'charCode', { get: function () { return code; } });
    } catch (error) {
      event.keyCode = code;
      event.which = code;
      event.charCode = code;
    }
    event.__maxdoomSynthetic = true;
    return event;
  }

  function synthKey(type, code, key, domCode) {
    var event = makeKeyboardEvent(type, code, key, domCode);
    document.dispatchEvent(event);
  }

  function tapKey(code, key, domCode) {
    synthKey('keydown', code, key, domCode);
    synthKey('keyup', code, key, domCode);
  }

  function makeMouseEvent(type, button) {
    var event;
    var target = getCanvas();
    if (!target) {
      return;
    }
    try {
      event = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        button: button,
        buttons: type === 'mousedown' ? 1 << button : 0,
        clientX: Math.floor((global.innerWidth || 960) / 2),
        clientY: Math.floor((global.innerHeight || 720) / 2)
      });
    } catch (error) {
      event = document.createEvent('MouseEvents');
      event.initMouseEvent(type, true, true, global, 0, 0, 0, 0, 0,
        false, false, false, false, button, null);
    }
    event.__maxdoomSynthetic = true;
    target.dispatchEvent(event);
  }

  function tapNumber(slot) {
    tapKey(48 + slot, String(slot), 'Digit' + slot);
  }

  function toast(message, ms) {
    if (global.MaxDoomUI && global.MaxDoomUI.toast) {
      global.MaxDoomUI.toast(message, ms);
    }
  }

  function helpIsVisible() {
    return !!(global.MaxDoomUI && global.MaxDoomUI.isHelpVisible &&
      global.MaxDoomUI.isHelpVisible());
  }

  function toggleHelp() {
    if (global.MaxDoomUI && global.MaxDoomUI.toggleHelp) {
      global.MaxDoomUI.toggleHelp();
    }
  }

  function hideHelp() {
    if (global.MaxDoomUI && global.MaxDoomUI.toggleHelp) {
      global.MaxDoomUI.toggleHelp(false);
    }
  }

  function exitApp() {
    if (backTimer) {
      global.clearTimeout(backTimer);
      backTimer = null;
    }
    backConsumed = true;
    try {
      if (global.tizen && global.tizen.application) {
        global.tizen.application.getCurrentApplication().exit();
        return;
      }
    } catch (error) {
      /* fall through to the browser fallback */
    }
    try {
      global.close();
    } catch (error) {
      /* ignore */
    }
    toast('Exit is only available inside a Tizen TV app.', 2500);
  }

  function registerTizenKeys() {
    if (tizenRegistered) {
      return;
    }
    var tizen = global.tizen;
    if (!tizen || !tizen.tvinputdevice) {
      return;
    }
    var device = tizen.tvinputdevice;
    if (typeof device.registerKeyBatch === 'function') {
      try {
        device.registerKeyBatch(TIZEN_KEYS);
        registered = TIZEN_KEYS.slice();
        tizenRegistered = true;
        return;
      } catch (error) {
        /* fall back to one-by-one registration */
      }
    }
    if (typeof device.registerKey !== 'function') {
      return;
    }
    registered = [];
    failed = [];
    for (var i = 0; i < TIZEN_KEYS.length; i += 1) {
      var name = TIZEN_KEYS[i];
      try {
        device.registerKey(name);
        registered.push(name);
      } catch (error) {
        failed.push(name);
      }
    }
    tizenRegistered = true;
  }

  function backDown(event) {
    if (errorVisible()) {
      return;
    }
    backConsumed = false;
    if (helpIsVisible()) {
      hideHelp();
      backConsumed = true;
      return;
    }
    if (event.repeat) {
      return;
    }
    backTimer = global.setTimeout(function () {
      backTimer = null;
      exitApp();
    }, 1500);
    toast('Short press: menu. Hold BACK to exit.', 1400);
  }

  function errorVisible() {
    var error = document.getElementById('error');
    return !!(error && !error.classList.contains('hidden'));
  }

  function handleKeyDown(event) {
    if (event.__maxdoomSynthetic) {
      return;
    }
    if (global.MaxDoomUI && global.MaxDoomUI.hideHint) {
      global.MaxDoomUI.hideHint();
    }
    var code = event.keyCode || event.which || 0;
    last = { type: 'down', code: code, key: event.key || '', repeat: !!event.repeat };

    /* Help overlay shortcuts take priority. */
    if (code === KEY.INFO || code === KEY.GUIDE || code === KEY.SOURCE) {
      event.preventDefault();
      event.stopPropagation();
      toggleHelp();
      return;
    }
    if (helpIsVisible() && code === KEY.BACK) {
      event.preventDefault();
      event.stopPropagation();
      hideHelp();
      backConsumed = true;
      return;
    }
    if (helpIsVisible() && code === KEY.ESCAPE) {
      event.preventDefault();
      event.stopPropagation();
      hideHelp();
      return;
    }

    switch (code) {
      case KEY.UP:
      case KEY.DOWN:
      case KEY.LEFT:
      case KEY.RIGHT:
        /* Let the real arrow through for menu navigation, and add the
           WASD/QE key that PrBoom actually uses for movement. */
        event.preventDefault();
        if (!event.repeat) {
          var move = MOVEMENT[code];
          synthKey('keydown', move.code, move.key, move.dom);
        }
        break;

      case KEY.ENTER:
        /* Keep Enter for menus and map OK to fire. */
        event.preventDefault();
        if (!event.repeat) {
          makeMouseEvent('mousedown', 0);
        }
        break;

      case KEY.RED:
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) {
          makeMouseEvent('mousedown', 0);
        }
        break;

      case KEY.GREEN:
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) {
          synthKey('keydown', KEY.SPACE, ' ', 'Space');
        }
        break;

      case KEY.YELLOW:
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) {
          synthKey('keydown', KEY.SHIFT, 'Shift', 'ShiftLeft');
        }
        break;

      case KEY.BLUE:
      case KEY.TOOLS:
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) {
          tapKey(KEY.TAB, 'Tab', 'Tab');
        }
        break;

      case KEY.CHANNEL_DOWN:
      case KEY.MEDIA_REWIND:
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) {
          synthKey('keydown', 65, 'a', 'KeyA');
        }
        break;

      case KEY.CHANNEL_UP:
      case KEY.MEDIA_FF:
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) {
          synthKey('keydown', 68, 'd', 'KeyD');
        }
        break;

      case KEY.MEDIA_PLAYPAUSE:
      case KEY.MEDIA_PLAY:
      case KEY.MEDIA_PAUSE:
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) {
          synthKey('keydown', KEY.SPACE, ' ', 'Space');
          global.setTimeout(function () { synthKey('keyup', KEY.SPACE, ' ', 'Space'); }, 250);
        }
        break;
      case KEY.MEDIA_STOP:
      case KEY.MENU:
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) { tapKey(KEY.ESCAPE, 'Escape', 'Escape'); }
        break;
      case KEY.BACK:
        event.preventDefault();
        event.stopPropagation();
        backDown(event);
        break;

      case KEY.EXIT:
        event.preventDefault();
        event.stopPropagation();
        exitApp();
        break;

      default:
        break;
    }
  }

  function handleKeyUp(event) {
    if (event.__maxdoomSynthetic) {
      return;
    }
    var code = event.keyCode || event.which || 0;
    last = { type: 'up', code: code, key: event.key || '', repeat: !!event.repeat };

    switch (code) {
      case KEY.UP:
      case KEY.DOWN:
      case KEY.LEFT:
      case KEY.RIGHT:
        var move = MOVEMENT[code];
        if (move) {
          synthKey('keyup', move.code, move.key, move.dom);
        }
        break;

      case KEY.MEDIA_PLAYPAUSE:
      case KEY.MEDIA_PLAY:
      case KEY.MEDIA_PAUSE:
        event.preventDefault();
        break;
      case KEY.ENTER:
        makeMouseEvent('mouseup', 0);
        break;

      case KEY.RED:
        event.preventDefault();
        event.stopPropagation();
        makeMouseEvent('mouseup', 0);
        break;

      case KEY.GREEN:
        event.preventDefault();
        event.stopPropagation();
        synthKey('keyup', KEY.SPACE, ' ', 'Space');
        break;

      case KEY.YELLOW:
        event.preventDefault();
        event.stopPropagation();
        synthKey('keyup', KEY.SHIFT, 'Shift', 'ShiftLeft');
        break;

      case KEY.CHANNEL_DOWN:
      case KEY.MEDIA_REWIND:
        event.preventDefault();
        event.stopPropagation();
        synthKey('keyup', 65, 'a', 'KeyA');
        break;

      case KEY.CHANNEL_UP:
      case KEY.MEDIA_FF:
        event.preventDefault();
        event.stopPropagation();
        synthKey('keyup', 68, 'd', 'KeyD');
        break;

      case KEY.BACK:
        event.preventDefault();
        event.stopPropagation();
        if (backTimer) {
          global.clearTimeout(backTimer);
          backTimer = null;
        }
        if (!backConsumed) {
          tapKey(KEY.ESCAPE, 'Escape', 'Escape');
        }
        backConsumed = false;
        break;

      default:
        break;
    }
  }

  function onBlur() {
    if (backTimer) {
      global.clearTimeout(backTimer);
      backTimer = null;
    }
    /* SDL unpresses its own keys on blur; release our supplemental keys. */
    var codes = [
      [87, 'w', 'KeyW'], [83, 's', 'KeyS'], [81, 'q', 'KeyQ'],
      [69, 'e', 'KeyE'], [65, 'a', 'KeyA'], [68, 'd', 'KeyD'],
      [KEY.SPACE, ' ', 'Space'], [KEY.SHIFT, 'Shift', 'ShiftLeft']
    ];
    for (var i = 0; i < codes.length; i += 1) {
      synthKey('keyup', codes[i][0], codes[i][1], codes[i][2]);
    }
    makeMouseEvent('mouseup', 0);
  }

  function pause() {
    if (helpIsVisible()) {
      hideHelp();
      return;
    }
    if (document.body && document.body.classList.contains('engine-ready')) {
      tapKey(KEY.ESCAPE, 'Escape', 'Escape');
    }
  }

  function setCanvas(element) {
    canvas = element;
  }

  document.addEventListener('keydown', handleKeyDown, true);
  document.addEventListener('keyup', handleKeyUp, true);
  global.addEventListener('blur', onBlur, false);
  document.addEventListener('DOMContentLoaded', function () {
    registerTizenKeys();
    setCanvas(document.getElementById('doom'));
  }, false);
  global.setTimeout(registerTizenKeys, 0);

  global.MaxDoomRemote = {
    KEY: KEY,
    setCanvas: setCanvas,
    pause: pause,
    exitApp: exitApp,
    registerTizenKeys: registerTizenKeys,
    get last() { return last; },
    get registered() { return registered; },
    get failed() { return failed; }
  };
})(window);
