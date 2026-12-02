import { Button, Dialog, DialogBody, DialogFooter, Icon, ProgressBar } from '@blueprintjs/core';
import { useState } from 'react';

import { useProxyState } from '@/context/ProxyStateContext';
import { useUpdateState } from '@/context/UpdateContext';
import { useVPNState } from '@/context/VPNStateContext';
import { BrowserOpenURL } from 'wails/runtime/runtime';

import './UpdateNotice.css';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export function UpdateNotice() {
  const { status, dismissed, dismissNotice, downloadUpdate, installUpdate, installError } = useUpdateState();
  const { proxyState } = useProxyState();
  const { isConnected, isTransitioning } = useVPNState();

  const [notesOpen, setNotesOpen] = useState(false);
  const [confirmInstallOpen, setConfirmInstallOpen] = useState(false);

  const visibleState =
    status.state === 'available' ||
    status.state === 'downloading' ||
    status.state === 'ready' ||
    (status.state === 'error' && Boolean(status.availableVersion));

  if (!visibleState || dismissed || status.noSelfUpdate) {
    return null;
  }

  const versionLabel = (status.availableVersion || '').replace(/^v/, '');
  const currentLabel = status.currentVersion || 'unknown';
  const hasKnownTotal = Boolean(status.totalBytes && status.totalBytes > 0);
  const progress =
    hasKnownTotal && status.downloadedBytes
      ? Math.min(1, status.downloadedBytes / (status.totalBytes as number))
      : undefined;

  const hasActiveSession = proxyState === 'on' || isConnected || isTransitioning;

  const handleRestartAndInstall = () => {
    if (hasActiveSession) {
      setConfirmInstallOpen(true);
      return;
    }
    void installUpdate();
  };

  return (
    <>
      <div className="update-notice" role="region" aria-label="Application update">
        <div className="update-notice__main">
          <div className="update-notice__title-row">
            <Icon icon="cloud-download" size={14} className="update-notice__icon" />
            <strong className="update-notice__title">Veilora {versionLabel} is available</strong>
            <span className="update-notice__versions">
              Installed: {currentLabel} → Available: {status.availableVersion}
            </span>
          </div>

          {status.state === 'downloading' && (
            <div className="update-notice__progress">
              <ProgressBar value={progress} stripes={progress === undefined} animate />
              <span className="update-notice__progress-text">
                {hasKnownTotal
                  ? `${formatBytes(status.downloadedBytes ?? 0)} / ${formatBytes(status.totalBytes ?? 0)} (${Math.round((progress ?? 0) * 100)}%)`
                  : 'Downloading verified update…'}
              </span>
            </div>
          )}

          {status.state === 'error' && status.error && (
            <div className="update-notice__error" role="alert">
              {status.error}
            </div>
          )}

          {installError && (
            <div className="update-notice__error" role="alert">
              {installError}
            </div>
          )}
        </div>

        <div className="update-notice__actions">
          <Button small minimal onClick={() => setNotesOpen(true)}>
            Release notes
          </Button>

          {(status.state === 'available' || status.state === 'error') && (
            <Button small intent="primary" onClick={() => void downloadUpdate()}>
              {status.state === 'error' ? 'Retry download' : 'Download update'}
            </Button>
          )}

          {status.state === 'ready' && (
            <Button small intent="success" onClick={handleRestartAndInstall}>
              Restart and install
            </Button>
          )}

          <Button small minimal icon="cross" aria-label="Dismiss update notice" onClick={dismissNotice} />
        </div>
      </div>

      <Dialog
        isOpen={notesOpen}
        onClose={() => setNotesOpen(false)}
        title={`Veilora ${versionLabel} — Release notes`}
        className="update-notes-dialog"
      >
        <DialogBody>
          <p className="update-notes-dialog__meta">
            Installed: <strong>{currentLabel}</strong> · Available: <strong>{status.availableVersion}</strong>
            {status.assetName ? ` · Package: ${status.assetName}` : ''}
          </p>
          <pre className="update-notes-dialog__body">
            {status.releaseNotes?.trim() || 'No release notes provided for this release.'}
          </pre>
        </DialogBody>
        <DialogFooter
          actions={
            <>
              {status.releaseURL && (
                <Button minimal icon="share" onClick={() => BrowserOpenURL(status.releaseURL || '')}>
                  Open on GitHub
                </Button>
              )}
              <Button intent="primary" onClick={() => setNotesOpen(false)}>
                Close
              </Button>
            </>
          }
        />
      </Dialog>

      <Dialog
        isOpen={confirmInstallOpen}
        onClose={() => setConfirmInstallOpen(false)}
        title="Restart and install update?"
      >
        <DialogBody>
          <p>
            Installing Veilora {versionLabel} will close the app and interrupt your active{' '}
            {isConnected || isTransitioning ? 'VPN' : 'Ad Shield'} session while the installer replaces{' '}
            <code>Veilora.exe</code>. Your settings, filter lists, rules, and favorites will be preserved.
          </p>
        </DialogBody>
        <DialogFooter
          actions={
            <>
              <Button onClick={() => setConfirmInstallOpen(false)}>Cancel</Button>
              <Button
                intent="primary"
                onClick={() => {
                  setConfirmInstallOpen(false);
                  void installUpdate();
                }}
              >
                Disconnect &amp; install
              </Button>
            </>
          }
        />
      </Dialog>
    </>
  );
}
