import React from 'react';
import { Slot } from 'expo-router';
import { AppShell } from '../../components/AppShell';

export default function TrainingLayout() {
  return (
    <AppShell>
      <Slot />
    </AppShell>
  );
}
