import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

const HeartRateContext = createContext(null);
const HR_SERVICE = 0x180d;
const HR_CHAR = 0x2a37;

export function useHeartRate() {
  return useContext(HeartRateContext);
}

export default function HeartRateProvider({ api, children }) {
  const [sessions, setSessions] = useState([]);
  const [dev, setDev] = useState(null);
  const [live, setLive] = useState(null);
  const [chart, setChart] = useState([]);
  const [rec, setRec] = useState(null);
  const [err, setErr] = useState(null);
  const [connecting, setConnecting] = useState(false);
  const chartRef = useRef([]);
  const recRef = useRef(null);
  const devRef = useRef(null);
  const saveTimer = useRef(null);
  const connectingRef = useRef(false);

  const loadSessions = useCallback(async () => {
    try { setSessions(await api.hrList()); } catch { setSessions([]); }
  }, [api]);

  const persist = useCallback(() => {
    const item = recRef.current;
    if (item) {
      api.hrSave({
        id: item.id, name: item.name, started_at: item.started_at,
        samples: JSON.stringify(item.samples),
      });
    }
  }, [api]);

  useEffect(() => {
    loadSessions();
    const beforeUnload = () => persist();
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      clearInterval(saveTimer.current);
      persist();
    };
  }, [loadSessions, persist]);

  const onSample = useCallback(({ bpm, at }) => {
    setLive({ bpm, at });
    chartRef.current = [...chartRef.current.slice(-89), { bpm, t: at }];
    setChart(chartRef.current);
    if (recRef.current) {
      recRef.current.samples.push({ t: at, bpm });
      if (recRef.current.samples.length % 10 === 0) persist();
    }
  }, [persist]);

  const connect = useCallback(async ({ autoRecord = false } = {}) => {
    if (connectingRef.current || devRef.current) return devRef.current;
    setErr(null);
    connectingRef.current = true;
    setConnecting(true);
    try {
      if (!navigator.bluetooth) throw new Error('当前环境不支持 Web Bluetooth');
      let device;
      try {
        device = await navigator.bluetooth.requestDevice({
          filters: [
            { namePrefix: 'Mi Smart Band' }, { namePrefix: 'Mi Band' },
            { namePrefix: 'Xiaomi' }, { namePrefix: 'Redmi' },
            { services: [HR_SERVICE] },
          ],
          optionalServices: ['heart_rate'],
        });
      } catch (e2) {
        const msg = String(e2 && e2.message || '').toLowerCase();
        if (e2 && (e2.name === 'NotFoundError' || e2.code === 'NotFoundError' ||
            msg.includes('cancelled') || msg.includes('canceled') ||
            (msg.includes('requestdevice') && msg.includes('chooser')))) {
          setErr('未选择手环，已取消连接');
          return null;
        }
        throw e2;
      }
      const server = await device.gatt.connect();
      const svc = await server.getPrimaryService('heart_rate');
      const characteristic = await svc.getCharacteristic(HR_CHAR);
      await characteristic.startNotifications();
      characteristic.addEventListener('characteristicvaluechanged', (event) => {
        const value = event.target.value;
        const flags = value.getUint8(0);
        const bpm = (flags & 0x01) ? value.getUint16(1, true) : value.getUint8(1);
        onSample({ bpm, at: Date.now() });
      });
      device.addEventListener('gattserverdisconnected', () => {
        devRef.current = null;
        setDev(null);
        setLive(null);
        setErr('手环已断开');
      });
      devRef.current = device;
      setDev(device);
      if (autoRecord) await startRecord();
      return device;
    } catch (e2) {
      setErr('连接失败：' + (e2 && (e2.message || e2.name) || '未知错误'));
      return null;
    } finally {
      connectingRef.current = false;
      setConnecting(false);
    }
  }, [onSample]);

  const startRecord = useCallback(async (name = '') => {
    if (recRef.current) return recRef.current;
    const item = await api.hrSave({
      name: name || (devRef.current ? `心率记录 · ${devRef.current.name}` : '心率记录') + ' ' + new Date().toLocaleString(),
      started_at: Date.now(), samples: '[]',
    });
    recRef.current = { id: item.id, name: item.name, started_at: item.started_at, samples: [] };
    setRec(recRef.current);
    clearInterval(saveTimer.current);
    saveTimer.current = setInterval(persist, 5000);
    return recRef.current;
  }, [api, persist]);

  const stopAndSave = useCallback(async () => {
    const item = recRef.current;
    clearInterval(saveTimer.current);
    saveTimer.current = null;
    if (!item) return null;
    const saved = await api.hrSave({
      id: item.id, name: item.name, started_at: item.started_at,
      ended_at: Date.now(), samples: JSON.stringify(item.samples),
    });
    recRef.current = null;
    setRec(null);
    await loadSessions();
    return saved;
  }, [api, loadSessions]);

  const disconnect = useCallback(async () => {
    try { devRef.current?.gatt.disconnect(); } catch {}
    devRef.current = null;
    setDev(null);
    setLive(null);
    // 断开后不要再持续落库：停掉 5s 定时器并保存当前进度
    clearInterval(saveTimer.current);
    saveTimer.current = null;
    persist();
  }, [persist]);

  const connectAndRecord = useCallback(async (name = '') => {
    const device = await connect();
    if (device && !recRef.current) await startRecord(name);
    return device;
  }, [connect, startRecord]);

  const value = {
    sessions, dev, live, chart, rec, err, connecting,
    connected: !!dev,
    recording: !!rec,
    connect, disconnect, startRecord, stopAndSave, connectAndRecord,
    setErr, loadSessions,
  };

  return <HeartRateContext.Provider value={value}>{children}</HeartRateContext.Provider>;
}