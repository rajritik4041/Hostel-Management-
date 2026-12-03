import React, { useMemo } from 'react';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useTheme } from '../contexts/ThemeContext';

// Screens
import { SplashScreen } from '../screens/SplashScreen';
import { OnboardingScreen } from '../screens/OnboardingScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { RegisterScreen } from '../screens/RegisterScreen';
import { VerifyOtpScreen } from '../screens/VerifyOtpScreen';
import { ForgotPasswordScreen } from '../screens/ForgotPasswordScreen';

// Dashboards
import { StudentDashboardScreen } from '../screens/StudentDashboardScreen';
import { WardenDashboardScreen } from '../screens/WardenDashboardScreen';
import { SuperAdminDashboardScreen } from '../screens/SuperAdminDashboardScreen';
import { AssistantDashboardScreen } from '../screens/AssistantDashboardScreen';
import { ProfessorDashboardScreen } from '../screens/ProfessorDashboardScreen';
import { MessInspectorDashboardScreen } from '../screens/MessInspectorDashboardScreen';
import { WardenMessDashboardScreen } from '../screens/WardenMessDashboardScreen';
import { StudentMyMessScreen } from '../screens/StudentMyMessScreen';

// Features
import { HostelListScreen } from '../screens/HostelListScreen';
import { RoomManagementScreen } from '../screens/RoomManagementScreen';
import { HostelBoundaryMapScreen } from '../screens/HostelBoundaryMapScreen';
import { AttendanceQRGeneratorScreen } from '../screens/AttendanceQRGeneratorScreen';
import { AttendanceScannerScreen } from '../screens/AttendanceScannerScreen';
import { AttendanceHistoryScreen } from '../screens/AttendanceHistoryScreen';
import { FaceEnrollmentScreen } from '../screens/FaceEnrollmentScreen';
import { FinesScreen } from '../screens/FinesScreen';
import { RazorpayCheckoutScreen } from '../screens/RazorpayCheckoutScreen';
import { ComplaintsScreen } from '../screens/ComplaintsScreen';
import { LeaveManagementScreen } from '../screens/LeaveManagementScreen';
import { MessMenuScreen } from '../screens/MessMenuScreen';
import { NotificationCenterScreen } from '../screens/NotificationCenterScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { StaffManagementScreen } from '../screens/StaffManagementScreen';
import { StudentManagementScreen } from '../screens/StudentManagementScreen';
import { FaceChangeApprovalsScreen } from '../screens/FaceChangeApprovalsScreen';
import { AttendanceScheduleScreen } from '../screens/AttendanceScheduleScreen';
import { PaymentDashboardScreen } from '../screens/PaymentDashboardScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();

export const RootNavigator: React.FC = () => {
  const { colors, isDark } = useTheme();

  const navTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      dark: isDark,
      colors: {
        ...base.colors,
        primary: colors.accent,
        background: colors.background,
        card: colors.card,
        text: colors.text,
        border: colors.border,
        notification: colors.error,
      },
    };
  }, [colors, isDark]);

  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator
        initialRouteName="Splash"
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        {/* Auth Flow */}
        <Stack.Screen name="Splash" component={SplashScreen} />
        <Stack.Screen name="Onboarding" component={OnboardingScreen} />
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="Register" component={RegisterScreen} />
        <Stack.Screen name="VerifyOtp" component={VerifyOtpScreen} />
        <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />

        {/* Dashboards */}
        <Stack.Screen name="StudentDashboard" component={StudentDashboardScreen} />
        <Stack.Screen name="WardenDashboard" component={WardenDashboardScreen} />
        <Stack.Screen name="SuperAdminDashboard" component={SuperAdminDashboardScreen} />
        <Stack.Screen name="AssistantDashboard" component={AssistantDashboardScreen} />
        <Stack.Screen name="ProfessorDashboard" component={ProfessorDashboardScreen} />
        <Stack.Screen name="MessInspectorDashboard" component={MessInspectorDashboardScreen} />

        {/* Hostel & Room Operations */}
        <Stack.Screen name="HostelList" component={HostelListScreen} />
        <Stack.Screen name="RoomList" component={RoomManagementScreen} />
        <Stack.Screen name="HostelBoundaryMap" component={HostelBoundaryMapScreen} />

        {/* Attendance & Biometrics */}
        <Stack.Screen name="AttendanceQRGenerator" component={AttendanceQRGeneratorScreen} />
        <Stack.Screen name="AttendanceScanner" component={AttendanceScannerScreen} />
        <Stack.Screen name="AttendanceHistory" component={AttendanceHistoryScreen} />
        <Stack.Screen name="FaceEnrollment" component={FaceEnrollmentScreen} />

        {/* Services & Payments */}
        <Stack.Screen name="FinesList" component={FinesScreen} />
        <Stack.Screen name="RazorpayCheckout" component={RazorpayCheckoutScreen} />
        <Stack.Screen name="ComplaintsList" component={ComplaintsScreen} />
        <Stack.Screen name="LeaveList" component={LeaveManagementScreen} />
        <Stack.Screen name="MessMenu" component={MessMenuScreen} />
        <Stack.Screen name="StudentMyMess" component={StudentMyMessScreen} />
        <Stack.Screen name="WardenMessDashboard" component={WardenMessDashboardScreen} />
        <Stack.Screen name="NotificationCenter" component={NotificationCenterScreen} />
        <Stack.Screen name="Profile" component={ProfileScreen} />
        <Stack.Screen name="Settings" component={SettingsScreen} />

        {/* Admin & Staff Operations */}
        <Stack.Screen name="StaffManagement" component={StaffManagementScreen} />
        <Stack.Screen name="StudentManagement" component={StudentManagementScreen} />
        <Stack.Screen name="AttendanceSchedule" component={AttendanceScheduleScreen} />
        <Stack.Screen name="PaymentDashboard" component={PaymentDashboardScreen} />
        <Stack.Screen name="FaceChangeApprovals" component={FaceChangeApprovalsScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
};
