/** Copy / Import Save Code interactions (P3-22): the flow logic + the DOM dialog. */
import { applySaveCode, copyToClipboard, previewSaveCode, type SaveCodeMeta } from './saveCodeFlow';
import { openDialog, type DialogHandle } from './saveCodeDialog';

/** "Copy Save Code": clipboard first; if it is blocked, show the code in a textarea. */
export async function copySaveCode(meta: SaveCodeMeta): Promise<string> {
  const code = meta.exportCode();
  if (await copyToClipboard(code)) return 'Save code copied. Paste it on your other device.';
  openDialog({
    title: 'Your save code',
    body: 'Copying automatically did not work. Select all the text below and copy it.',
    textarea: { value: code, readOnly: true },
    actions: [{ label: 'Done', tone: 'primary', onClick: (d) => d.close() }],
  }).textarea?.select();
  return 'Copy the code from the box.';
}

/** "Import Save Code": paste → preview → Merge or Replace. `onDone` runs after a successful import. */
export function openImportDialog(meta: SaveCodeMeta, onDone: (text: string) => void): DialogHandle {
  const cancel = {
    label: 'Cancel',
    tone: 'neutral' as const,
    onClick: (d: DialogHandle) => d.close(),
  };
  const dialog = openDialog({
    title: 'Import save code',
    body: 'Paste a save code from another device.',
    textarea: { placeholder: 'BL1:...' },
    actions: [
      {
        label: 'Preview',
        tone: 'primary',
        onClick: (d) => {
          const code = d.textarea?.value ?? '';
          const p = previewSaveCode(meta, code);
          if (!p.ok) {
            d.setBody(p.text, 'error');
            return;
          }
          d.setBody(p.lines);
          const apply = (mode: 'merge' | 'replace') => (dd: DialogHandle) => {
            const r = applySaveCode(meta, code, mode);
            if (!r.ok) {
              dd.setBody(r.text, 'error');
              return;
            }
            dd.setBody(r.text, 'ok');
            if (dd.textarea) dd.textarea.style.display = 'none';
            dd.setActions([{ label: 'Done', tone: 'primary', onClick: (x) => x.close() }]);
            onDone(r.text);
          };
          d.setActions([
            { label: 'Merge', tone: 'primary', onClick: apply('merge') },
            { label: 'Replace', tone: 'danger', onClick: apply('replace') },
            cancel,
          ]);
        },
      },
      cancel,
    ],
  });
  dialog.textarea?.focus();
  return dialog;
}
