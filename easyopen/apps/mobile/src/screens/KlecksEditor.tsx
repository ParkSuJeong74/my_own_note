import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Asset} from 'expo-asset';
import {Directory, File} from 'expo-file-system';
import {Platform} from 'react-native';
import {WebView} from 'react-native-webview';
import {isAllowedKlecksMessageSource, isAllowedKlecksNavigation, isKlecksPickerCancellation, klecksPngName, readKlecksMessage, type KlecksEditorProps} from '../klecks';
import {styles} from '../ui/styles';

const bundle = require('../../assets/opensource/klecks.html');
const loadError = {type: 'load-error'} as const;

export function KlecksEditor({exitCheck, onMessage, onSaving}: KlecksEditorProps) {
  const [html, setHtml] = useState<string>();
  const webView = useRef<WebView<unknown>>(null);
  const saving = useRef(false);
  const source = useMemo(() => html ? {html, baseUrl: 'about:blank'} : undefined, [html]);

  useEffect(() => {
    let active = true;
    void Asset.fromModule(bundle).downloadAsync().then(asset => {
      if (!asset.localUri) throw new Error('Klecks bundle missing');
      return new File(asset.localUri).text();
    }).then(document => {
      if (active) setHtml(document);
    }).catch(() => {
      if (active) onMessage(loadError);
    });
    return () => {active = false;};
  }, [onMessage]);

  useEffect(() => {
    if (exitCheck) webView.current?.injectJavaScript('window.easyOpenKlecks?.checkExit(); true;');
  }, [exitCheck]);

  async function handleMessage(url: string, raw: string) {
    if (!isAllowedKlecksMessageSource(url, Platform.OS)) return;
    const message = readKlecksMessage(raw);
    if (!message) return;
    if (message.type !== 'export') {
      onMessage(message);
      return;
    }
    if (saving.current) return;

    saving.current = true;
    onSaving(true);
    let saved = false;
    let file: File | undefined;
    try {
      const folder = await Directory.pickDirectoryAsync();
      file = folder.createFile(klecksPngName(), 'image/png');
      await file.write(message.data, {encoding: 'base64'});
      saved = true;
      onMessage({type: 'saved'});
    } catch (error) {
      if (!isKlecksPickerCancellation(error)) {
        try { file?.delete(); } catch { /* The system may have revoked the folder grant. */ }
        onMessage({type: 'save-error'});
      }
    } finally {
      webView.current?.injectJavaScript(`window.easyOpenKlecks?.finishExport(${saved}); true;`);
      saving.current = false;
      onSaving(false);
    }
  }

  if (!source) return null;
  return <WebView<unknown> ref={webView} style={styles.webView} source={source} accessibilityLabel="Klecks 편집기"
    originWhitelist={['*']}
    onShouldStartLoadWithRequest={request => isAllowedKlecksNavigation(request.url, request.isTopFrame)}
    onMessage={event => void handleMessage(event.nativeEvent.url, event.nativeEvent.data)}
    onError={() => onMessage(loadError)}
    onContentProcessDidTerminate={() => onMessage(loadError)}
    onRenderProcessGone={() => onMessage(loadError)}
    allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
    javaScriptCanOpenWindowsAutomatically={false} setSupportMultipleWindows={false} thirdPartyCookiesEnabled={false}
    mixedContentMode="never" allowsLinkPreview={false} mediaCapturePermissionGrantType="deny"/>
}
