import React from 'react';
import { Modal } from './Modal';
import { Button, ButtonVariant } from './Button';

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description?: string;
  children?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: Extract<ButtonVariant, 'primary' | 'danger' | 'accent'>;
  isConfirming?: boolean;
  confirmDisabled?: boolean;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  children,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'primary',
  isConfirming = false,
  confirmDisabled = false,
}) => {
  return (
    <Modal
      isOpen={isOpen}
      onClose={isConfirming ? () => undefined : onClose}
      title={title}
      subtitle={description}
      maxWidth="sm"
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={onClose}
            disabled={isConfirming}
            className="w-full sm:w-auto"
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={variant}
            size="md"
            onClick={onConfirm}
            isLoading={isConfirming}
            disabled={confirmDisabled || isConfirming}
            className="w-full sm:w-auto"
          >
            {confirmLabel}
          </Button>
        </div>
      }
    >
      {children ? (
        <div className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {children}
        </div>
      ) : (
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          Please confirm you would like to continue with this action.
        </p>
      )}
    </Modal>
  );
};
