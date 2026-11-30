"""Tests for build_roads.py.

Run:  python -I -B supabase/seed/manyata/test_build_roads.py
(-B: no __pycache__ next to the seed files.)
"""
import importlib.util
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location('build_roads', os.path.join(HERE, 'build_roads.py'))
br = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(br)


def circle(cx, cy, r, n):
    pts = [[cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n)] for i in range(n)]
    return pts + [pts[0]]


def test_a_roundabout_survives_simplification():
    # Review I1: a closed way (first point == last) collapsed to [a, a] and was then dropped as too short,
    # so Manyata's three roundabouts never reached the database.
    loop = circle(100, 100, 15, 20)
    s = br.simplify(loop, 1.0)
    assert s[0] == s[-1], s
    assert len(s) >= 5, s
    assert br.length(s) > 0.9 * br.length(loop), (br.length(s), br.length(loop))


def test_a_small_closed_loop_keeps_its_shape():
    s = br.simplify([[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], 1.0)
    assert s == [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], s


def test_an_open_line_still_simplifies():
    assert br.simplify([[0, 0], [5, 0.2], [10, 0]], 1.0) == [[0, 0], [10, 0]]
    assert br.simplify([[0, 0], [5, 3], [10, 0]], 1.0) == [[0, 0], [5, 3], [10, 0]]


def test_clipping_keeps_a_loop_inside_the_site_closed():
    loop = circle(50, 50, 10, 16)
    pieces = br.clip_line(loop, 100, 100)
    assert len(pieces) == 1 and pieces[0][0] == pieces[0][-1], pieces


if __name__ == '__main__':
    tests = [v for k, v in sorted(globals().items()) if k.startswith('test_') and callable(v)]
    failed = 0
    for t in tests:
        try:
            t()
            print('ok  ', t.__name__)
        except AssertionError as e:
            failed += 1
            print('FAIL', t.__name__, '-', e)
    print(f'{len(tests) - failed}/{len(tests)} passed')
    raise SystemExit(1 if failed else 0)
