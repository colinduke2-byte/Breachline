/**
 * A small DOM dialog for save codes (P3-22). A real <textarea> is the only reliable way to
 * paste (and to long-press copy) on iOS and Android, so this is HTML over the canvas, not
 * Phaser text. Controls are >= 48 px; the sheet respects the safe-area insets.
 */
export interface DialogAction {
  label: string;
  tone?: 'primary' | 'danger' | 'neutral';
  onClick: (d: DialogHandle) => void;
}

export interface DialogOptions {
  title: string;
  body?: string;
  textarea?: { value?: string; readOnly?: boolean; placeholder?: string };
  actions: DialogAction[];
}

export interface DialogHandle {
  readonly root: HTMLElement;
  readonly textarea: HTMLTextAreaElement | null;
  setBody(lines: string | string[], tone?: 'normal' | 'error' | 'ok'): void;
  setActions(actions: DialogAction[]): void;
  close(): void;
}

export const DIALOG_ID = 'save-code-dialog';
const TONE_COLOR = { normal: '#dfe8f5', error: '#ff8a8a', ok: '#6dffa0' } as const;
const BTN_COLOR = { primary: '#3ddc84', danger: '#ff5d5d', neutral: '#8a97ab' } as const;
const MIN_BTN_PX = 48;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  css: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.style.cssText = css;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function openDialog(o: DialogOptions): DialogHandle {
  document.getElementById(DIALOG_ID)?.remove();
  const root = el(
    'div',
    'position:fixed;inset:0;z-index:100;display:flex;align-items:center;justify-content:center;' +
      'background:rgba(5,7,13,0.8);padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));' +
      'font-family:system-ui,"Segoe UI",Roboto,sans-serif;touch-action:manipulation;',
  );
  root.id = DIALOG_ID;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  const sheet = el(
    'div',
    'box-sizing:border-box;width:min(640px,100%);max-height:100%;overflow:auto;background:#1b2a44;' +
      'border:4px solid #4fd6ff;border-radius:20px;padding:20px;color:#fff;',
  );
  sheet.append(el('div', 'font-size:26px;font-weight:800;margin-bottom:10px;', o.title));
  const body = el('div', 'font-size:18px;line-height:1.4;margin-bottom:10px;white-space:pre-line;');
  sheet.append(body);
  let textarea: HTMLTextAreaElement | null = null;
  if (o.textarea) {
    textarea = el(
      'textarea',
      'box-sizing:border-box;width:100%;height:120px;resize:none;border-radius:10px;border:3px solid #0b1020;' +
        'background:#0e1626;color:#dfe8f5;font:14px ui-monospace,Menlo,Consolas,monospace;padding:10px;',
    );
    textarea.value = o.textarea.value ?? '';
    textarea.readOnly = o.textarea.readOnly ?? false;
    textarea.placeholder = o.textarea.placeholder ?? '';
    textarea.spellcheck = false;
    textarea.setAttribute('autocapitalize', 'off');
    textarea.setAttribute('autocomplete', 'off');
    sheet.append(textarea);
  }
  const bar = el('div', 'display:flex;flex-wrap:wrap;gap:10px;margin-top:14px;');
  sheet.append(bar);
  root.append(sheet);
  document.body.append(root);

  // Keep keystrokes (and pointer events) away from the game underneath.
  root.addEventListener('keydown', (e) => e.stopPropagation());
  root.addEventListener('keyup', (e) => e.stopPropagation());

  const handle: DialogHandle = {
    root,
    textarea,
    setBody(lines, tone = 'normal') {
      body.textContent = Array.isArray(lines) ? lines.join('\n') : lines;
      body.style.color = TONE_COLOR[tone];
      body.style.display = body.textContent ? '' : 'none';
    },
    setActions(actions) {
      bar.replaceChildren();
      for (const a of actions) {
        const b = el(
          'button',
          `flex:1 1 140px;min-height:${MIN_BTN_PX}px;border-radius:12px;border:3px solid #0b1020;` +
            `background:${BTN_COLOR[a.tone ?? 'neutral']};color:#0b1020;font-size:18px;font-weight:800;cursor:pointer;`,
          a.label,
        );
        b.type = 'button';
        b.addEventListener('click', () => a.onClick(handle));
        bar.append(b);
      }
    },
    close() {
      root.remove();
    },
  };
  handle.setBody(o.body ?? '');
  handle.setActions(o.actions);
  return handle;
}

export function closeDialogs(): void {
  document.getElementById(DIALOG_ID)?.remove();
}
