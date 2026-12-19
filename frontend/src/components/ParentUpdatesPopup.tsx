
'use client';

import { useEffect, useMemo, useRef } from 'react';
import styles from './ParentUpdatesPopup.module.css';
import { useTranslation, useTranslatedText } from '@/lib/multilingual';

export type ParentUpdate = {
  id: string;
  type: string;
  title: string;
  message: string;
  date: string;
};

const POPUP_LABELS = [
  'Latest Updates',
  'Notice',
  'Dismiss latest updates and mark as read',
  'Close',
];

export default function ParentUpdatesPopup({
  updates,
  selected,
  onOpen,
  onClose,
  onDismiss,
  language,
}: {
  updates: ParentUpdate[];
  selected: ParentUpdate | null;
  onOpen: (item: ParentUpdate) => void;
  onClose: () => void;
  onDismiss: () => void;
  language: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) return;

    if (selected && !dialog.open) {
      dialog.showModal();
    } else if (!selected && dialog.open) {
      dialog.close();
    }
  }, [selected]);

  const { displayed: popupTexts } = useTranslation(
    POPUP_LABELS,
    language
  );

  const updateTexts = useMemo(
    () =>
      updates.flatMap(({ title, message }) => [
        title,
        message,
      ]),
    [updates]
  );

  const { displayed: translatedUpdates } = useTranslation(
    updateTexts,
    language
  );

  const { displayed: selectedTitle } = useTranslatedText(
    selected?.title ?? '',
    language
  );

  const { displayed: selectedMessage } = useTranslatedText(
    selected?.message ?? '',
    language
  );

  const totalCharacters = useMemo(
    () =>
      updates.reduce(
        (total, item) =>
          total + item.title.length + item.message.length,
        0
      ),
    [updates]
  );

  const duration = Math.max(
    75,
    Math.round(totalCharacters * 0.24)
  );

  return (
    <>
      {updates.length > 0 && (
        <section
          className={styles.ticker}
          aria-label={popupTexts[0]}
        >
          <strong className={styles.label}>
            {popupTexts[0]}
          </strong>

          <div className={styles.window}>
            <div
              className={styles.track}
              style={{
                animationDuration: `${duration}s`,
              }}
            >
              {[0, 1].map((copy) => (
                <div
                  className={styles.group}
                  key={copy}
                  aria-hidden={copy === 1 ? true : undefined}
                >
                  {updates.map((item, index) => (
                    <button
                      type="button"
                      key={item.id}
                      tabIndex={copy ? -1 : 0}
                      onClick={() => onOpen(item)}
                    >
                      <span className={styles.badge}>
                        {popupTexts[1]}
                      </span>

                      <strong>
                        {translatedUpdates[index * 2] ??
                          item.title}
                      </strong>

                      <span>
                        {translatedUpdates[index * 2 + 1] ??
                          item.message}
                      </span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>

          <button
            className={styles.dismiss}
            type="button"
            aria-label={popupTexts[2]}
            onClick={onDismiss}
          >
            ×
          </button>
        </section>
      )}

      <dialog
        ref={dialogRef}
        className={styles.dialog}
        onCancel={onClose}
        onClose={onClose}
        aria-labelledby="parent-update-title"
      >
        {selected && (
          <>
            <h2 id="parent-update-title">
              {selectedTitle}
            </h2>

            <p className={styles.date}>
              {selected.date
                ? new Date(selected.date).toLocaleString('en-IN')
                : ''}
            </p>

            <p className={styles.message}>
              {selectedMessage}
            </p>

            <button
              type="button"
              autoFocus
              onClick={onClose}
            >
              {popupTexts[3]}
            </button>
          </>
        )}
      </dialog>
    </>
  );
}