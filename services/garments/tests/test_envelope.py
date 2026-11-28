"""Sprint 3.7: the shirt-hem envelope (sizes.ExactEnvelope) is exact and repeatable: pants with the same geometry above
the cut line give the same distances and normals, whatever their legs, vertex order or face order."""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

import numpy as np
import trimesh

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sizes import ExactEnvelope, closest_on_triangles  # noqa: E402


def tube(radius: float = 0.18, bottom: float = 0.55, top: float = 1.0, sides: int = 64, rings: int = 46) -> tuple[np.ndarray, np.ndarray]:
    """An open vertical tube (a stand-in for a pants outer layer) with outward-facing triangles."""
    angle = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    heights = np.linspace(bottom, top, rings)
    vertices = np.array([[radius * np.sin(a), y, radius * np.cos(a)] for y in heights for a in angle])
    faces = []
    for r in range(rings - 1):
        for s in range(sides):
            a, b, c, d = r * sides + s, r * sides + (s + 1) % sides, (r + 1) * sides + s, (r + 1) * sides + (s + 1) % sides
            faces += [[a, b, c], [b, d, c]]
    faces = np.array(faces)
    normals = trimesh.Trimesh(vertices, faces, process=False).face_normals
    centres = vertices[faces].mean(axis=1)
    if np.einsum("ij,ij->i", normals, centres * [1, 0, 1]).mean() < 0:
        faces = faces[:, ::-1]
    return vertices, faces


class ClosestPointTests(unittest.TestCase):
    def test_matches_trimesh_on_random_points(self) -> None:
        rng = np.random.default_rng(3)
        triangles = rng.normal(size=(400, 3, 3))
        points = rng.normal(size=(400, 3)) * 2
        ours = closest_on_triangles(points, triangles[:, 0], triangles[:, 1], triangles[:, 2])
        reference = trimesh.triangles.closest_point(triangles, points)
        np.testing.assert_allclose(ours, reference, atol=1e-9)


class ExactEnvelopeTests(unittest.TestCase):
    def setUp(self) -> None:
        self.vertices, self.faces = tube()
        rng = np.random.default_rng(5)
        angle, height = rng.uniform(0, 2 * np.pi, 2000), rng.uniform(0.80, 0.98, 2000)
        radius = rng.uniform(0.15, 0.22, 2000)
        self.points = np.column_stack([radius * np.sin(angle), height, radius * np.cos(angle)])

    def test_distance_is_exact_and_signed(self) -> None:
        signed, normals, _ = ExactEnvelope([(self.vertices, self.faces)], 0.75).query(self.points)
        radius = np.hypot(self.points[:, 0], self.points[:, 2])
        # the 64-gon's flat faces sit inside the circle by at most r (1 - cos(pi / 64)) = 0.2 mm
        np.testing.assert_allclose(signed, radius - 0.18, atol=2.5e-4)
        self.assertTrue(np.all(np.abs(normals[:, 1]) < 1e-9), "the tube's outward normals are horizontal")

    def test_same_geometry_above_the_cut_gives_the_same_envelope(self) -> None:
        reference = ExactEnvelope([(self.vertices, self.faces)], 0.75).query(self.points)
        # different "legs": every vertex below 0.70 m moved, then the vertex and face order shuffled
        rng = np.random.default_rng(11)
        legs = self.vertices.copy()
        low = legs[:, 1] < 0.70
        legs[low, 0] *= 1.3
        legs[low, 1] -= rng.uniform(0, 0.02, low.sum())
        order = rng.permutation(len(legs))
        moved = np.empty_like(legs)
        moved[order] = legs
        faces = order[self.faces][rng.permutation(len(self.faces))]
        faces = np.roll(faces, rng.integers(0, 3), axis=1)  # same winding, another starting corner
        other = ExactEnvelope([(moved, faces)], 0.75).query(self.points)
        self.assertTrue(np.array_equal(reference[0], other[0]), "distances differ")
        self.assertTrue(np.array_equal(reference[1], other[1]), "normals differ")

    def test_a_query_below_the_region_raises(self) -> None:
        envelope = ExactEnvelope([(self.vertices, self.faces)], 0.80)
        with self.assertRaises(ValueError):
            envelope.query(np.array([[0.0, 0.81, 0.2]]))

    def test_points_above_a_garment_top_are_not_judged(self) -> None:
        signed, _, _ = ExactEnvelope([(self.vertices, self.faces)], 0.75).query(np.array([[0.0, 1.05, 0.1]]))
        self.assertEqual(signed[0], np.inf)


class MeasuredNeedTests(unittest.TestCase):
    def test_the_push_is_the_measured_distance_to_clearance(self) -> None:
        """Points inside a tube of radius 0.18 m need (0.18 + required - r) along the radial direction, whatever the
        nearest face's normal says; points already clear need nothing."""
        from fit_sizes import _measured_need

        vertices, faces = tube(sides=256)
        envelope = ExactEnvelope([(vertices, faces)], 0.75)
        angle = np.linspace(0.1, 6.0, 50)
        radius = np.linspace(0.12, 0.21, 50)
        points = np.column_stack([radius * np.sin(angle), np.full(50, 0.9), radius * np.cos(angle)])
        direction = np.column_stack([np.sin(angle), np.zeros(50), np.cos(angle)])
        required = 0.005
        signed, _, _ = envelope.query(points)
        need = _measured_need(envelope, points, direction, signed < required, required)
        np.testing.assert_allclose(need, np.clip(0.18 + required - radius, 0, None), atol=1e-4)
        after, _, _ = envelope.query(points + direction * need[:, None])
        self.assertTrue(np.all(after >= required - 1e-9))


if __name__ == "__main__":
    unittest.main()
