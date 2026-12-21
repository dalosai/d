import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from './Icon';

function formatBytes(size: number, locale: string): string {
  if (size < 1024) {
    return new Intl.NumberFormat(locale).format(size) + ' B';
  }
  const kb = size / 1024;
  if (kb < 1024) {
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(kb) + ' KB';
  }
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(kb / 1024) + ' MB';
}

export interface FilePickerProps {
  id?: string;
  name: string;
  label: string;
  accept?: string;
  disabled?: boolean;
  onFileChange?: (file: File | null) => void;
  /** Increment when the parent form clears the file input (e.g. after import or reset). */
  resetSignal?: number;
}

export function FilePicker({
  id: idProp,
  name,
  label,
  accept,
  disabled,
  onFileChange,
  resetSignal = 0,
}: FilePickerProps) {
  const generatedId = useId();
  const inputId = idProp ?? generatedId;
  const { t, i18n } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const onFileChangeRef = useRef(onFileChange);
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    onFileChangeRef.current = onFileChange;
  }, [onFileChange]);

  const applyFile = (next: File | null) => {
    setFile(next);
    onFileChangeRef.current?.(next);
    if (inputRef.current) {
      const data = new DataTransfer();
      if (next) {
        data.items.add(next);
      }
      inputRef.current.files = data.files;
    }
  };

  const clearFile = useCallback(() => {
    setFile(null);
    setDragOver(false);
    onFileChangeRef.current?.(null);
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  }, []);

  const onInputChange = () => {
    const picked = inputRef.current?.files?.[0] ?? null;
    setFile(picked);
    onFileChangeRef.current?.(picked);
  };

  useEffect(() => {
    if (resetSignal === 0) {
      return;
    }
    clearFile();
  }, [resetSignal, clearFile]);

  useEffect(() => {
    const form = rootRef.current?.closest('form');
    if (!form) {
      return;
    }
    const onFormReset = () => {
      clearFile();
    };
    form.addEventListener('reset', onFormReset);
    return () => form.removeEventListener('reset', onFormReset);
  }, [clearFile]);

  const onDrop = (event: React.DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragOver(false);
    if (disabled) {
      return;
    }
    const dropped = event.dataTransfer.files?.[0];
    if (dropped) {
      applyFile(dropped);
    }
  };

  return (
    <div className="file-picker-field" ref={rootRef}>
      <span className="file-picker-label" id={`${inputId}-label`}>
        {label}
      </span>
      <label
        className={[
          'file-picker',
          dragOver ? 'file-picker--drag-over' : '',
          disabled ? 'file-picker--disabled' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        htmlFor={inputId}
        onDragEnter={(event) => {
          event.preventDefault();
          if (!disabled) {
            setDragOver(true);
          }
        }}
        onDragLeave={(event) => {
          event.preventDefault();
          setDragOver(false);
        }}
        onDragOver={(event) => event.preventDefault()}
        onDrop={onDrop}
      >
        <input
          ref={inputRef}
          id={inputId}
          className="sr-only"
          type="file"
          name={name}
          accept={accept}
          disabled={disabled}
          onChange={onInputChange}
          aria-labelledby={`${inputId}-label`}
        />
        <Icon name="file_upload" size={28} className="file-picker-icon" aria-hidden />
        <span className="file-picker-prompt">{file ? file.name : t('filePicker.choose')}</span>
        {file ? (
          <span className="file-picker-meta muted">{formatBytes(file.size, i18n.language)}</span>
        ) : (
          <span className="file-picker-hint muted">{t('filePicker.dragHint')}</span>
        )}
        {file ? (
          <button
            type="button"
            className="icon-btn file-picker-clear"
            disabled={disabled}
            aria-label={t('filePicker.clear')}
            onClick={(event) => {
              event.preventDefault();
              clearFile();
            }}
          >
            <Icon name="close" size={20} aria-hidden />
          </button>
        ) : null}
      </label>
    </div>
  );
}
