import React, {useEffect, useRef, useState} from 'react';
import {Asset} from 'expo-asset';
import {readKlecksMessage, type KlecksEditorProps} from '../klecks';

const bundle = require('../../assets/opensource/klecks.html');

// The web preview uses the same pinned editor in an opaque-origin iframe.
export function KlecksEditor({exitCheck, onMessage}: KlecksEditorProps) {
  const [html, setHtml] = useState<string>();
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(Asset.fromModule(bundle).uri, {signal: controller.signal}).then(response => {
      if (!response.ok) throw new Error('Klecks bundle missing');
      return response.text();
    }).then(setHtml).catch(() => {
      if (!controller.signal.aborted) onMessage({type: 'load-error'});
    });
    return () => controller.abort();
  }, [onMessage]);

  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.origin !== 'null' || event.source !== frame.current?.contentWindow) return;
      const message = readKlecksMessage(event.data);
      if (message && message.type !== 'export') onMessage(message);
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [onMessage]);

  useEffect(() => {
    if (exitCheck) frame.current?.contentWindow?.postMessage('easyopen:check-exit', '*');
  }, [exitCheck]);

  if (!html) return null;
  return <iframe ref={frame} title="Klecks 편집기" srcDoc={html} sandbox="allow-scripts allow-downloads"
    style={{flex: 1, width: '100%', minHeight: 0, border: 0}}/>;
}
