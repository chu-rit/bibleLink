const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');

const requirePolyfillPath = path.join(__dirname, '..', 'node_modules', 'metro-runtime', 'src', 'polyfills', 'require.js');
const orientationPath = path.join(__dirname, '..', 'utils', 'orientation.js');
const requirePolyfillSource = fs.readFileSync(requirePolyfillPath, 'utf8');

const transformedOrientation = babel.transformSync(fs.readFileSync(orientationPath, 'utf8'), {
  babelrc: false,
  configFile: false,
  plugins: ['@babel/plugin-transform-modules-commonjs'],
}).code;

// 실제 Metro require 폴리필 위에서 utils/orientation.js 를 실행하는 하네스.
// 네이티브 모듈 부재 시 폴리필이 ErrorUtils.reportFatalError 를 호출하는지 그대로 관측한다.
function createHarness({ platform, available, isPad = false }) {
  const fatalErrors = [];
  const locks = [];
  let orientationLoadCount = 0;
  let checks = 0;
  let current = 0;

  const ctx = vm.createContext({
    __DEV__: false,
    __METRO_GLOBAL_PREFIX__: '',
    ErrorUtils: { reportFatalError: (error) => fatalErrors.push(error) },
    console,
  });
  vm.runInContext('globalThis.global = globalThis', ctx);
  vm.runInContext(requirePolyfillSource, ctx);

  ctx.__d(
    (global, require, importDefault, importAll, module, exports) => {
      orientationLoadCount++;
      if (!available) {
        throw new Error("Cannot find native module 'ExpoScreenOrientation'");
      }
      module.exports = {
        OrientationLock: { ALL: 0, LANDSCAPE: 3, PORTRAIT_UP: 1 },
        lockAsync: async (target) => {
          locks.push(target);
          current = target;
        },
        getOrientationLockAsync: async () => current,
      };
    },
    1,
    {}
  );

  const mockedRequire = (name) => {
    if (name === 'react-native') return { Platform: { OS: platform, isPad } };
    if (name === 'expo') {
      return {
        requireOptionalNativeModule: (moduleName) => {
          assert.equal(moduleName, 'ExpoScreenOrientation');
          checks++;
          return available ? {} : null;
        },
      };
    }
    if (name === 'expo-screen-orientation') return ctx.__r(1);
    throw new Error(`unexpected require: ${name}`);
  };

  const moduleObj = { exports: {} };
  const factory = vm.runInContext(
    `(function (module, exports, require) {\n${transformedOrientation}\n})`,
    ctx
  );
  factory(moduleObj, moduleObj.exports, mockedRequire);

  return {
    api: moduleObj.exports,
    fatalErrors,
    locks,
    get orientationLoadCount() {
      return orientationLoadCount;
    },
    get checks() {
      return checks;
    },
  };
}

test('ios missing native module: no fatal report, module never loaded', async () => {
  const h = createHarness({ platform: 'ios', available: false });
  assert.equal(h.api.getScreenOrientation(), null);
  assert.equal(await h.api.lockOrientation('PORTRAIT'), false);
  assert.equal(h.fatalErrors.length, 0);
  assert.equal(h.orientationLoadCount, 0);
  assert.deepEqual(h.locks, []);
});

test('android missing native module: no fatal report, module never loaded', async () => {
  const h = createHarness({ platform: 'android', available: false });
  assert.equal(h.api.getScreenOrientation(), null);
  assert.equal(await h.api.lockOrientation('PORTRAIT'), false);
  assert.equal(h.fatalErrors.length, 0);
  assert.equal(h.orientationLoadCount, 0);
  assert.deepEqual(h.locks, []);
});

test('ios available: lock requests apply in order', async () => {
  const h = createHarness({ platform: 'ios', available: true });
  assert.equal(await h.api.lockOrientation('PORTRAIT'), true);
  assert.equal(await h.api.lockOrientation('LANDSCAPE'), true);
  assert.deepEqual(h.locks, [1, 3]);
  assert.equal(h.fatalErrors.length, 0);
});

test('web: native lookup skipped, module still usable', async () => {
  const h = createHarness({ platform: 'web', available: true });
  assert.equal(h.checks, 0);
  assert.equal(await h.api.lockOrientation('PORTRAIT'), true);
  assert.equal(await h.api.lockOrientation('LANDSCAPE'), true);
  assert.equal(h.checks, 0);
  assert.deepEqual(h.locks, [1, 3]);
  assert.equal(h.fatalErrors.length, 0);
});

test('queue keeps last-request-wins behavior', async () => {
  const h = createHarness({ platform: 'ios', available: true });
  const p1 = h.api.lockOrientation('PORTRAIT');
  const p2 = h.api.lockOrientation('LANDSCAPE');
  const results = await Promise.all([p1, p2]);
  assert.deepEqual(results, [false, true]);
  assert.deepEqual(h.locks, [3]);
  assert.equal(h.fatalErrors.length, 0);
});

test('ipad available: orientation lock is never narrowed, always ALL', async () => {
  const h = createHarness({ platform: 'ios', available: true, isPad: true });
  assert.equal(h.api.followsSystemOrientation, true);
  assert.equal(await h.api.lockOrientation('PORTRAIT'), true);
  assert.equal(await h.api.lockOrientation('LANDSCAPE'), true);
  assert.deepEqual(h.locks, [0, 0]);
  assert.equal(h.fatalErrors.length, 0);
});

test('ipad missing native module: no fatal report, module never loaded', async () => {
  const h = createHarness({ platform: 'ios', available: false, isPad: true });
  assert.equal(await h.api.lockOrientation('PORTRAIT'), false);
  assert.equal(h.fatalErrors.length, 0);
  assert.equal(h.orientationLoadCount, 0);
  assert.deepEqual(h.locks, []);
});

test('ipad layout readiness accepts any window geometry', () => {
  const h = createHarness({ platform: 'ios', available: true, isPad: true });
  const ready = h.api.isLayoutReadyForOrientation;
  assert.equal(ready(600, 900, 'LANDSCAPE'), true);
  assert.equal(ready(900, 600, 'LANDSCAPE'), true);
  assert.equal(ready(700, 700, 'LANDSCAPE'), true);
  assert.equal(ready(900, 600, 'PORTRAIT'), true);
  assert.equal(ready(0, 600, 'LANDSCAPE'), false);
  assert.equal(ready(600, 0, 'LANDSCAPE'), false);
});

test('iphone layout readiness still requires matching aspect', () => {
  const h = createHarness({ platform: 'ios', available: true, isPad: false });
  const ready = h.api.isLayoutReadyForOrientation;
  assert.equal(h.api.followsSystemOrientation, false);
  assert.equal(ready(600, 900, 'LANDSCAPE'), false);
  assert.equal(ready(900, 600, 'LANDSCAPE'), true);
  assert.equal(ready(900, 600, 'PORTRAIT'), false);
  assert.equal(ready(600, 900, 'PORTRAIT'), true);
});

test('android with isPad=true still locks and does not follow system orientation', async () => {
  const h = createHarness({ platform: 'android', available: true, isPad: true });
  assert.equal(h.api.followsSystemOrientation, false);
  assert.equal(await h.api.lockOrientation('PORTRAIT'), true);
  assert.equal(await h.api.lockOrientation('LANDSCAPE'), true);
  assert.deepEqual(h.locks, [1, 3]);
  assert.equal(h.fatalErrors.length, 0);
});
