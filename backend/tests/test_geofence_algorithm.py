import pytest
from backend.app.utils.geo import (
    point_in_polygon,
    validate_four_point_polygon,
    haversine_distance
)

def test_valid_four_point_polygon():
    # Square around (28.545, 77.192)
    coords = [
        [77.1910, 28.5460], # Top-Left
        [77.1930, 28.5460], # Top-Right
        [77.1930, 28.5440], # Bottom-Right
        [77.1910, 28.5440], # Bottom-Left
        [77.1910, 28.5460]  # Closed
    ]
    is_valid, msg = validate_four_point_polygon(coords[:-1])
    assert is_valid is True
    assert "Valid 4-point" in msg

def test_duplicate_points_rejection():
    coords = [
        [77.1910, 28.5460],
        [77.1910, 28.5460], # Duplicate point
        [77.1930, 28.5440],
        [77.1910, 28.5440]
    ]
    is_valid, msg = validate_four_point_polygon(coords)
    assert is_valid is False
    assert "Duplicate boundary coordinates" in msg

def test_self_intersecting_polygon_rejection():
    # Hourglass shape: (0,0) -> (1,1) -> (1,0) -> (0,1) crosses itself!
    coords = [
        [77.1910, 28.5440],
        [77.1930, 28.5460],
        [77.1930, 28.5440],
        [77.1910, 28.5460]
    ]
    is_valid, msg = validate_four_point_polygon(coords)
    assert is_valid is False
    assert "edges intersect" in msg

def test_point_in_polygon_inside_and_outside():
    # Polygon boundary: [lon, lat]
    polygon = [
        [77.1910, 28.5460],
        [77.1930, 28.5460],
        [77.1930, 28.5440],
        [77.1910, 28.5440],
        [77.1910, 28.5460]
    ]

    # Center point inside
    inside_point = (77.1920, 28.5450)
    assert point_in_polygon(inside_point, polygon) is True

    # Point clearly outside (far east)
    outside_point = (77.2000, 28.5450)
    assert point_in_polygon(outside_point, polygon) is False

    # Point north of boundary
    outside_north = (77.1920, 28.5500)
    assert point_in_polygon(outside_north, polygon) is False

def test_haversine_distance():
    # Distance between two nearby coordinates in meters
    lat1, lon1 = 28.5450, 77.1920
    lat2, lon2 = 28.5460, 77.1920
    dist = haversine_distance(lat1, lon1, lat2, lon2)
    # 0.001 deg latitude is approximately 111 meters
    assert 100.0 < dist < 120.0


def test_campus_four_point_polygon_inside_and_outside():
    # [lon, lat] order for GeoJSON polygon
    campus_polygon = [
        [82.490667, 26.458975],  # Point 1
        [82.492441, 26.461180],  # Point 2
        [82.494937, 26.459680],  # Point 3
        [82.492701, 26.457395],  # Point 4
        [82.490667, 26.458975],  # Closed
    ]
    is_valid, msg = validate_four_point_polygon(campus_polygon)
    assert is_valid is True, msg

    # Supplied Google Maps coordinate inside polygon
    assert point_in_polygon((82.491383, 26.459157), campus_polygon) is True
    # Coordinate outside polygon
    assert point_in_polygon((82.510000, 26.470000), campus_polygon) is False
