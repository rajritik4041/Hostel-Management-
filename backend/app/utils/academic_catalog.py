from typing import Dict, List, Optional

MCAET_COURSES: List[Dict[str, object]] = [
    {
        "code": "B.Tech",
        "name": "B.Tech",
        "years": ["1st Year", "2nd Year", "3rd Year", "4th Year"],
        "departments": [
            "Agricultural Engineering",
            "Computer Science & Engineering (CSE)",
            "Mechanical Engineering",
        ],
    },
    {
        "code": "M.Tech",
        "name": "M.Tech",
        "years": ["1st Year", "2nd Year"],
        "departments": [
            "Farm Machinery & Power Engineering (FMPE)",
            "Soil & Water Conservation Engineering (SWCE)",
            "Irrigation & Drainage Engineering (IDE)",
            "Processing & Food Engineering (PFE)",
            "Renewable Energy Engineering (REE)",
        ],
    },
    {
        "code": "Ph.D",
        "name": "Ph.D",
        "years": ["1st Year", "2nd Year", "3rd Year", "4th Year", "5th Year"],
        "departments": [
            "Farm Machinery & Power Engineering (FMPE)",
            "Soil & Water Conservation Engineering (SWCE)",
            "Irrigation & Drainage Engineering (IDE)",
            "Processing & Food Engineering (PFE)",
            "Renewable Energy Engineering (REE)",
        ],
    },
]

MCAET_DEPARTMENTS: List[str] = [
    "Agricultural Engineering",
    "Computer Science & Engineering (CSE)",
    "Mechanical Engineering",
    "Farm Machinery & Power Engineering (FMPE)",
    "Soil & Water Conservation Engineering (SWCE)",
    "Irrigation & Drainage Engineering (IDE)",
    "Processing & Food Engineering (PFE)",
    "Renewable Energy Engineering (REE)",
    "Basic Engineering & Applied Sciences",
]

ACADEMIC_YEARS: List[str] = ["1st Year", "2nd Year", "3rd Year", "4th Year", "5th Year"]

_YEAR_ALIASES: Dict[str, str] = {
    "1": "1st Year",
    "1st": "1st Year",
    "first": "1st Year",
    "first year": "1st Year",
    "1st year": "1st Year",
    "2": "2nd Year",
    "2nd": "2nd Year",
    "second": "2nd Year",
    "second year": "2nd Year",
    "2nd year": "2nd Year",
    "3": "3rd Year",
    "3rd": "3rd Year",
    "third": "3rd Year",
    "third year": "3rd Year",
    "3rd year": "3rd Year",
    "4": "4th Year",
    "4th": "4th Year",
    "fourth": "4th Year",
    "fourth year": "4th Year",
    "4th year": "4th Year",
    "5": "5th Year",
    "5th": "5th Year",
    "fifth": "5th Year",
    "fifth year": "5th Year",
    "5th year": "5th Year",
}


def normalize_academic_year(value: Optional[str]) -> Optional[str]:
    if not value or not value.strip():
        return None
    cleaned = value.strip().lower()
    return _YEAR_ALIASES.get(cleaned, value.strip())


def build_student_academic_query(
    course: Optional[str] = None,
    department: Optional[str] = None,
    academic_year: Optional[str] = None,
) -> dict:
    """Build MongoDB query clauses for course, department, and academic_year."""
    import re
    clauses: dict = {}
    if course and course.strip():
        clauses["course"] = {"$regex": f"^{re.escape(course.strip())}$", "$options": "i"}
    if department and department.strip():
        clauses["department"] = {"$regex": re.escape(department.strip()), "$options": "i"}
    if academic_year and academic_year.strip():
        norm = normalize_academic_year(academic_year)
        if norm:
            # Match normalized form (e.g. "1st Year") or raw form case-insensitively
            clauses["academic_year"] = {"$regex": f"^{re.escape(norm)}$", "$options": "i"}
    return clauses
