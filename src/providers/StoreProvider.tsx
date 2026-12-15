'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { DeliveryZone, StoreSettings } from '@/lib/types';

interface StoreState {
  settings: StoreSettings | null;
  zones: DeliveryZone[];
  reload: () => Promise<void>;
}

const StoreContext = createContext<StoreState>({ settings: null, zones: [], reload: async () => {} });

/** Public store info (address, hours, delivery zones) loaded once per session. */
export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [zones, setZones] = useState<DeliveryZone[]>([]);

  const reload = useCallback(async () => {
    const [s, z] = await Promise.all([
      supabase.from('store_settings').select('*').eq('id', 1).single(),
      supabase.from('delivery_zones').select('*').eq('is_active', true).order('sort_order'),
    ]);
    if (s.data) setSettings(s.data as StoreSettings);
    if (z.data) setZones(z.data as DeliveryZone[]);
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  return <StoreContext.Provider value={{ settings, zones, reload }}>{children}</StoreContext.Provider>;
}

export const useStore = () => useContext(StoreContext);
