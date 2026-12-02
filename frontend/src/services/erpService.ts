import type { IErpService } from '@shared/index';
import { MockErpService } from '@/mocks/mockErpService';

declare global {
  interface Window {
    /**
     * Future Phase E1 Electron preload contextBridge API.
     * Absent in Phase F0–F7 frontend mock mode.
     */
    electronErp?: IErpService;
  }
}

function resolveErpService(): IErpService {
  if (typeof window !== 'undefined' && window.electronErp) {
    return window.electronErp;
  }
  return new MockErpService();
}

export const erpService: IErpService = resolveErpService();
