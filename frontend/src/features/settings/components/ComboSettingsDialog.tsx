import { useRef, useState } from 'react';
import { ComboSettingsFields } from './ComboSettingsFields';
export function ComboSettingsDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(false);
  return (
    <>
      <button
        type="button"
        className="button"
        onClick={() => {
          setOpened(true);
          dialog.current?.showModal();
        }}
      >
        ⚙ にゃんコンボ設定
      </button>
      <dialog
        ref={dialog}
        className="treasure-dialog"
        aria-labelledby="combo-settings-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <div className="section-heading treasure-heading">
          <h2 id="combo-settings-title">にゃんコンボ設定</h2>
          <button
            type="button"
            tabIndex={-1}
            aria-label="にゃんコンボ設定を閉じる"
            onClick={() => dialog.current?.close()}
          >
            ×
          </button>
        </div>
        {opened && <ComboSettingsFields />}
      </dialog>
    </>
  );
}
