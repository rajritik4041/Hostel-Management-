export const MCAET_COURSES = ['B.Tech', 'M.Tech', 'Ph.D'] as const;

export const MCAET_DEPARTMENTS_BY_COURSE: Record<string, string[]> = {
  'B.Tech': [
    'Agricultural Engineering',
    'Computer Science & Engineering (CSE)',
    'Mechanical Engineering',
  ],
  'M.Tech': [
    'Farm Machinery & Power Engineering (FMPE)',
    'Soil & Water Conservation Engineering (SWCE)',
    'Irrigation & Drainage Engineering (IDE)',
    'Processing & Food Engineering (PFE)',
    'Renewable Energy Engineering (REE)',
  ],
  'Ph.D': [
    'Farm Machinery & Power Engineering (FMPE)',
    'Soil & Water Conservation Engineering (SWCE)',
    'Irrigation & Drainage Engineering (IDE)',
    'Processing & Food Engineering (PFE)',
    'Renewable Energy Engineering (REE)',
  ],
};

export const MCAET_YEARS_BY_COURSE: Record<string, string[]> = {
  'B.Tech': ['1st Year', '2nd Year', '3rd Year', '4th Year'],
  'M.Tech': ['1st Year', '2nd Year'],
  'Ph.D': ['1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'],
};

export const ACADEMIC_YEAR_FILTERS = ['1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'] as const;
