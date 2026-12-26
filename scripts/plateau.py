"""Convert PLATEAU CityGML LOD1 solids to the game's oriented collision boxes."""
from collections import Counter
import math
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET

import numpy as np
from shapely import LineString, MultiPoint, STRtree

# G-Space Center dataset IDs and number of intersecting third-level mesh files.
SOURCES = {
    '13201-hachioji-shi-2025': 22,
    '13209-machida-shi-2025': 58,
    '13212-hino-shi-2025': 15,
    '13224-tama-shi-2025': 34,
    '13225-inagi-shi-2025': 18,
    '14130-kawasaki-shi-2022': 22,
    '14150-sagamihara-shi-2024': 14,
}


def in_bounds(mesh, bbox):
    # Japanese third-level mesh codes use 30" latitude and 45" longitude.
    west, south, east, north = bbox
    lat = int(mesh[:2])*80 + int(mesh[4])*10 + int(mesh[6])
    lon = (100+int(mesh[2:4]))*80 + int(mesh[5])*10 + int(mesh[7])
    return int(south*120) <= lat <= int(north*120) and int(west*80) <= lon <= int(east*80)


def source_files(folder, dataset, expected, bbox):
    code = dataset[:5]
    archives = list(folder.glob(code + '_*citygml*.zip'))
    if len(archives) > 1:
        raise ValueError(f'{dataset}: provide only one CityGML archive')
    if archives:
        with ZipFile(archives[0]) as archive:
            names = sorted(name for name in archive.namelist()
                           if Path(name).match('????????_bldg_*.gml')
                           and in_bounds(Path(name).name[:8], bbox))
            if len(names) != expected:
                raise ValueError(f'{dataset}: expected {expected} meshes, found {len(names)}')
            for name in names:
                with archive.open(name) as stream:
                    yield stream
    else:
        files = sorted(file for file in folder.glob(code + '_????????_bldg_*.gml')
                       if in_bounds(file.name[6:14], bbox))
        if len(files) != expected:
            raise ValueError(f'{dataset}: expected {expected} meshes, found {len(files)}')
        yield from files


def solids(path, code):
    for _, element in ET.iterparse(path):
        if not element.tag.endswith('}cityObjectMember'):
            continue
        building = element.find('{*}Building')
        # Tokyo distributes whole meshes across municipal archives, including neighbors.
        if building is not None and (not code.startswith('13') or
                                     building.findtext('.//{*}city', code) == code):
            points = set()
            heights = []
            for ring in building.iterfind('.//{*}lod1Solid//{*}posList'):
                values = iter(map(float, ring.text.split()))
                for lat, lon, y in zip(values, values, values, strict=True):
                    points.add((lon, lat))
                    heights.append(y)
            if points:
                measured = building.findtext('{*}measuredHeight')
                height = float(measured or 0)
                yield points, height if height > 0 else max(heights) - min(heights)
        element.clear()


def fit_box(points, height, roads, bounds):
    # GEOS can raise floating-point flags on parallel edges even for a valid result.
    with np.errstate(invalid='ignore', divide='ignore'):
        rectangle = MultiPoint(sorted(points)).minimum_rotated_rectangle
    if rectangle.geom_type != 'Polygon' or not math.isfinite(height) or height <= 0:
        return
    a, b, c = list(rectangle.exterior.coords)[:3]
    if not all(math.isfinite(v) for point in (a,b,c) for v in point):
        return
    width, depth = math.dist(a, b), math.dist(b, c)
    x, z = rectangle.centroid.coords[0]
    radius = math.hypot(width, depth) / 2
    left, bottom, right, top = bounds
    # Keep the full collider within the map and within the 110 m stream guard.
    if radius > 100 or not (left+radius < x < right-radius and bottom+radius < z < top-radius):
        return
    yaw = -math.degrees(math.atan2(b[1]-a[1], b[0]-a[0]))
    # OSM road widths are approximate. Keep the curb and travel lanes clear.
    for scale in (1, .9, .8, .7, .6):
        if min(width, depth) * scale < 3:
            return
        box = [round(v, 2) for v in (x, z, width*scale, depth*scale, height, yaw)]
        angle = math.radians(box[5])
        co, si = math.cos(angle), math.sin(angle)
        corners = [(box[0]+co*u+si*v, box[1]-si*u+co*v)
                   for u in (-box[2]/2, box[2]/2) for v in (-box[3]/2, box[3]/2)]
        if not roads.query(MultiPoint(corners).convex_hull, predicate='intersects').size:
            return box


def replace_buildings(folder, core, tiles, project, tile_key, bbox):
    roads = STRtree([LineString(r['points']).buffer(r['width']/2+.5)
                     for tile in tiles.values() for r in tile['roads']])
    for tile in tiles.values():
        tile['buildings'] = []
    core['buildings'] = []
    counts = Counter()
    seen = set()
    for dataset, expected in SOURCES.items():
        for file in source_files(folder, dataset, expected, bbox):
            for points, height in solids(file, dataset[:5]):
                box = fit_box([project(*point) for point in points], height, roads, core['bounds'])
                if box and tuple(box) not in seen:
                    seen.add(tuple(box))
                    x, z = box[:2]
                    tiles[tile_key(x,z)]['buildings'].append(box)
                    if -1200 < x < 1800 and abs(z) < 1200:
                        core['buildings'].append(box)
                    counts[dataset] += 1
        if not counts[dataset]:
            raise ValueError(f'{dataset}: no usable buildings')
        print(dataset, counts[dataset], flush=True)
    core['buildingSource'] = dict(attribution='国土交通省 Project PLATEAU 3D都市モデルを加工',
                                  url='https://www.mlit.go.jp/plateau/site-policy/',
                                  datasets=dict(counts))
