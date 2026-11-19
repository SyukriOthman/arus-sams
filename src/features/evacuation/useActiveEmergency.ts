import { useEffect, useState } from 'react';
import { fetchActiveEmergency, onEvacuationGenerated, subscribeEvacuationOrders } from './api';

/**
 * Port of the emergency-status effect in PWA Sidebar.jsx (Sarawak_Refactoring):
 * true while the school has evacuation orders that are pending or in progress.
 * Refreshes on Realtime changes to evacuation_orders and when this app generates a plan.
 */
export function useActiveEmergency(schoolId: string | null): boolean {
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!schoolId) return;
    let ignore = false;
    const refresh = () => {
      fetchActiveEmergency(schoolId).then((isActive) => {
        if (!ignore) setActive(isActive);
      });
    };
    refresh();
    const offLocal = onEvacuationGenerated(refresh);
    const offRealtime = subscribeEvacuationOrders(schoolId, 'emergency-status', refresh);
    return () => {
      ignore = true;
      offLocal();
      offRealtime();
    };
  }, [schoolId]);

  return active;
}
