/**
 * Beyond Financials - Biometric Passkeys Management Panel
 * Embedded in /app/security for registering, renaming, and revoking WebAuthn credentials.
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Fingerprint,
  KeyRound,
  Laptop,
  Pencil,
  Plus,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { BiometricCredential, WebAuthnAttachmentPreference } from '../../types/webauthn';
import {
  BiometricSupportStatus,
  detectBiometricSupport,
  fetchBiometricCredentials,
  registerBiometricPasskey,
  removeBiometricPasskey,
  renameBiometricPasskey,
} from '../../utils/webauthn';

interface BiometricPasskeysSectionProps {
  onCredentialsChanged?: () => void;
  onCredentialsLoaded?: (count: number) => void;
}

export const BiometricPasskeysSection: React.FC<BiometricPasskeysSectionProps> = ({
  onCredentialsChanged,
  onCredentialsLoaded,
}) => {
  const [support, setSupport] = useState<BiometricSupportStatus | null>(null);
  const [credentials, setCredentials] = useState<BiometricCredential[]>([]);
  const [maxCredentials, setMaxCredentials] = useState<number>(10);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const [deviceName, setDeviceName] = useState<string>('');
  const [attachment, setAttachment] = useState<WebAuthnAttachmentPreference>('platform');
  const [isRegistering, setIsRegistering] = useState<boolean>(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState<string>('');
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadCredentials = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchBiometricCredentials();
      setCredentials(data.credentials);
      setMaxCredentials(data.maxCredentials);
      onCredentialsLoaded?.(data.credentials.length);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to load biometric passkeys.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [onCredentialsLoaded]);

  useEffect(() => {
    let active = true;
    detectBiometricSupport().then((status) => {
      if (active) setSupport(status);
    });
    loadCredentials();
    return () => {
      active = false;
    };
  }, [loadCredentials]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMessage(null);
    setErrorMessage(null);
    setIsRegistering(true);

    try {
      const result = await registerBiometricPasskey({
        deviceName: deviceName.trim() || undefined,
        attachment,
      });
      setDeviceName('');
      setSuccessMessage(result.message);
      await loadCredentials();
      onCredentialsChanged?.();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to register biometric passkey.'
      );
    } finally {
      setIsRegistering(false);
    }
  };

  const handleStartRename = (cred: BiometricCredential) => {
    setEditingId(cred.id);
    setEditingName(cred.deviceName);
    setConfirmRemoveId(null);
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const handleSaveRename = async (credId: string) => {
    const trimmed = editingName.trim();
    if (trimmed.length < 2 || trimmed.length > 80) {
      setErrorMessage('Device label must be between 2 and 80 characters.');
      return;
    }

    setBusyId(credId);
    setErrorMessage(null);
    try {
      const updated = await renameBiometricPasskey(credId, trimmed);
      setCredentials((prev) => prev.map((c) => (c.id === credId ? updated : c)));
      setEditingId(null);
      setSuccessMessage(`Passkey renamed to "${updated.deviceName}".`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to rename passkey.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmRemove = async (cred: BiometricCredential) => {
    setBusyId(cred.id);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      await removeBiometricPasskey(cred.id);
      const nextCredentials = credentials.filter((c) => c.id !== cred.id);
      setCredentials(nextCredentials);
      onCredentialsLoaded?.(nextCredentials.length);
      setConfirmRemoveId(null);
      setSuccessMessage(`Removed "${cred.deviceName}" from biometric sign-in.`);
      onCredentialsChanged?.();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to remove passkey.');
    } finally {
      setBusyId(null);
    }
  };

  const formatTimestamp = (iso: string | null) => {
    if (!iso) return 'Never used';
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const canEnroll = Boolean(support?.supported && support?.isSecureContext);

  return (
    <section
      aria-label="WebAuthn Biometric Authentication"
      className="bg-white dark:bg-[#0C172B] p-6 sm:p-8 rounded-2xl border border-slate-200/90 dark:border-slate-800 space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-400 rounded-xl">
            <Fingerprint className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-[#001B40] dark:text-white">
              Biometric Login &amp; Passkeys (WebAuthn)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sign in quickly with Face ID, Touch ID, Windows Hello, Android Biometrics, or a FIDO2 security key.
            </p>
          </div>
        </div>

        <div className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0">
          {credentials.length} of {maxCredentials} enrolled
        </div>
      </div>

      {/* Capability Notice */}
      {support && !canEnroll && (
        <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
          <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Biometric enrollment unavailable in this browser context</p>
            <p className="mt-0.5 text-amber-800/90 dark:text-amber-200/80">
              WebAuthn requires a modern mobile or desktop browser over HTTPS (or localhost). You can still manage existing devices below.
            </p>
          </div>
        </div>
      )}

      {support?.inCrossOriginFrame && canEnroll && (
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081020] flex items-start gap-3 text-xs text-slate-600 dark:text-slate-300">
          <ShieldCheck className="w-4 h-4 text-[#0046AD] dark:text-blue-400 flex-shrink-0 mt-0.5" />
          <p>
            If your browser blocks the biometric prompt inside an embedded preview frame, open Beyond Financials in a standalone tab to register Face ID, Touch ID, or Windows Hello.
          </p>
        </div>
      )}

      {/* Alerts */}
      {successMessage && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl flex items-start gap-3 text-emerald-800 dark:text-emerald-200 text-xs font-semibold">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
          <span>{successMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-xl flex items-start gap-3 text-rose-800 dark:text-rose-200 text-xs font-semibold">
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Enrollment Form */}
      <form onSubmit={handleRegister} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-5">
            <label
              htmlFor="webauthn-device-name"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Device Label (optional)
            </label>
            <input
              id="webauthn-device-name"
              type="text"
              maxLength={80}
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              placeholder="e.g. MacBook Touch ID or iPhone 16"
              className="block w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#081020] border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-[#0A1526] focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
            />
          </div>

          <div className="sm:col-span-4">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Authenticator Type
            </span>
            <div
              role="group"
              aria-label="Authenticator type"
              className="grid grid-cols-2 p-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081020]"
            >
              <button
                type="button"
                onClick={() => setAttachment('platform')}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  attachment === 'platform'
                    ? 'bg-white dark:bg-slate-800 text-[#001B40] dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                This Device
              </button>
              <button
                type="button"
                onClick={() => setAttachment('any')}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  attachment === 'any'
                    ? 'bg-white dark:bg-slate-800 text-[#001B40] dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Any Passkey
              </button>
            </div>
          </div>

          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={!canEnroll || isRegistering || credentials.length >= maxCredentials}
              className="w-full px-4 py-2.5 bg-[#0046AD] hover:bg-blue-700 active:bg-blue-800 text-white rounded-xl text-xs font-bold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {isRegistering ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Verifying...</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Biometric</span>
                </>
              )}
            </button>
          </div>
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Your biometric data never leaves your device. Beyond Financials only stores a hardware-bound public cryptographic key verified with each sign-in.
        </p>
      </form>

      {/* Enrolled Credentials List */}
      <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
        {isLoading ? (
          <div className="py-6 space-y-2.5">
            <div className="h-14 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
          </div>
        ) : credentials.length === 0 ? (
          <div className="py-6 text-center space-y-1">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              No biometric passkeys registered yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Register this device above to unlock instant biometric login on the sign-in screen.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {credentials.map((cred) => {
              const isEditing = editingId === cred.id;
              const isConfirmingRemove = confirmRemoveId === cred.id;
              const isBusy = busyId === cred.id;
              const isPlatform = cred.authenticatorAttachment === 'platform';

              return (
                <div
                  key={cred.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="p-2 rounded-lg bg-slate-50 dark:bg-[#081020] text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 shrink-0 mt-0.5">
                      {isPlatform ? (
                        cred.deviceName.toLowerCase().includes('phone') ||
                        cred.deviceName.toLowerCase().includes('android') ||
                        cred.deviceName.toLowerCase().includes('ipad') ? (
                          <Smartphone className="w-4 h-4" />
                        ) : (
                          <Laptop className="w-4 h-4" />
                        )
                      ) : (
                        <KeyRound className="w-4 h-4" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            maxLength={80}
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            className="px-2.5 py-1 text-xs bg-white dark:bg-[#081020] border border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0046AD] w-full max-w-[240px]"
                            autoFocus
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSaveRename(cred.id)}
                            className="px-2.5 py-1 rounded-lg bg-[#0046AD] text-white text-xs font-bold hover:bg-blue-700 cursor-pointer disabled:opacity-50"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                            aria-label="Cancel rename"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <div className="text-sm font-bold text-[#001B40] dark:text-white truncate">
                          {cred.deviceName}
                        </div>
                      )}

                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>
                          {cred.credentialDeviceType === 'multiDevice'
                            ? cred.credentialBackedUp
                              ? 'Synced passkey'
                              : 'Multi-device passkey'
                            : 'Hardware-bound'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Added {formatTimestamp(cred.createdAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span>Last used: {formatTimestamp(cred.lastUsedAt)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                    {isConfirmingRemove ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleConfirmRemove(cred)}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {isBusy ? 'Removing...' : 'Confirm Remove'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId(null)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      !isEditing && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleStartRename(cred)}
                            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-[#0046AD] dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            title="Rename passkey"
                            aria-label={`Rename ${cred.deviceName}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveId(cred.id)}
                            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                            title="Remove passkey"
                            aria-label={`Remove ${cred.deviceName}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
