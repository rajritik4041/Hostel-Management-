export type UserRole = 'super_admin' | 'warden' | 'assistant_warden' | 'mess_inspector' | 'student' | 'professor';

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  staff_id?: string | null;
  student_id?: string | null;
  hostel_id?: string | null;
  assigned_hostels?: string[];
  room_number?: string | null;
  bed_number?: string | null;
  registration_number?: string | null;
  employee_id?: string | null;
  phone_number?: string | null;
  profile_photo_url?: string | null;
  face_reference_photos?: string[];
  biometric_consent?: boolean;
  approval_status?: 'pending_approval' | 'approved' | 'rejected';
  has_password?: boolean;
  permissions?: string[];
}

export interface Hostel {
  id: string;
  hostel_id: string;
  name: string;
  code: string;
  type: string;
  address: string;
  location: { latitude: number; longitude: number };
  total_floors: number;
  total_rooms: number;
  total_capacity: number;
  occupied_beds: number;
  available_beds: number;
  warden_id?: string | null;
  assistant_warden_ids: string[];
  status: 'active' | 'inactive';
  has_geofence: boolean;
}

export interface InventoryItem {
  id: string;
  room_id: string;
  hostel_id: string;
  item_name: string;
  quantity: number;
  condition: 'Good' | 'Damaged' | 'Missing' | 'Under Maintenance';
  remarks?: string;
  date_added: string;
  last_inspection_date?: string;
  updated_by?: string;
}

export interface Room {
  id: string;
  room_number: string;
  hostel_id: string;
  floor: number;
  capacity: number;
  occupied_beds: number;
  available_beds: number;
  assigned_students: string[];
  status: 'available' | 'full' | 'maintenance';
  inventory: InventoryItem[];
}

export interface GeofencePoint {
  point_number: number;
  latitude: number;
  longitude: number;
}

export interface AttendanceSession {
  id: string;
  hostel_id: string;
  session_name: string;
  date: string;
  start_time: string;
  end_time: string;
  late_time?: string;
  is_active: boolean;
  mode: 'check-in' | 'check-out';
  total_present: number;
  total_absent: number;
  total_late: number;
  created_at: string;
}

export interface QRTokenResponse {
  token: string;
  session_id: string;
  hostel_id: string;
  expires_at: string;
  expires_in_seconds: number;
}

export interface AttendanceRecord {
  id: string;
  student_id: string;
  student_name?: string;
  registration_number?: string;
  hostel_id: string;
  session_id: string;
  attendance_date: string;
  status: 'present' | 'late' | 'absent' | 'pending_verification' | 'rejected' | 'excused' | 'manually_corrected';
  marked_at: string;
  location_verified: boolean;
  qr_verified: boolean;
  identity_method: string;
  verification_flags: string[];
}

export interface Fine {
  id: string;
  student_id: string;
  student_name?: string;
  hostel_id: string;
  room_number?: string;
  category: string;
  description: string;
  amount: number;
  issued_by: string;
  issue_date: string;
  due_date: string;
  status: 'Pending' | 'Partially Paid' | 'Paid' | 'Cancelled' | 'Under Review';
  paid_at?: string;
}

export interface Complaint {
  id: string;
  student_id: string;
  student_name?: string;
  hostel_id: string;
  room_number?: string;
  category: string;
  title: string;
  description: string;
  photo_url?: string;
  status: 'Submitted' | 'In Progress' | 'Resolved' | 'Rejected';
  assigned_to?: string;
  resolution_notes?: string;
  created_at: string;
}

export interface LeaveRequest {
  id: string;
  student_id: string;
  student_name?: string;
  hostel_id: string;
  room_number?: string;
  leave_type: string;
  reason: string;
  departure_date: string;
  expected_return_date: string;
  parent_contact: string;
  status: 'Submitted' | 'Approved' | 'Rejected' | 'Clarification Needed';
  review_remarks?: string;
  created_at: string;
}

export interface MessMenu {
  id: string;
  hostel_id: string;
  week_start_date: string;
  menu: Array<{
    day: string;
    breakfast: { items: string[]; timings: string };
    lunch: { items: string[]; timings: string };
    dinner: { items: string[]; timings: string };
    special_item?: string | null;
  }>;
  updated_at: string;
  updated_by?: string;
}

export interface Notice {
  id: string;
  hostel_id?: string | null;
  title: string;
  content: string;
  category: string;
  is_pinned: boolean;
  author_name: string;
  author_role: string;
  created_at: string;
}

export interface AppNotification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
}

// Navigation Param Lists
export type RootStackParamList = {
  Splash: undefined;
  Onboarding: undefined;
  Login: { portal?: 'student' | 'warden' | 'admin' } | undefined;
  Register: { email?: string };
  VerifyOtp: { email: string; purpose: 'registration' | 'password_reset' };
  ForgotPassword: undefined;
  
  // Dashboards
  StudentDashboard: undefined;
  WardenDashboard: undefined;
  SuperAdminDashboard: undefined;
  AssistantDashboard: undefined;
  ProfessorDashboard: undefined;
  MessInspectorDashboard: undefined;
  
  // Functional screens
  HostelList: undefined;
  HostelDetail: { hostelId: string };
  RoomList: { hostelId?: string };
  RoomDetail: { roomId: string };
  HostelBoundaryMap: { hostelId: string };
  
  // Attendance
  AttendanceQRGenerator: { sessionId: string; hostelId: string };
  AttendanceScanner: { hostelId: string };
  AttendanceHistory: { studentId?: string; hostelId?: string };
  AttendanceSchedule: { hostelId?: string };
  FaceEnrollment: undefined;
  
  // Admin & Staff Management
  StaffManagement: undefined;
  StudentManagement: { hostelId?: string };
  PaymentDashboard: { hostelId?: string };
  FaceChangeApprovals: undefined;
  
  // Student Services
  FinesList: undefined;
  RazorpayCheckout: { fineId?: string; messBillId?: string; amount: number; title: string };
  ComplaintsList: undefined;
  CreateComplaint: undefined;
  LeaveList: undefined;
  CreateLeave: undefined;
  MessMenu: { hostelId?: string };
  StudentMyMess: undefined;
  WardenMessDashboard: { hostelId?: string };
  NotificationCenter: undefined;
  Profile: undefined;
  Settings: undefined;
};
