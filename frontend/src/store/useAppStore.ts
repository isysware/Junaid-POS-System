import { create } from 'zustand';
import type {
  AuthSession,
  CompanyProfileInput,
  LanguageSettingsInput,
  LoginInput,
  NavGroupId,
  UnitSettings,
  UnitSettingsInput,
  WorkspaceSettings,
} from '@shared/index';
import { erpService } from '@/services/erpService';
import { applyDocumentLanguage } from '@/lib/i18n';
import { checkLocalFontAvailability, type FontAvailabilityReport } from '@/lib/fonts';
import { createRequestId } from '@/lib/utils';

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'error';
}

interface AppState {
  initialized: boolean;
  initializing: boolean;
  storageBackend: 'indexeddb' | 'memory-fallback';
  settings: WorkspaceSettings | null;
  unitSettings: UnitSettings | null;
  session: AuthSession | null;
  fontReport: FontAvailabilityReport | null;
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  expandedGroup: NavGroupId | null;
  hasUnsavedDraft: boolean;
  toast: ToastMessage | null;
  bootstrap: () => Promise<void>;
  refreshFonts: () => Promise<void>;
  login: (input: LoginInput) => Promise<{ ok: true } | { ok: false; message: string }>;
  logout: () => Promise<void>;
  saveLanguageSettings: (
    input: LanguageSettingsInput,
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
  saveCompanyProfile: (
    input: CompanyProfileInput,
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
  saveUnitSettings: (
    input: UnitSettingsInput,
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebarCollapsed: () => void;
  setMobileNavOpen: (open: boolean) => void;
  toggleNavGroup: (groupId: NavGroupId) => void;
  setExpandedGroup: (groupId: NavGroupId | null) => void;
  setUnsavedDraft: (dirty: boolean) => void;
  showToast: (text: string, tone?: ToastMessage['tone']) => void;
  clearToast: () => void;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

export const useAppStore = create<AppState>((set, get) => ({
  initialized: false,
  initializing: false,
  storageBackend: 'indexeddb',
  settings: null,
  unitSettings: null,
  session: null,
  fontReport: null,
  sidebarCollapsed: false,
  mobileNavOpen: false,
  expandedGroup: null,
  hasUnsavedDraft: false,
  toast: null,

  bootstrap: async () => {
    if (get().initializing) return;
    set({ initializing: true });
    const result = await erpService.getBootstrapState();
    if (result.ok) {
      applyDocumentLanguage(result.data.settings.language);
      set({
        initialized: true,
        initializing: false,
        settings: result.data.settings,
        unitSettings: result.data.unitSettings,
        session: result.data.session,
        storageBackend: result.data.storageBackend,
        hasUnsavedDraft: false,
      });
      if (result.data.session?.isProtectedOwner) {
        void erpService.createBackupSnapshot('Automatic');
      }
    } else {
      set({ initialized: true, initializing: false });
      get().showToast(result.error.message, 'error');
    }
    const fontReport = await checkLocalFontAvailability();
    set({ fontReport });
  },

  refreshFonts: async () => {
    const fontReport = await checkLocalFontAvailability();
    set({ fontReport });
  },

  login: async (input) => {
    const result = await erpService.login(input, { requestId: createRequestId() });
    if (!result.ok) {
      return { ok: false, message: result.error.message };
    }
    set({ session: result.data, mobileNavOpen: false, hasUnsavedDraft: false });
    if (result.data.isProtectedOwner) {
      void erpService.createBackupSnapshot('Automatic');
    }
    return { ok: true };
  },

  logout: async () => {
    await erpService.logout({ requestId: createRequestId() });
    set({ session: null, mobileNavOpen: false, expandedGroup: null, hasUnsavedDraft: false });
  },

  saveLanguageSettings: async (input) => {
    const result = await erpService.updateLanguageSettings(input, {
      requestId: createRequestId(),
    });
    if (!result.ok) {
      return { ok: false, message: result.error.message };
    }
    applyDocumentLanguage(result.data.language);
    set({ settings: result.data });
    const fontReport = await checkLocalFontAvailability();
    set({ fontReport });
    return { ok: true };
  },

  saveCompanyProfile: async (input) => {
    const result = await erpService.updateCompanyProfile(input, {
      requestId: createRequestId(),
    });
    if (!result.ok) {
      return { ok: false, message: result.error.message };
    }
    set({ settings: result.data });
    return { ok: true };
  },

  saveUnitSettings: async (input) => {
    const result = await erpService.updateUnitSettings(input, {
      requestId: createRequestId(),
    });
    if (!result.ok) {
      return { ok: false, message: result.error.message };
    }
    set({ unitSettings: result.data });
    return { ok: true };
  },

  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
  toggleSidebarCollapsed: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setMobileNavOpen: (open) => set({ mobileNavOpen: open }),
  toggleNavGroup: (groupId) =>
    set((s) => ({ expandedGroup: s.expandedGroup === groupId ? null : groupId })),
  setExpandedGroup: (groupId) => set({ expandedGroup: groupId }),
  setUnsavedDraft: (dirty) => set({ hasUnsavedDraft: dirty }),

  showToast: (text, tone = 'info') => {
    if (toastTimer) clearTimeout(toastTimer);
    const id = createRequestId();
    set({ toast: { id, text, tone } });
    toastTimer = setTimeout(() => {
      if (get().toast?.id === id) {
        set({ toast: null });
      }
    }, 3400);
  },

  clearToast: () => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast: null });
  },
}));
