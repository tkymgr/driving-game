import { FLAG_COUNT, ROLLOVER_LIMIT, type ChallengeState } from '../game/challenge';
import type { DriveState } from '../physics/scene';
import { centerMap, drawFlags } from './map';
import { element } from './dom';

const root = element('.playground');

export function showChallenge(next: ChallengeState) {
  drawFlags(next.flags);
  element('.challenge-counts span:first-child b').textContent =
    `${next.flags.filter((flag) => flag.collected).length} / ${FLAG_COUNT}`;
  element('.challenge-counts span:last-child b').textContent = `${next.rollovers} / ${ROLLOVER_LIMIT}`;
}

export function showDrive(state: DriveState, challenge: ChallengeState, impact: boolean) {
  const speed = Math.round(Math.abs(state.speed));
  root.dataset.speed = String(speed);
  root.dataset.hits = String(state.hits);
  element('.speed strong').textContent = String(speed).padStart(2, '0');
  element('.bottom-line b').textContent = String(state.hits);
  centerMap(state.position);
  const { position, heading } = state;
  let target: { distance: number; angle: number } | undefined;
  for (const flag of challenge.flags) {
    if (flag.collected) continue;
    const x = flag.x - position.x,
      z = flag.z - position.z,
      distance = Math.hypot(x, z);
    if (!target || distance < target.distance)
      target = { distance, angle: ((heading - Math.atan2(x, z)) * 180) / Math.PI };
  }
  const message = challenge.recovering
    ? 'ころんだ！ くるまを もどすよ'
    : state.airborne
      ? 'ふわっ！ ジャンプ！'
      : impact
        ? 'ドーン！'
        : '';
  element('.challenge-message').hidden = !message;
  element('.challenge-message').textContent = message;
  element('.flag-hint').hidden = !target || !!message;
  if (target) {
    element<SVGSVGElement>('.flag-hint svg').style.transform = `rotate(${target.angle}deg)`;
    element('.flag-hint span').textContent = `はたまで ${Math.round(target.distance)} m`;
  }
}
