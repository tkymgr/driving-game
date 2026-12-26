import { watchUpdates } from './update';
import { version } from '../package.json';
import { TRAFFIC_OPTIONS, loadTraffic, saveTraffic } from './game/traffic-settings';
import { CAR_OPTIONS, loadCar, saveCar } from './game/car-settings';
import { Controls, KEY_ACTIONS } from './game/controls';
import { DriveAudio } from './game/audio';
import {
  ACCIDENT_OPTIONS,
  loadAccidentChance,
  saveAccidentChance,
  type ChallengeState,
} from './game/challenge';
import { loadMinaminoMap, mapDataUrl } from './game/minamino-map';
import { loadSpeedLimit, saveSpeedLimit, SPEED_OPTIONS } from './game/speed-settings';
import { createDriveScene, type DriveState } from './physics/scene';
import './style.css';
import { driveFromSlide, steeringFromSlide } from './game/steering';
import { bindJoyPad } from './ui/joypad';
import { showDrive, showChallenge } from './ui/hud';
import { drawRoads } from './ui/map';
import { element, radioGroup } from './ui/dom';

const root = element('.playground');
const canvas = element<HTMLCanvasElement>('.world');
const previewArea = element('.preview-area');
const startButton = element<HTMLButtonElement>('.start-button');
const lifetime = new AbortController();
const { signal } = lifetime;
const controls = new Controls(),
  audio = new DriveAudio();
let scene: Awaited<ReturnType<typeof createDriveScene>> | undefined;
let updates: ReturnType<typeof watchUpdates> | undefined,
  updateTimer = 0,
  updateCheckTimer = 0,
  impactTimer = 0;
let updateReady = false,
  updating = false,
  updateFailed = false;
let loading = true,
  error = '',
  started = false,
  paused = false,
  muted = false,
  impact = false,
  settingsOpen = false;
let selectedCar = loadCar(),
  trafficCount = loadTraffic(),
  speedLimit = loadSpeedLimit(),
  accidentChance = loadAccidentChance();
let challenge: ChallengeState = { flags: [], rollovers: 0, result: 'playing', recovering: false };
let state: DriveState = {
  speed: 0,
  hits: 0,
  airborne: false,
  upsideDown: false,
  heading: 0,
  position: { x: 0, y: 0, z: 0 },
};
let mapStatus: 'ready' | 'loading' | 'offline' = 'loading';
const finished = () => challenge.result !== 'playing';
const showcase = () => !started || paused || finished();
const preparing = () => loading || (!started && mapStatus === 'loading');
const sceneActive = () => !showcase() && !document.hidden;
const canDrive = () => sceneActive() && mapStatus === 'ready' && !challenge.recovering;

function renderMenu() {
  const done = finished(),
    show = showcase(),
    busy = preparing();
  root.hidden = false;
  root.classList.toggle('showcase', show);
  root.classList.toggle('settings-open', settingsOpen);
  root.dataset.ready = String(!busy && !error);
  root.dataset.paused = String(paused);
  root.dataset.result = challenge.result;
  canvas.ariaLabel = show ? 'えらんだくるまの展示' : 'えらんだくるまで、家や車にぶつかって遊べる3Dの街';
  previewArea.hidden = !show;
  element('.menu').hidden = show;
  element('.game-version').hidden = started;
  element('.driving-hud').inert = !canDrive();
  element('.map-loading').hidden = show || mapStatus === 'ready';
  element('.map-loading span').textContent =
    mapStatus === 'offline' ? 'ちずが よめないよ。ネットに つないでね' : 'ちずを よみこみちゅう…';
  element('.start-shade').hidden = !show && !error;
  element('.welcome').classList.toggle('pause-card', started);
  const title = element('#welcome-title');
  title.classList.toggle('car-title', !settingsOpen && !done);
  const clear = challenge.result === 'clear';
  title.textContent = settingsOpen
    ? 'せってい'
    : done
      ? clear
        ? 'クリア！'
        : 'ゲームオーバー'
      : started
        ? 'ひとやすみ。'
        : 'どれに のる？';
  element('.settings-groups').hidden = element('.settings-back').hidden = !settingsOpen;
  element('.car-choices').hidden = settingsOpen || done || !!error;
  element('.instructions').hidden = settingsOpen || (started && !done);
  element('.instructions').textContent = done
    ? clear
      ? '3つの はたを ぜんぶ みつけたね！'
      : 'くるまが 3かい ころんだよ。'
    : 'まちに ある 3つの はたを みつけよう！';
  element('.load-error').hidden = !error;
  element('.load-error').textContent = error;
  startButton.hidden = settingsOpen;
  startButton.disabled = !error && (busy || updating);
  element('span', startButton).textContent = error
    ? 'もういちど よみこむ'
    : done
      ? 'もういちど あそぶ'
      : busy
        ? 'くるまを じゅんびちゅう…'
        : started
          ? 'あそびに もどる'
          : 'さあ、はしろう！';
  element('svg', startButton).toggleAttribute('hidden', !!error || busy || done);
  element('.pause-actions').hidden = !paused || settingsOpen || done;
  element('#sound').textContent = muted ? 'おとを だす' : 'おとを けす';
  element('.map-source').hidden = settingsOpen;
  element('.game-update').hidden = settingsOpen || !(updateReady || updating);
  element('.game-update span').textContent = updateFailed ? 'もういちど ためしてね' : 'あたらしい バージョン';
  const update = element<HTMLButtonElement>('.game-update button');
  update.disabled = updating;
  update.textContent = updating ? 'こうしんちゅう…' : 'アップデートする';
}

function renderDrive() {
  showDrive(state, challenge, impact);
}

function unlock() {
  audio.enabled = !muted;
  void audio.unlock().catch(() => {
    muted = true;
    audio.enabled = false;
    renderMenu();
  });
}
const wheel = element<SVGSVGElement>('.steer-pad .steering-thumb svg');
const steeringPad = bindJoyPad(
  element('.steer-pad'),
  element('.steer-pad .steering-thumb'),
  ({ x, radius }) => {
    const steer = steeringFromSlide(x, radius);
    wheel.style.transform = `rotate(${-steer * 70}deg)`;
    controls.setAnalogSteering(steer);
  },
  unlock,
  signal,
);
const drivePad = bindJoyPad(
  element('.drive-pad'),
  element('.drive-pad .steering-thumb'),
  ({ y, radius }) => {
    controls.setAnalogDrive(driveFromSlide(y, radius));
  },
  unlock,
  signal,
);

function clearInput() {
  steeringPad.reset();
  drivePad.reset();
  controls.clear();
}
function syncScene() {
  const active = sceneActive();
  scene?.pause(!active);
  audio.update(active ? state.speed : 0, active);
  renderMenu();
}
function start() {
  if (updating || preparing() || error) return;
  unlock();
  started = true;
  paused = false;
  syncScene();
}
function pause() {
  checkUpdate();
  paused = true;
  clearInput();
  syncScene();
}
function closeSettings() {
  settingsOpen = false;
  renderMenu();
  element('#settings').focus();
}
function resetCar() {
  clearInput();
  scene?.resetCar();
}
function retry() {
  if (updating) return;
  clearInput();
  scene?.resetRound();
  start();
}
function reportChallenge(next: ChallengeState) {
  const previous = challenge;
  challenge = next;
  if ((next.recovering && !previous.recovering) || finished()) clearInput();
  if (finished() && next.result !== previous.result) syncScene();
  showChallenge(next);
  renderDrive();
  renderMenu();
}

const speedRadio = radioGroup(
  'speed-limit',
  SPEED_OPTIONS.map(({ label, limit }) => ({ label, value: limit, detail: limit + ' km/h' })),
  speedLimit,
  setSpeed,
);
radioGroup(
  'accident-chance',
  ACCIDENT_OPTIONS.map(({ label, chance }) => ({ label, value: chance, detail: Math.round(chance * 100) + '%' })),
  accidentChance,
  (value) => {
    accidentChance = value;
    saveAccidentChance(value);
  },
);
radioGroup(
  'traffic-count',
  TRAFFIC_OPTIONS.map(({ label, count }) => ({ label, value: count, detail: count + ' だい' })),
  trafficCount,
  (value) => {
    trafficCount = value;
    saveTraffic(value);
    scene?.setTraffic(value);
  },
);
const dots = SPEED_OPTIONS.map(() => element('.speed-dots').appendChild(document.createElement('i')));
function renderSpeed() {
  speedRadio(speedLimit);
  element('.speed-cycle').ariaLabel = `最高速度 ${speedLimit} km/h。押して切り替え`;
  element('.limit').textContent = String(speedLimit);
  dots.forEach((dot, i) => dot.classList.toggle('lit', SPEED_OPTIONS[i].limit <= speedLimit));
}
function setSpeed(value: typeof speedLimit) {
  speedLimit = value;
  saveSpeedLimit(value);
  renderSpeed();
}
for (const car of CAR_OPTIONS) {
  const button = document.createElement('button');
  button.textContent = car.label;
  button.ariaPressed = String(selectedCar === car.id);
  button.onclick = () => {
    selectedCar = car.id;
    scene?.selectCar(selectedCar);
    saveCar(selectedCar);
    for (const choice of document.querySelectorAll<HTMLButtonElement>('.car-choices button'))
      choice.ariaPressed = String(choice === button);
  };
  element('.car-choices').append(button);
}
// A second finger must be able to pause or cycle speed while the first holds a pad.
function touchButton(selector: string, action: () => void) {
  const button = element(selector);
  button.onclick = action;
  button.ontouchend = (event) => {
    event.preventDefault();
    if (
      Array.from(event.changedTouches).some(
        (t) => document.elementFromPoint(t.clientX, t.clientY)?.closest('button') === button,
      )
    )
      action();
  };
}
touchButton('.tool', pause);
touchButton('.speed-cycle', () => {
  const index = SPEED_OPTIONS.findIndex((option) => option.limit === speedLimit);
  setSpeed(SPEED_OPTIONS[(index + 1) % SPEED_OPTIONS.length].limit);
});
element('.game-version').textContent = 'ver' + version.replace(/^(\d+\.\d+)\.0$/, '$1');
element<HTMLAnchorElement>('.map-source [download]').href = mapDataUrl;
element('.map-loading button').onclick = resetCar;
element('#reset').onclick = resetCar;
element('#retry').onclick = retry;
element('#sound').onclick = () => {
  muted = !muted;
  unlock();
  renderMenu();
};
element('#settings').onclick = () => {
  settingsOpen = true;
  renderMenu();
  element('#speed-limit input:checked').focus();
};
element('.settings-back').onclick = closeSettings;
element('.game-update button').onclick = applyUpdate;
startButton.onclick = () => (error ? reload() : finished() ? retry() : start());

function checkUpdate() {
  if (!document.hidden && navigator.onLine) updates?.check();
}
function applyUpdate() {
  if (!updates || updating || !showcase()) return;
  if (paused && !window.confirm('いまの ゲームを おわって アップデートする？')) return;
  updating = true;
  renderMenu();
  const failed = () => {
    clearTimeout(updateTimer);
    updates?.cancel();
    updating = false;
    updateFailed = true;
    renderMenu();
  };
  updateTimer = window.setTimeout(failed, 15000);
  try {
    if (!updates.apply()) failed();
  } catch {
    failed();
  }
}
function keydown(event: KeyboardEvent) {
  if (settingsOpen) {
    if (event.code === 'Escape' && !event.repeat) closeSettings();
    return;
  }
  if (
    event.target instanceof HTMLButtonElement &&
    !event.target.classList.contains('joypad') &&
    (event.code === 'Space' || event.code === 'Enter')
  )
    return;
  if (event.code === 'Escape' && paused && !event.repeat) {
    start();
    return;
  }
  if (event.code === 'KeyR' && !event.repeat && started && !finished()) {
    resetCar();
    return;
  }
  const action = KEY_ACTIONS[event.code];
  if (!action) return;
  event.preventDefault();
  if (canDrive()) {
    unlock();
    controls.press('key:' + event.code, action);
  }
}
function keyup(event: KeyboardEvent) {
  controls.release('key:' + event.code);
}
function visibility() {
  if (document.hidden) clearInput();
  else checkUpdate();
  syncScene();
}
function reload() {
  window.location.reload();
}
async function init() {
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    const workers = navigator.serviceWorker;
    void workers
      .register(new URL('sw.js', document.baseURI), { updateViaCache: 'none' })
      .then((registration) => {
        if (signal.aborted) return;
        updates = watchUpdates(
          workers,
          registration,
          (value) => {
            updateReady = value;
            renderMenu();
          },
          reload,
        );
        window.addEventListener('online', checkUpdate, { signal });
        updateCheckTimer = window.setInterval(checkUpdate, 60 * 60 * 1000);
      })
      .catch((error) => console.warn('オフライン用データを準備できませんでした。', error));
  }
  document.title = 'おうちのくるま｜ドライブひろば';
  window.addEventListener('keydown', keydown, { signal });
  window.addEventListener('keyup', keyup, { signal });
  window.addEventListener('blur', clearInput, { signal });
  document.addEventListener('visibilitychange', visibility, { signal });
  try {
    const map = await loadMinaminoMap();
    if (signal.aborted) return;
    const result = await createDriveScene(
      canvas,
      previewArea,
      map,
      () => controls.read(),
      () => speedLimit,
      (value) => {
        if (signal.aborted) return;
        state = value;
        renderDrive();
        audio.update(value.speed, canDrive());
      },
      (strength) => {
        if (signal.aborted) return;
        audio.impact(strength);
        impact = true;
        renderDrive();
        clearTimeout(impactTimer);
        impactTimer = window.setTimeout(() => {
          impact = false;
          renderDrive();
        }, 800);
      },
      {
        trafficCount,
        reportMap: (next, status) => {
          drawRoads(next);
          mapStatus = status;
          if (status !== 'ready') clearInput();
          renderMenu();
        },
        readAccidentChance: () => accidentChance,
        report: reportChallenge,
      },
    );
    if (signal.aborted) {
      result.dispose();
      return;
    }
    scene = result;
    scene.selectCar(selectedCar);
    loading = false;
    renderMenu();
    if (import.meta.env.DEV) Object.assign(window, { __drive: { inspect: () => scene?.inspect() } });
  } catch (e) {
    if (!signal.aborted) {
      error = e instanceof Error ? e.message : 'ひろばを準備できませんでした。';
      loading = false;
      renderMenu();
    }
  }
}

renderSpeed();
renderMenu();
renderDrive();
void init();
if (import.meta.hot)
  import.meta.hot.dispose(() => {
    lifetime.abort();
    clearInput();
    updates?.dispose();
    clearInterval(updateCheckTimer);
    clearTimeout(updateTimer);
    clearTimeout(impactTimer);
    scene?.dispose();
    audio.dispose();
    Reflect.deleteProperty(window, '__drive');
  });
