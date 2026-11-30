import math
from typing import List, Tuple, Dict, Any

def haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """
    Calculate the great circle distance between two points on the earth in meters
    """
    R = 6371000.0  # Earth's radius in meters
    dLat = math.radians(lat2 - lat1)
    dLon = math.radians(lon2 - lon1)
    a = (math.sin(dLat / 2) * math.sin(dLat / 2) +
         math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) *
         math.sin(dLon / 2) * math.sin(dLon / 2))
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return R * c

def point_in_polygon(point: Tuple[float, float], polygon: List[Tuple[float, float]]) -> bool:
    """
    Ray-casting algorithm to test whether a point (lon, lat) is inside a polygon.
    GeoJSON coordinates: [longitude, latitude]
    """
    x, y = point  # x: longitude, y: latitude
    inside = False
    n = len(polygon)
    
    # If closed polygon, last point equals first point
    p1x, p1y = polygon[0]
    for i in range(1, n + 1):
        p2x, p2y = polygon[i % n]
        if min(p1y, p2y) < y <= max(p1y, p2y):
            if x <= max(p1x, p2x):
                if p1y != p2y:
                    xinters = (y - p1y) * (p2x - p1x) / (p2y - p1y) + p1x
                if p1x == p2x or x <= xinters:
                    inside = not inside
        p1x, p1y = p2x, p2y
        
    return inside

def lines_intersect(p1: Tuple[float, float], p2: Tuple[float, float], 
                    p3: Tuple[float, float], p4: Tuple[float, float]) -> bool:
    """Check if line segment p1-p2 intersects line segment p3-p4"""
    def ccw(A, B, C):
        return (C[1] - A[1]) * (B[0] - A[0]) > (B[1] - A[1]) * (C[0] - A[0])
    
    return (ccw(p1, p3, p4) != ccw(p2, p3, p4)) and (ccw(p1, p2, p3) != ccw(p1, p2, p4))

def validate_four_point_polygon(coords: List[List[float]]) -> Tuple[bool, str]:
    """
    Validate that the coordinate array represents a valid 4-point boundary.
    Format expected: 4 or 5 points (if closed): [[lon1, lat1], [lon2, lat2], [lon3, lat3], [lon4, lat4], [lon1, lat1]]
    """
    if len(coords) < 4:
        return False, "Hostel boundary must contain exactly 4 distinct points."
    
    # Take first 4 points
    pts = [(coords[i][0], coords[i][1]) for i in range(4)]
    
    # Check for duplicate points
    if len(set(pts)) < 4:
        return False, "Duplicate boundary coordinates detected. All 4 points must be distinct."
    
    # Check for self-intersecting polygon (edge 0-1 intersecting edge 2-3 or edge 1-2 intersecting edge 3-0)
    p0, p1, p2, p3 = pts[0], pts[1], pts[2], pts[3]
    if lines_intersect(p0, p1, p2, p3):
        return False, "Invalid polygon: boundary edges intersect. Please re-order points sequentially."
    if lines_intersect(p1, p2, p3, p0):
        return False, "Invalid polygon: boundary edges intersect. Please re-order points sequentially."
    
    # Calculate polygon area (Shoelace formula) to ensure non-degenerate polygon
    area = 0.5 * abs(p0[0]*(p1[1]-p3[1]) + p1[0]*(p2[1]-p0[1]) + p2[0]*(p3[1]-p1[1]) + p3[0]*(p0[1]-p2[1]))
    if area < 1e-10:
        return False, "Degenerate polygon: Area is virtually zero (points are collinear)."
        
    return True, "Valid 4-point geofence polygon."
