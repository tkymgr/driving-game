"""Convert the OpenStreetMap Overpass JSON extract for Minamino to the game's map data."""

import json
import math
from pathlib import Path
import sys



WEST, SOUTH, EAST, NORTH = 139.3770, 35.5625, 139.4882, 35.6530
ORIGIN_LON, ORIGIN_LAT = 139.4326, 35.60775
SOURCE = 'https://overpass-api.de/api/interpreter'
TILE = 500
ROAD_WIDTH = {
    'primary': 12, 'secondary': 10, 'tertiary': 8, 'unclassified': 6.5,
    'residential': 6, 'living_street': 5, 'service': 4,
    'primary_link': 7, 'secondary_link': 6, 'tertiary_link': 5,
}
METRES_LONGITUDE = 111320 * math.cos(math.radians(ORIGIN_LAT))


def project(lon, lat):
    # North is +Z and west is +X.
    return round((ORIGIN_LON - lon) * METRES_LONGITUDE, 2), round((lat - ORIGIN_LAT) * 111132, 2)


MIN_X = MIN_Z = -5000
MAX_X = MAX_Z = 5000


def clip_segment(start, end):
    """Keep only the part of the segment inside the playable rectangle."""
    first, last = 0, 1
    for a, b, low, high in zip(start, end, (MIN_X, MIN_Z), (MAX_X, MAX_Z)):
        if a == b:
            if not low <= a <= high:
                return None
            continue
        enter, leave = sorted(((low - a) / (b - a), (high - a) / (b - a)))
        first, last = max(first, enter), min(last, leave)
        if first >= last:
            return None
    return tuple(tuple(round(a + (b - a) * t, 2) for a, b in zip(start, end)) for t in (first, last))


def clipped_paths(points):
    path = []
    for start, end in zip(points, points[1:]):
        segment = clip_segment(start, end)
        if not segment:
            if len(path) > 1:
                yield path
            path = []
            continue
        a, b = segment
        if path and a != path[-1]:
            if len(path) > 1:
                yield path
            path = []
        if not path:
            path.append(a)
        if b != path[-1]:
            path.append(b)
    if len(path) > 1:
        yield path


def building_box(points, tags):
    start, end = max(zip(points, points[1:]), key=lambda edge: math.dist(*edge))
    angle = math.atan2(end[1] - start[1], end[0] - start[0])
    c, s = math.cos(angle), math.sin(angle)
    u, v = zip(*((c * x + s * z, -s * x + c * z) for x, z in points))
    w, d = max(u) - min(u), max(v) - min(v)
    if min(w, d) < 3 or max(w, d) > 90:
        return None
    mid_u, mid_v = (max(u) + min(u)) / 2, (max(v) + min(v)) / 2
    x, z = c * mid_u - s * mid_v, s * mid_u + c * mid_v
    radius = math.hypot(w, d) / 2
    if not (MIN_X + radius < x < MAX_X - radius and MIN_Z + radius < z < MAX_Z - radius):
        return None
    try:
        height = max(3, min(30, float(tags.get('building:levels', '2')) * 2.8))
    except ValueError:
        height = 5.6
    return [round(value, 2) for value in (x, z, w * .9, d * .9, height, math.degrees(-angle))]


def tile_key(x, z):
    return tuple(max(-10, min(9, math.floor(v / TILE))) for v in (x, z))


def split_road(path):
    # Each segment has one owner. Bound its reach beyond the owner for prefetch.
    key, part = None, []
    for a, b in zip(path, path[1:]):
        count = math.ceil(math.dist(a, b) / 100)
        start = a
        for i in range(1, count + 1):
            end = tuple(round(u + (v-u)*i/count, 2) for u, v in zip(a, b))
            owner = tile_key((start[0]+end[0])/2, (start[1]+end[1])/2)
            if key != owner:
                if part:
                    yield key, part
                key, part = owner, [start]
            part.append(end)
            start = end
    if part:
        yield key, part


def write(file, data):
    file.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')


def main():
    bbox = f'({SOUTH},{WEST},{NORTH},{EAST})'
    query = f'[out:json][timeout:150];(way[highway~"^({"|".join(ROAD_WIDTH)})$"]{bbox};way[building]{bbox};);out geom qt;'
    if len(sys.argv) == 1:
        print(query)
        return
    source = json.loads(Path(sys.argv[1]).read_text())
    if source.get('remark') or not source['elements']:
        raise ValueError('Incomplete Overpass extract')
    meta = dict(attribution='© OpenStreetMap contributors', license='ODbL 1.0',
                licenseUrl='https://opendatacommons.org/licenses/odbl/1-0/',
                source=SOURCE, query=query, retrieved=source['osm3s']['timestamp_osm_base'],
                bounds=[MIN_X, MIN_Z, MAX_X, MAX_Z])
    tiles = {(x,z): dict(roads=[], buildings=[]) for x in range(-10,10) for z in range(-10,10)}
    # Only the central road network and footprints are needed to plan starts, flags and traffic.
    core = dict(meta, roads=[], buildings=[], tileSize=TILE)
    for way in source['elements']:
        tags = way['tags']
        highway = tags.get('highway')
        points = [project(node['lon'],node['lat']) for node in way['geometry']]
        if (highway in ROAD_WIDTH and tags.get('access') not in ('private','no')
                and tags.get('motor_vehicle') not in ('private','no')
                and tags.get('motorcar') not in ('private','no')
                and tags.get('service') not in ('driveway','parking_aisle') and tags.get('tunnel') != 'yes'):
            for path in clipped_paths(points):
                road = dict(name=tags.get('name',''), width=ROAD_WIDTH[highway])
                for key, part in split_road(path):
                    tiles[key]['roads'].append(dict(road, points=part))
                if any(-1100 < x < 1700 and -1100 < z < 1100 for x,z in path):
                    core['roads'].append(dict(road,points=path))
        if tags.get('building') not in (None,'no','roof') and len(points)>=4 and points[0]==points[-1]:
            box = building_box(points,tags)
            if box:
                tiles[tile_key(*box[:2])]['buildings'].append(box)
                if -1200 < box[0] < 1800 and abs(box[1]) < 1200:
                    core['buildings'].append(box)
    output = Path(__file__).resolve().parents[1] / 'public/maps'
    (output/'tiles').mkdir(exist_ok=True,parents=True)
    for (x,z), data in tiles.items():
        write(output/'tiles'/f'{x}_{z}.json', data)
    write(output/'minamino.json',core)
    print(len(tiles), 'tiles', sum(len(t['buildings']) for t in tiles.values()), 'buildings')


if __name__ == '__main__':
    main()
