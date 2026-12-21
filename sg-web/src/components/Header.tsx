import React from 'react';

interface HeaderProps {
  onToggleSidebar?: () => void;
  sidebarCollapsed?: boolean;
  showSidebarToggle?: boolean;
}

/** Legacy standalone Header removed — navigation now lives exclusively in AppShell. */
export const Header: React.FC<HeaderProps> = () => null;
