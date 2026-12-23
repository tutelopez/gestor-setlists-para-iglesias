import React from 'react';
import { CloudOff } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function OfflineBar({ children }: { children: React.ReactNode }) {
  const { offline } = useApp();
  if (!offline) return null;
  return (
    <div className="offline-bar no-print" role="status">
      <CloudOff size={20} aria-hidden="true" />
      <span>
        <strong>Sin conexión.</strong> {children}
      </span>
    </div>
  );
}
