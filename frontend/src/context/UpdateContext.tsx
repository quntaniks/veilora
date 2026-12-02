import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { type UpdateStatusDTO, UpdateCheck, UpdateDownload, UpdateGetStatus, UpdateInstall } from 'wails/go/app/App';
import { EventsOn } from 'wails/runtime/runtime';

export const OFFICIAL_X64_INSTALLER_URL =
  'https://github.com/quntaniks/veilora/releases/latest/download/Veilora-amd64-installer.exe';
export const OFFICIAL_ARM64_INSTALLER_URL =
  'https://github.com/quntaniks/veilora/releases/latest/download/Veilora-arm64-installer.exe';
export const OFFICIAL_RELEASES_URL = 'https://github.com/quntaniks/veilora/releases';

interface UpdateContextType {
  status: UpdateStatusDTO;
  dismissed: boolean;
  dismissNotice: () => void;
  reopenNotice: () => void;
  checkForUpdates: () => Promise<void>;
  downloadUpdate: () => Promise<void>;
  installUpdate: () => Promise<void>;
  installError: string | null;
  clearInstallError: () => void;
}

const defaultStatus: UpdateStatusDTO = {
  state: 'idle',
  currentVersion: '',
  releaseURL: OFFICIAL_RELEASES_URL,
  noSelfUpdate: false,
  isPortable: false,
};

const UpdateContext = createContext<UpdateContextType | undefined>(undefined);

export function UpdateProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<UpdateStatusDTO>(defaultStatus);
  const [dismissed, setDismissed] = useState(false);
  const [installError, setInstallError] = useState<string | null>(null);

  useEffect(() => {
    UpdateGetStatus()
      .then((s) => {
        if (s) setStatus(s);
      })
      .catch(() => {});

    const cancelStatus = EventsOn('app:update:status', (next: UpdateStatusDTO) => {
      if (!next) return;
      setStatus(next);
      if (next.state === 'available') {
        setDismissed(false);
      }
    });

    return () => {
      cancelStatus();
    };
  }, []);

  const checkForUpdates = useCallback(async () => {
    setInstallError(null);
    setStatus((prev) => ({ ...prev, state: 'checking', error: undefined, errorKind: undefined }));
    try {
      const next = await UpdateCheck();
      if (next) {
        setStatus(next);
        if (next.state === 'available') {
          setDismissed(false);
        }
      }
    } catch (err: unknown) {
      setStatus((prev) => ({
        ...prev,
        state: 'error',
        errorKind: 'unreachable',
        error: err instanceof Error ? err.message : 'Unable to reach the release service.',
      }));
    }
  }, []);

  const downloadUpdate = useCallback(async () => {
    setInstallError(null);
    try {
      const next = await UpdateDownload();
      if (next) setStatus(next);
    } catch (err: unknown) {
      setStatus((prev) => ({
        ...prev,
        state: 'error',
        errorKind: 'downloadFailed',
        error: err instanceof Error ? err.message : 'Download interrupted.',
      }));
    }
  }, []);

  const installUpdate = useCallback(async () => {
    setInstallError(null);
    try {
      await UpdateInstall();
    } catch (err: unknown) {
      setInstallError(
        err instanceof Error
          ? err.message
          : 'Could not start the installer. You can retry or run the downloaded installer manually.',
      );
    }
  }, []);

  const value = useMemo<UpdateContextType>(
    () => ({
      status,
      dismissed,
      dismissNotice: () => setDismissed(true),
      reopenNotice: () => setDismissed(false),
      checkForUpdates,
      downloadUpdate,
      installUpdate,
      installError,
      clearInstallError: () => setInstallError(null),
    }),
    [status, dismissed, checkForUpdates, downloadUpdate, installUpdate, installError],
  );

  return <UpdateContext.Provider value={value}>{children}</UpdateContext.Provider>;
}

export function useUpdateState() {
  const ctx = useContext(UpdateContext);
  if (!ctx) {
    return {
      status: defaultStatus,
      dismissed: false,
      dismissNotice: () => {},
      reopenNotice: () => {},
      checkForUpdates: async () => {},
      downloadUpdate: async () => {},
      installUpdate: async () => {},
      installError: null,
      clearInstallError: () => {},
    };
  }
  return ctx;
}
