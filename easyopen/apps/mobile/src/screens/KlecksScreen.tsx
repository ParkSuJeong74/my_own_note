import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Modal, Platform, Pressable, SafeAreaView, Text, View} from 'react-native';
import type {KlecksMessage} from '../klecks';
import {styles} from '../ui/styles';
import {KlecksEditor} from './KlecksEditor';

export function KlecksScreen({onClose}: {onClose: () => void}) {
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [saveNotice, setSaveNotice] = useState<'saved' | 'error' | null>(null);
  const [saving, setSaving] = useState(false);
  const [exitCheck, setExitCheck] = useState(0);
  const [confirmExit, setConfirmExit] = useState(false);
  const pendingExit = useRef(false);
  const opened = useRef(false);

  const onMessage = useCallback((message: KlecksMessage) => {
    if (message.type === 'ready') {
      opened.current = true;
      setState('ready');
    } else if (message.type === 'load-error') {
      setState('failed');
    } else if (message.type === 'save-error') {
      setSaveNotice('error');
    } else if (message.type === 'saved') {
      setSaveNotice('saved');
    } else if (message.type === 'exit-deferred') {
      pendingExit.current = false;
    } else if (message.type === 'exit' && pendingExit.current) {
      pendingExit.current = false;
      if (message.changed) setConfirmExit(true);
      else onClose();
    }
  }, [onClose]);

  useEffect(() => {
    if (state !== 'loading') return;
    const timeout = setTimeout(() => setState('failed'), 15_000);
    return () => clearTimeout(timeout);
  }, [state]);

  useEffect(() => {
    if (!exitCheck) return;
    const timeout = setTimeout(() => {
      if (pendingExit.current) {
        pendingExit.current = false;
        setConfirmExit(true);
      }
    }, 1000);
    return () => clearTimeout(timeout);
  }, [exitCheck]);

  function requestClose() {
    if (saving || pendingExit.current) return;
    if (confirmExit) setConfirmExit(false);
    else if (state === 'ready') {
      pendingExit.current = true;
      setExitCheck(check => check + 1);
    } else if (opened.current) setConfirmExit(true);
    else onClose();
  }

  function updateSaving(next: boolean) {
    if (next) setSaveNotice(null);
    setSaving(next);
  }

  return <Modal animationType="slide" presentationStyle="fullScreen" visible onRequestClose={requestClose}>
    <SafeAreaView style={styles.webSafe} accessibilityViewIsModal>
      <View style={styles.webHeader}>
        <View style={styles.flex1}>
          <Text accessibilityRole="header" style={styles.webTitle}>Klecks</Text>
          <Text style={styles.webAddress}>bitbof · MIT</Text>
        </View>
        <Pressable style={styles.closeButton} accessibilityRole="button" accessibilityLabel="Klecks 닫기"
          accessibilityState={{disabled: saving}} disabled={saving} onPress={requestClose}>
          <Text style={styles.closeLabel}>닫기  ×</Text>
        </Pressable>
      </View>
      <View style={styles.webView}>
        <KlecksEditor exitCheck={exitCheck} onMessage={onMessage} onSaving={updateSaving}/>
        {saveNotice && <Text accessibilityRole="alert" pointerEvents="none" style={styles.klecksStatus}>
          {saveNotice === 'error' ? 'PNG를 저장하지 못했어요. 다시 시도해 주세요.' :
            Platform.OS === 'web' ? 'PNG 다운로드를 시작했어요.' : 'PNG를 저장했어요.'}
        </Text>}
        {state !== 'ready' && <View style={styles.klecksOverlay}>
          {state === 'loading' ? <ActivityIndicator accessibilityLabel="Klecks 여는 중"/> :
            <Text accessibilityRole="alert" style={styles.emptyTitle}>Klecks를 열지 못했어요. 닫고 다시 열어 주세요.</Text>}
        </View>}
        {confirmExit && <View style={styles.klecksOverlay} accessibilityViewIsModal>
          <Text accessibilityRole="header" style={styles.emptyTitle}>저장하지 않은 그림을 닫을까요?</Text>
          <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={() => setConfirmExit(false)}>
            <Text style={styles.primaryLabel}>계속 그리기</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.secondaryButton} onPress={onClose}>
            <Text style={styles.secondaryLabel}>저장하지 않고 닫기</Text>
          </Pressable>
        </View>}
      </View>
    </SafeAreaView>
  </Modal>;
}
