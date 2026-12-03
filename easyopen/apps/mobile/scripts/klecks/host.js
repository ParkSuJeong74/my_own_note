import {EmbedWrapper} from '@klecks/app/script/embed/bootstrap/embed-wrapper';
import {showLicensesDialog} from '@klecks/app/script/klecks/ui/modals/licenses-dialog/show-licenses-dialog';
import '@klecks/app/style/embed.scss';
import help from '@klecks/help.html';

const native = window.ReactNativeWebView;
let completeExport;
const saveButton = document.createElement('button');
saveButton.className = 'easyopen-save';
saveButton.type = 'button';
saveButton.addEventListener('click', () => document.querySelector('.toolspace-row-button__submit')?.click());
// The editor may cancel the compatibility click after touchend on Chromium.
// Handle one completed touch and suppress that synthetic click to export once.
saveButton.addEventListener('touchend', event => {
  if (event.touches.length || event.changedTouches.length !== 1) return;
  event.preventDefault();
  event.stopPropagation();
  saveButton.click();
}, {passive: false});
// Button activation must not also trigger the editor's canvas shortcuts.
for (const type of ['keydown', 'keyup']) {
  saveButton.addEventListener(type, event => {
    if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
  });
}


function send(message) {
  if (native) native.postMessage(JSON.stringify(message));
  else window.parent.postMessage(message, '*');
}

function downloadPng(blob) {
  const anchor = document.createElement('a');
  const url = URL.createObjectURL(blob);
  anchor.href = url;
  anchor.download = `Klecks-${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const info = document.createElement('div');
info.textContent = 'Klecks © bitbof · MIT · github.com/bitbof/klecks';
const licenses = document.createElement('button');
licenses.type = 'button';
licenses.className = 'kl-button';
licenses.addEventListener('click', () => showLicensesDialog());
info.append(document.createElement('br'), licenses);
const klecks = new EmbedWrapper({
  aboutEl: info,
  embedUrl: 'about:blank',
  onSubmit: async (onSuccess, onError) => {
    if (completeExport) return;
    saveButton.disabled = true;
    completeExport = saved => {
      completeExport = undefined;
      saveButton.disabled = false;
      if (saved) onSuccess();
      else onError();
    };
    try {
      const png = await klecks.getPNG();
      if (png.size === 0 || png.size > 8 * 1024 * 1024) throw new Error('Invalid PNG size');
      if (!native) {
        downloadPng(png);
        completeExport(true);
        send({type: 'saved'});
        return;
      }
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = reject;
        reader.readAsDataURL(png);
      });
      send({type: 'export', data});
    } catch {
      completeExport(false);
      send({type: 'save-error'});
    }
  },
});

window.easyOpenKlecks = {
  finishExport: saved => completeExport?.(saved),
  checkExit: () => {
    if (completeExport) send({type: 'exit-deferred'});
    else send({type: 'exit', changed: !window.dispatchEvent(new Event('beforeunload', {cancelable: true}))});
  },
};

window.addEventListener('message', event => {
  if (!native && event.source === window.parent && event.data === 'easyopen:check-exit') {
    window.easyOpenKlecks.checkExit();
  }
});

window.addEventListener('easyopen:help', () => {
  const dialog = document.createElement('dialog');
  dialog.className = 'easyopen-help';
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = document.documentElement.lang === 'ko' ? '도움말 닫기' : 'Close help';
  button.addEventListener('click', () => dialog.close());
  const frame = document.createElement('iframe');
  frame.title = 'Klecks Help';
  frame.setAttribute('sandbox', '');
  frame.srcdoc = help;
  dialog.append(button, frame);
  dialog.addEventListener('close', () => dialog.remove(), {once: true});
  document.body.append(dialog);
  dialog.showModal();
});

// The embedded editor may contain links in third-party credit text. Open no documents from them.
document.addEventListener('click', event => {
  const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
  if (link && !link.getAttribute('href').startsWith('#') && !(link.download && link.href.startsWith('blob:'))) {
    event.preventDefault();
  }
}, true);

const loading = new MutationObserver(() => {
  if (document.querySelector('.loading-screen-error')) {
    loading.disconnect();
    send({type: 'load-error'});
  } else if (!document.getElementById('loading-screen') && document.querySelector('canvas')) {
    loading.disconnect();
    const korean = document.documentElement.lang === 'ko';
    saveButton.textContent = korean ? 'PNG 저장' : 'Save PNG';
    licenses.textContent = korean ? '오픈소스 라이선스' : 'Open-source licenses';
    document.body.append(saveButton);
    send({type: 'ready'});
  }
});
loading.observe(document.body, {childList: true, attributes: true, subtree: true});

klecks.openProject({
  width: 1024,
  height: 1024,
  layers: [{name: 'Background', opacity: 1, image: {fill: '#ffffff'}}],
});
