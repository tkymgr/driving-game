import type { Road } from '../game/minamino-map';
import type { Flag } from '../game/challenge';
import { element } from './dom';

const map = element<SVGSVGElement>('.map-card svg');
const car = element('circle', map);

export function drawRoads(roads: Road[]) {
  const main: string[] = [],
    local: string[] = [];
  for (const road of roads) {
    const target = road.width >= 8 ? main : local;
    target.push('M' + road.points.map(([x, z]) => [-x, -z].join(',')).join('L'));
  }
  element('.local', map).setAttribute('d', local.join(''));
  element('.main', map).setAttribute('d', main.join(''));
}

export function drawFlags(flags: Flag[]) {
  element('.flags', map).replaceChildren(
    ...flags
      .filter((flag) => !flag.collected)
      .map((flag) => {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('transform', `translate(${-flag.x},${-flag.z})`);
        path.setAttribute('d', 'M-5 10v-24h19l-4 7 4 7H-5');
        path.setAttribute('fill', '#ffbd57');
        path.setAttribute('stroke', '#624822');
        path.setAttribute('stroke-width', '3');
        return path;
      }),
  );
}

export function centerMap({ x, z }: { x: number; z: number }) {
  map.setAttribute('viewBox', [-x - 145, -z - 145, 290, 290].join(' '));
  car.setAttribute('cx', String(-x));
  car.setAttribute('cy', String(-z));
}
