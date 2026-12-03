import React from 'react';
import Svg, { Path, Circle, Rect, Polyline, Line } from 'react-native-svg';
import { useTheme } from '../contexts/ThemeContext';

export type IconName =
  | 'back'
  | 'chevron-right'
  | 'search'
  | 'eye'
  | 'eye-off'
  | 'user'
  | 'users'
  | 'lock'
  | 'shield'
  | 'bell'
  | 'sun'
  | 'moon'
  | 'smartphone'
  | 'globe'
  | 'help'
  | 'mail'
  | 'alert'
  | 'check'
  | 'check-circle'
  | 'logout'
  | 'building'
  | 'bed'
  | 'qr'
  | 'camera'
  | 'map'
  | 'calendar'
  | 'credit-card'
  | 'file-text'
  | 'utensils'
  | 'settings'
  | 'plus'
  | 'refresh'
  | 'activity'
  | 'info'
  | 'home';

interface AppIconProps {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export const AppIcon: React.FC<AppIconProps> = ({
  name,
  size = 20,
  color,
  strokeWidth = 2,
}) => {
  const { colors } = useTheme();
  const resolvedColor = color || colors.textSecondary;
  const common = {
    stroke: resolvedColor,
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'back' && <Polyline points="15 18 9 12 15 6" {...common} />}
      {name === 'chevron-right' && <Polyline points="9 18 15 12 9 6" {...common} />}
      {name === 'search' && (
        <>
          <Circle cx="11" cy="11" r="7" {...common} />
          <Line x1="21" y1="21" x2="16.65" y2="16.65" {...common} />
        </>
      )}
      {name === 'eye' && (
        <>
          <Path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" {...common} />
          <Circle cx="12" cy="12" r="3" {...common} />
        </>
      )}
      {name === 'eye-off' && (
        <>
          <Path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" {...common} />
          <Line x1="1" y1="1" x2="23" y2="23" {...common} />
        </>
      )}
      {name === 'user' && (
        <>
          <Path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" {...common} />
          <Circle cx="12" cy="7" r="4" {...common} />
        </>
      )}
      {name === 'users' && (
        <>
          <Path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" {...common} />
          <Circle cx="9" cy="7" r="4" {...common} />
          <Path d="M23 21v-2a4 4 0 0 0-3-3.87" {...common} />
          <Path d="M16 3.13a4 4 0 0 1 0 7.75" {...common} />
        </>
      )}
      {name === 'lock' && (
        <>
          <Rect x="3" y="11" width="18" height="11" rx="2" ry="2" {...common} />
          <Path d="M7 11V7a5 5 0 0 1 10 0v4" {...common} />
        </>
      )}
      {name === 'shield' && (
        <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" {...common} />
      )}
      {name === 'bell' && (
        <>
          <Path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" {...common} />
          <Path d="M13.73 21a2 2 0 0 1-3.46 0" {...common} />
        </>
      )}
      {name === 'sun' && (
        <>
          <Circle cx="12" cy="12" r="5" {...common} />
          <Line x1="12" y1="1" x2="12" y2="3" {...common} />
          <Line x1="12" y1="21" x2="12" y2="23" {...common} />
          <Line x1="4.22" y1="4.22" x2="5.64" y2="5.64" {...common} />
          <Line x1="18.36" y1="18.36" x2="19.78" y2="19.78" {...common} />
          <Line x1="1" y1="12" x2="3" y2="12" {...common} />
          <Line x1="21" y1="12" x2="23" y2="12" {...common} />
          <Line x1="4.22" y1="19.78" x2="5.64" y2="18.36" {...common} />
          <Line x1="18.36" y1="5.64" x2="19.78" y2="4.22" {...common} />
        </>
      )}
      {name === 'moon' && (
        <Path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" {...common} />
      )}
      {name === 'smartphone' && (
        <>
          <Rect x="5" y="2" width="14" height="20" rx="2" ry="2" {...common} />
          <Line x1="12" y1="18" x2="12.01" y2="18" {...common} />
        </>
      )}
      {name === 'globe' && (
        <>
          <Circle cx="12" cy="12" r="10" {...common} />
          <Line x1="2" y1="12" x2="22" y2="12" {...common} />
          <Path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" {...common} />
        </>
      )}
      {name === 'help' && (
        <>
          <Circle cx="12" cy="12" r="10" {...common} />
          <Path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" {...common} />
          <Line x1="12" y1="17" x2="12.01" y2="17" {...common} />
        </>
      )}
      {name === 'mail' && (
        <>
          <Path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" {...common} />
          <Polyline points="22,6 12,13 2,6" {...common} />
        </>
      )}
      {name === 'alert' && (
        <>
          <Circle cx="12" cy="12" r="10" {...common} />
          <Line x1="12" y1="8" x2="12" y2="12" {...common} />
          <Line x1="12" y1="16" x2="12.01" y2="16" {...common} />
        </>
      )}
      {name === 'check' && <Polyline points="20 6 9 17 4 12" {...common} />}
      {name === 'check-circle' && (
        <>
          <Path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" {...common} />
          <Polyline points="22 4 12 14.01 9 11.01" {...common} />
        </>
      )}
      {name === 'logout' && (
        <>
          <Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" {...common} />
          <Polyline points="16 17 21 12 16 7" {...common} />
          <Line x1="21" y1="12" x2="9" y2="12" {...common} />
        </>
      )}
      {name === 'building' && (
        <>
          <Rect x="4" y="2" width="16" height="20" rx="2" ry="2" {...common} />
          <Line x1="9" y1="6" x2="9.01" y2="6" {...common} />
          <Line x1="15" y1="6" x2="15.01" y2="6" {...common} />
          <Line x1="9" y1="10" x2="9.01" y2="10" {...common} />
          <Line x1="15" y1="10" x2="15.01" y2="10" {...common} />
          <Line x1="9" y1="14" x2="9.01" y2="14" {...common} />
          <Line x1="15" y1="14" x2="15.01" y2="14" {...common} />
          <Path d="M9 22v-4h6v4" {...common} />
        </>
      )}
      {name === 'bed' && (
        <>
          <Path d="M2 4v16" {...common} />
          <Path d="M2 8h18a2 2 0 0 1 2 2v10" {...common} />
          <Path d="M2 17h20" {...common} />
          <Path d="M6 8v9" {...common} />
        </>
      )}
      {name === 'qr' && (
        <>
          <Rect x="3" y="3" width="7" height="7" {...common} />
          <Rect x="14" y="3" width="7" height="7" {...common} />
          <Rect x="3" y="14" width="7" height="7" {...common} />
          <Line x1="14" y1="14" x2="14.01" y2="14" {...common} />
          <Line x1="18" y1="14" x2="21" y2="14" {...common} />
          <Line x1="14" y1="18" x2="14" y2="21" {...common} />
          <Line x1="18" y1="18" x2="21" y2="21" {...common} />
        </>
      )}
      {name === 'camera' && (
        <>
          <Path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" {...common} />
          <Circle cx="12" cy="13" r="4" {...common} />
        </>
      )}
      {name === 'map' && (
        <>
          <Path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" {...common} />
          <Circle cx="12" cy="10" r="3" {...common} />
        </>
      )}
      {name === 'calendar' && (
        <>
          <Rect x="3" y="4" width="18" height="18" rx="2" ry="2" {...common} />
          <Line x1="16" y1="2" x2="16" y2="6" {...common} />
          <Line x1="8" y1="2" x2="8" y2="6" {...common} />
          <Line x1="3" y1="10" x2="21" y2="10" {...common} />
        </>
      )}
      {name === 'credit-card' && (
        <>
          <Rect x="1" y="4" width="22" height="16" rx="2" ry="2" {...common} />
          <Line x1="1" y1="10" x2="23" y2="10" {...common} />
        </>
      )}
      {name === 'file-text' && (
        <>
          <Path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" {...common} />
          <Polyline points="14 2 14 8 20 8" {...common} />
          <Line x1="16" y1="13" x2="8" y2="13" {...common} />
          <Line x1="16" y1="17" x2="8" y2="17" {...common} />
        </>
      )}
      {name === 'utensils' && (
        <>
          <Path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" {...common} />
          <Path d="M7 2v20" {...common} />
          <Path d="M21 15V2v0a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" {...common} />
        </>
      )}
      {name === 'settings' && (
        <>
          <Circle cx="12" cy="12" r="3" {...common} />
          <Path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" {...common} />
        </>
      )}
      {name === 'plus' && (
        <>
          <Line x1="12" y1="5" x2="12" y2="19" {...common} />
          <Line x1="5" y1="12" x2="19" y2="12" {...common} />
        </>
      )}
      {name === 'refresh' && (
        <>
          <Polyline points="23 4 23 10 17 10" {...common} />
          <Path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" {...common} />
        </>
      )}
      {name === 'activity' && <Polyline points="22 12 18 12 15 21 9 3 6 12 2 12" {...common} />}
      {name === 'info' && (
        <>
          <Circle cx="12" cy="12" r="10" {...common} />
          <Line x1="12" y1="16" x2="12" y2="12" {...common} />
          <Line x1="12" y1="8" x2="12.01" y2="8" {...common} />
        </>
      )}
      {name === 'home' && (
        <>
          <Path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" {...common} />
          <Polyline points="9 22 9 12 15 12 15 22" {...common} />
        </>
      )}
    </Svg>
  );
};
