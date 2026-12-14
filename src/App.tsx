import React, { useEffect, useRef, useState } from 'react';
import {
  OpenWorldEngine,
  type HudSnapshot,
  type WeaponSlot,
} from './world/engine';
import { BRIDGE_X0, BRIDGE_X1, BRIDGE_ZS, ROAD_XS, ROAD_ZS } from './world/noise';

const INITIAL_HUD: HudSnapshot = {
  hp: 100,
  armor: 50,
  st: 100,
  cash: 500,
  wanted: 0,
  wantedBlink: false,
  weapon: 'assault',
  ammo: { pistol: 64, assault: 150, sniper: 24 },
  aiming: false,
  driving: false,
  vehicleName: '',
  speedKmh: 0,
  headlights: false,
  sirenOn: false,
  radioName: 'VICE WAVE FM',
  thirdPerson: true,
  day: 1,
  timeStr: '09:30',
  isNight: false,
  posX: -11,
  posZ: 9,
  yawDeg: 0,
  districtName: 'LOS VICE DOWNTOWN',
  promptText: '',
  objectiveText: '高速道路のジャンプ台でスタントジャンプを決める',
  isTouch: false,
  running: false,
  damageFlash: false,
  nightFactor: 0,
  radarBlips: [],
};

const WEAPON_LABELS: Record<WeaponSlot, string> = {
  fist: '素手',
  pistol: 'ピストル',
  assault: 'アサルト',
  sniper: 'スナイパー',
};

function RadarMinimap({ hud }: { hud: HudSnapshot }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.52;
    const scale = 1.15;

    ctx.clearRect(0, 0, w, h);

    // Base coastal ground
    ctx.fillStyle = '#182128';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((hud.yawDeg * Math.PI) / 180);
    ctx.translate(-hud.posX * scale, -hud.posZ * scale);

    // River & Lake approx
    ctx.fillStyle = '#184e5e';
    ctx.fillRect(58 * scale, -200 * scale, 18 * scale, 400 * scale);
    ctx.beginPath();
    ctx.arc(-124 * scale, 108 * scale, 28 * scale, 0, Math.PI * 2);
    ctx.fill();

    // City district blocks
    ctx.fillStyle = '#24303a';
    ctx.fillRect(-78 * scale, -78 * scale, 108 * scale, 156 * scale);

    // Asphalt roads
    ctx.fillStyle = '#4c5761';
    for (const rx of ROAD_XS) {
      ctx.fillRect((rx - 4.8) * scale, -84 * scale, 9.6 * scale, 168 * scale);
    }
    for (const rz of ROAD_ZS) {
      ctx.fillRect(-84 * scale, (rz - 4.8) * scale, 128 * scale, 9.6 * scale);
    }
    for (const bz of BRIDGE_ZS) {
      ctx.fillRect(BRIDGE_X0 * scale, (bz - 4.8) * scale, (BRIDGE_X1 - BRIDGE_X0) * scale, 9.6 * scale);
    }

    // Blips
    for (const b of hud.radarBlips) {
      const bx = b.x * scale;
      const bz = b.z * scale;
      if (b.kind === 'car') {
        ctx.fillStyle = '#d5dde3';
        ctx.fillRect(bx - 2.5, bz - 2.5, 5, 5);
      } else if (b.kind === 'cop') {
        ctx.fillStyle = Math.floor(Date.now() / 220) % 2 === 0 ? '#ff3b4e' : '#3388ff';
        ctx.beginPath();
        ctx.arc(bx, bz, 3.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.kind === 'paynspray') {
        ctx.fillStyle = '#26e5ff';
        ctx.beginPath();
        ctx.arc(bx, bz, 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.kind === 'ammo') {
        ctx.fillStyle = '#f5a623';
        ctx.fillRect(bx - 3.5, bz - 3.5, 7, 7);
      } else if (b.kind === 'ramp') {
        ctx.fillStyle = '#f5d024';
        ctx.beginPath();
        ctx.arc(bx, bz, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();

    // Wanted flashing radar tint
    if (hud.wanted > 0 && !hud.wantedBlink) {
      ctx.fillStyle =
        Math.floor(Date.now() / 260) % 2 === 0 ? 'rgba(220,38,38,0.14)' : 'rgba(37,99,235,0.14)';
      ctx.fillRect(0, 0, w, h);
    }

    // Player heading chevron at radar center
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#091016';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [hud]);

  return (
    <canvas
      ref={canvasRef}
      width={176}
      height={110}
      className="block w-[144px] h-[90px] sm:w-[176px] sm:h-[110px] rounded-sm"
    />
  );
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<OpenWorldEngine | null>(null);
  const stickRef = useRef<HTMLDivElement | null>(null);
  const nubRef = useRef<HTMLDivElement | null>(null);
  const stickIdRef = useRef<number | null>(null);
  const lookStateRef = useRef<{ id: number | null; lx: number; ly: number }>({
    id: null,
    lx: 0,
    ly: 0,
  });

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [started, setStarted] = useState(false);
  const [deadInfo, setDeadInfo] = useState<{
    cashLost: number;
    wantedPeak: number;
    takedowns: number;
  } | null>(null);
  const [toast, setToast] = useState('');
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [starTick, setStarTick] = useState(0);

  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const engine = new OpenWorldEngine(mount, {
      onHud: (snapshot) => setHud(snapshot),
      onToast: (msg) => {
        setToast(msg);
        if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = window.setTimeout(() => setToast(''), 2400);
      },
      onDead: (cashLost, wantedPeak, takedowns) =>
        setDeadInfo({ cashLost, wantedPeak, takedowns }),
      onContextLost: (lost) => setContextLost(lost),
    });
    engineRef.current = engine;

    const onKeyH = (e: KeyboardEvent) => {
      if (!e.repeat && e.code === 'KeyH') setHudCollapsed((prev) => !prev);
    };
    window.addEventListener('keydown', onKeyH);

    return () => {
      window.removeEventListener('keydown', onKeyH);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (hud.wanted === 0) return;
    const id = window.setInterval(() => setStarTick((t) => (t + 1) % 2), 280);
    return () => window.clearInterval(id);
  }, [hud.wanted]);

  const handleStart = () => {
    setStarted(true);
    engineRef.current?.startGame();
  };

  const handleRespawn = () => {
    setDeadInfo(null);
    engineRef.current?.respawn();
  };

  const updateStick = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    const nub = nubRef.current;
    if (!el || !nub) return;
    const r = el.getBoundingClientRect();
    const dx = clientX - (r.left + r.width / 2);
    const dy = clientY - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    const k = Math.min(1, 48 / (len || 1));
    const jx = (dx * k) / 48;
    const jy = (dy * k) / 48;
    nub.style.transform = `translate(${jx * 40}px, ${jy * 40}px)`;
    engineRef.current?.setJoystick(jx, jy);
  };

  const resetStick = () => {
    stickIdRef.current = null;
    if (nubRef.current) nubRef.current.style.transform = '';
    engineRef.current?.setJoystick(0, 0);
  };

  const weaponSlots: Array<{ slot: WeaponSlot; key: string; label: string; ammo?: number }> = [
    { slot: 'fist', key: '1', label: '素手' },
    { slot: 'pistol', key: '2', label: 'ピストル', ammo: hud.ammo.pistol },
    { slot: 'assault', key: '3', label: 'アサルト', ammo: hud.ammo.assault },
    { slot: 'sniper', key: '4', label: 'スナイパー', ammo: hud.ammo.sniper },
  ];

  const activeAmmoText =
    hud.weapon === 'fist' ? 'MELEE' : String(hud.ammo[hud.weapon]);

  return (
    <div
      className="relative w-full h-full overflow-hidden bg-[#0a0f14]"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Dedicated WebGL Mount */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full" />

      {/* Night, Sniper Scope & Damage Overlays */}
      <div
        className="fixed inset-0 pointer-events-none transition-opacity duration-300"
        style={{
          background: 'radial-gradient(transparent 58%, rgba(4, 6, 18, 0.36))',
          opacity: hud.nightFactor,
        }}
      />
      <div
        className="fixed inset-0 pointer-events-none transition-opacity duration-150"
        style={{
          background:
            hud.weapon === 'sniper'
              ? 'radial-gradient(circle, transparent 34%, rgba(3, 6, 9, 0.92) 72%)'
              : 'radial-gradient(circle, transparent 48%, rgba(4, 7, 10, 0.58) 88%)',
          opacity: hud.aiming && !hud.driving && hud.weapon !== 'fist' ? 1 : 0,
        }}
      />
      <div
        className="fixed inset-0 pointer-events-none transition-opacity duration-150"
        style={{
          background: 'radial-gradient(transparent 44%, rgba(205, 24, 34, 0.62))',
          opacity: hud.damageFlash ? 1 : 0,
        }}
      />

      {/* WebGL Context Lost */}
      {contextLost && (
        <div className="fixed inset-0 z-30 grid place-items-center bg-[#0a0f14]/95 p-6 text-center">
          <div className="max-w-sm border border-white/15 rounded-2xl bg-[#111820] p-6">
            <h2 className="font-display text-lg font-bold text-white">描画を一時停止しました</h2>
            <p className="mt-2 text-sm text-[#a9b8c4]">
              ページを再読み込みするとゲームに復帰できます。
            </p>
            <button
              onClick={() => window.location.reload()}
              className="mt-4 w-full rounded-xl bg-[#f2f4f7] py-2.5 text-sm font-bold text-[#10151c]"
            >
              再読み込み
            </button>
          </div>
        </div>
      )}

      {/* Active GTA HUD */}
      {started && (
        <div className="fixed inset-0 pointer-events-none z-10">
          {/* Top-Left District & Objective */}
          <div className="absolute top-[max(env(safe-area-inset-top,0px),14px)] left-5">
            <div className="font-display text-sm font-extrabold tracking-[0.16em] text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
              LOS VICE BAY
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#e6edf2] drop-shadow-[0_1px_5px_rgba(0,0,0,0.95)] font-mono-num">
              <span className="text-[#ff8aa1]">{hud.districtName}</span>
              <span aria-hidden="true">·</span>
              <span>{hud.timeStr}</span>
              <span aria-hidden="true">·</span>
              <span>DAY {hud.day}</span>
            </div>
            <div className="mt-1.5 text-xs font-medium text-[#d4dee6] drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)] max-w-[300px]">
              {hud.objectiveText}
            </div>
          </div>

          {/* Top-Right GTA Cluster: Wanted Stars, Cash, Weapon */}
          <div className="absolute top-[max(env(safe-area-inset-top,0px),14px)] right-5 text-right drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
            {/* Wanted Stars */}
            <div className="flex items-center justify-end gap-1" aria-label={`Wanted level ${hud.wanted}`}>
              {[1, 2, 3, 4, 5].map((n) => {
                const active = n <= hud.wanted;
                const blinkOff = active && hud.wantedBlink && starTick === 1;
                const starColor = !active
                  ? 'rgba(255,255,255,0.22)'
                  : blinkOff
                    ? 'rgba(255,255,255,0.28)'
                    : hud.wantedBlink
                      ? '#f8fafc'
                      : starTick === 0
                        ? '#ff4757'
                        : '#3b82f6';
                return (
                  <svg
                    key={n}
                    viewBox="0 0 24 24"
                    className="w-5 h-5"
                    fill={starColor}
                    stroke="#090d12"
                    strokeWidth="1.4"
                  >
                    <path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z" />
                  </svg>
                );
              })}
            </div>

            {/* Cash */}
            <div className="mt-1 font-mono-num text-2xl font-extrabold tracking-tight text-[#57d972]">
              ${hud.cash.toLocaleString()}
            </div>

            {/* Active Weapon & Ammo */}
            {!hud.driving && (
              <div className="mt-0.5 flex items-center justify-end gap-2 text-xs font-bold text-white font-mono-num">
                <span className="text-[#c5d1db]">{WEAPON_LABELS[hud.weapon]}</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#ffe28a]">{activeAmmoText}</span>
              </div>
            )}
          </div>

          {/* Center Reticle / Sniper Scope */}
          {!hud.driving && (
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
              {hud.aiming && hud.weapon === 'sniper' ? (
                <div className="relative w-28 h-28 flex items-center justify-center">
                  <div className="absolute inset-x-0 top-1/2 h-[1px] bg-black/80" />
                  <div className="absolute inset-y-0 left-1/2 w-[1px] bg-black/80" />
                  <div className="w-2 h-2 rounded-full bg-[#ff3b30]" />
                </div>
              ) : hud.aiming && hud.weapon !== 'fist' ? (
                <div className="relative w-7 h-7 flex items-center justify-center">
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1.5px] h-2 bg-white/95" />
                  <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[1.5px] h-2 bg-white/95" />
                  <div className="absolute left-0 top-1/2 -translate-y-1/2 h-[1.5px] w-2 bg-white/95" />
                  <div className="absolute right-0 top-1/2 -translate-y-1/2 h-[1.5px] w-2 bg-white/95" />
                  <div className="w-1 h-1 rounded-full bg-[#ff5252]" />
                </div>
              ) : (
                <div className="w-1.5 h-1.5 rounded-full bg-white/90 ring-1 ring-black/70" />
              )}
            </div>
          )}

          {/* Contextual Prompt */}
          {hud.promptText && (
            <div className="absolute left-1/2 top-[60%] -translate-x-1/2 whitespace-nowrap rounded-lg bg-[#090e14]/90 border border-white/25 px-3.5 py-1.5 text-xs font-bold text-white">
              {hud.promptText}
            </div>
          )}

          {/* Toast */}
          {toast && (
            <div className="absolute left-1/2 top-[22%] -translate-x-1/2 text-center text-base font-extrabold tracking-wide text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
              {toast}
            </div>
          )}

          {/* Bottom-Left GTA Minimap Radar + Health / Armor / Stamina Stack */}
          {!hudCollapsed && !hud.isTouch && (
            <div className="absolute left-5 bottom-5 border-2 border-[#1b242d] bg-[#0b1116] p-1 shadow-2xl">
              <RadarMinimap hud={hud} />
              <div className="mt-1 grid grid-cols-3 gap-1">
                <div className="h-2 bg-black/70 overflow-hidden">
                  <div
                    className="h-full bg-[#4ec968] transition-[width] duration-150"
                    style={{ width: `${hud.hp}%` }}
                  />
                </div>
                <div className="h-2 bg-black/70 overflow-hidden">
                  <div
                    className="h-full bg-[#45a8ed] transition-[width] duration-150"
                    style={{ width: `${hud.armor}%` }}
                  />
                </div>
                <div className="h-2 bg-black/70 overflow-hidden">
                  <div
                    className="h-full bg-[#e6bc47] transition-[width] duration-150"
                    style={{ width: `${hud.st}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Touch compact top-left bars */}
          {hud.isTouch && (
            <div className="absolute left-5 top-[calc(env(safe-area-inset-top,0px)+66px)] w-[124px] space-y-1">
              <div className="h-1.5 bg-black/60 overflow-hidden rounded-full">
                <div className="h-full bg-[#4ec968]" style={{ width: `${hud.hp}%` }} />
              </div>
              <div className="h-1.5 bg-black/60 overflow-hidden rounded-full">
                <div className="h-full bg-[#45a8ed]" style={{ width: `${hud.armor}%` }} />
              </div>
            </div>
          )}

          {/* Bottom-Center Dock */}
          <div className="absolute bottom-[max(env(safe-area-inset-bottom,0px),14px)] left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 pointer-events-auto">
            {!hud.isTouch && (
              <button
                onClick={() => setHudCollapsed((v) => !v)}
                className="text-[10px] font-medium text-[#b8c4cf] hover:text-white bg-[#0b1016]/85 border border-white/15 rounded-md px-2.5 py-0.5 transition-colors whitespace-nowrap"
              >
                {hudCollapsed ? 'HUDを表示 [H]' : 'HUDを隠す [H]'}
              </button>
            )}

            {!hudCollapsed && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl bg-[#0a0f15]/90 border border-white/15 px-2.5 py-2">
                {hud.driving ? (
                  <>
                    <div className="min-w-[110px] rounded-lg border border-white/15 bg-[#121a24] px-3 py-1 text-center">
                      <div className="font-mono-num text-sm font-extrabold text-white">
                        {hud.speedKmh}{' '}
                        <span className="text-[10px] font-semibold text-[#98a8b8]">km/h</span>
                      </div>
                      <div className="text-[10px] text-[#ff8aa1] font-semibold whitespace-nowrap">
                        {hud.vehicleName}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.cycleRadio()}
                      className="rounded-lg border border-white/20 bg-[#151e29] hover:bg-[#1e2a38] px-3 py-2 text-[11px] font-semibold text-[#e6edf5] whitespace-nowrap transition-colors"
                    >
                      {hud.radioName} {!hud.isTouch ? '[R]' : ''}
                    </button>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.toggleHeadlights()}
                      className={`rounded-lg border px-3 py-2 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                        hud.headlights
                          ? 'border-[#ffe28a]/60 bg-[#3d3416] text-[#fff1b8]'
                          : 'border-white/20 bg-[#151e29] hover:bg-[#1e2a38] text-[#e6edf5]'
                      }`}
                    >
                      ライト {hud.headlights ? 'ON' : 'OFF'} {!hud.isTouch ? '[L]' : ''}
                    </button>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.interact()}
                      className="rounded-lg border border-white/20 bg-[#151e29] hover:bg-[#1e2a38] px-3 py-2 text-[11px] font-semibold text-[#e6edf5] whitespace-nowrap transition-colors"
                    >
                      降りる {!hud.isTouch ? '[E]' : ''}
                    </button>
                    {!hud.isTouch && (
                      <button
                        type="button"
                        onClick={() => engineRef.current?.toggleView()}
                        className="rounded-lg border border-white/20 bg-[#151e29] hover:bg-[#1e2a38] px-3 py-2 text-[11px] font-semibold text-[#e6edf5] whitespace-nowrap transition-colors"
                      >
                        {hud.thirdPerson ? '運転席 [V]' : '追従視点 [V]'}
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    {weaponSlots.map((w) => {
                      const active = hud.weapon === w.slot;
                      return (
                        <button
                          key={w.slot}
                          type="button"
                          onClick={() => engineRef.current?.selectWeapon(w.slot)}
                          className={`min-w-[66px] rounded-lg border px-2.5 py-1.5 text-center transition-colors cursor-pointer ${
                            active
                              ? 'border-[#ff758f]/80 bg-[#2a1a24] text-white'
                              : 'border-white/15 bg-[#121a24] hover:bg-[#1a2533] text-[#c2ced9]'
                          }`}
                        >
                          <div className="font-mono-num text-xs font-bold">
                            {w.ammo !== undefined ? w.ammo : 'MELEE'}
                          </div>
                          <div className="text-[10px] whitespace-nowrap">
                            {w.label} {!hud.isTouch ? `[${w.key}]` : ''}
                          </div>
                        </button>
                      );
                    })}

                    {!hud.isTouch && (
                      <>
                        <div className="h-7 w-px bg-white/15 mx-1" />
                        <button
                          type="button"
                          onClick={() => engineRef.current?.toggleView()}
                          className="rounded-lg border border-white/20 bg-[#151e29] hover:bg-[#1e2a38] px-3 py-2 text-[11px] font-semibold text-[#e6edf5] whitespace-nowrap transition-colors"
                        >
                          {hud.thirdPerson ? '一人称 [V]' : '三人称 [V]'}
                        </button>
                        <button
                          type="button"
                          onClick={() => engineRef.current?.toggleFullscreen()}
                          className="rounded-lg border border-white/20 bg-[#151e29] hover:bg-[#1e2a38] px-3 py-2 text-[11px] font-semibold text-[#e6edf5] whitespace-nowrap transition-colors"
                        >
                          全画面
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Touch UI */}
      {started && hud.isTouch && (
        <div className="fixed inset-0 pointer-events-none z-10">
          <div
            ref={stickRef}
            onPointerDown={(e) => {
              stickIdRef.current = e.pointerId;
              e.currentTarget.setPointerCapture(e.pointerId);
              updateStick(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (e.pointerId === stickIdRef.current) updateStick(e.clientX, e.clientY);
            }}
            onPointerUp={resetStick}
            onPointerCancel={resetStick}
            className="absolute left-6 bottom-[calc(env(safe-area-inset-bottom,0px)+86px)] w-[116px] h-[116px] rounded-full border border-white/35 bg-[#0a0f15]/55 pointer-events-auto"
          >
            <div
              ref={nubRef}
              className="absolute left-[34px] top-[34px] w-[46px] h-[46px] rounded-full bg-white/65 border border-white/75"
            />
          </div>

          <div
            onPointerDown={(e) => {
              lookStateRef.current = { id: e.pointerId, lx: e.clientX, ly: e.clientY };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const st = lookStateRef.current;
              if (e.pointerId === st.id) {
                engineRef.current?.addLookDelta(
                  (e.clientX - st.lx) * 0.006,
                  (e.clientY - st.ly) * 0.004,
                );
                st.lx = e.clientX;
                st.ly = e.clientY;
              }
            }}
            onPointerUp={() => {
              lookStateRef.current.id = null;
            }}
            onPointerCancel={() => {
              lookStateRef.current.id = null;
            }}
            className="absolute right-0 top-[14%] w-1/2 h-[46%] pointer-events-auto"
          />

          {hud.driving ? (
            <div className="absolute right-4 bottom-[calc(env(safe-area-inset-bottom,0px)+86px)] grid grid-cols-2 gap-2 pointer-events-auto">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  engineRef.current?.toggleHeadlights();
                }}
                className={`w-[68px] h-[48px] rounded-xl border border-white/35 text-[11px] font-bold ${
                  hud.headlights ? 'bg-[#ffe28a] text-[#10151c]' : 'bg-[#0a0f15]/85 text-white'
                }`}
              >
                LIGHT
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  engineRef.current?.interact();
                }}
                className="w-[68px] h-[48px] rounded-xl border border-white/35 bg-[#0a0f15]/85 text-[11px] font-bold text-white"
              >
                EXIT
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  engineRef.current?.cycleRadio();
                }}
                className="w-[68px] h-[46px] rounded-xl border border-white/35 bg-[#0a0f15]/85 text-[11px] font-bold text-white"
              >
                RADIO
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  engineRef.current?.toggleView();
                }}
                className="w-[68px] h-[46px] rounded-xl border border-white/35 bg-[#0a0f15]/85 text-[11px] font-bold text-white"
              >
                VIEW
              </button>
            </div>
          ) : (
            <div className="absolute right-4 bottom-[calc(env(safe-area-inset-bottom,0px)+86px)] grid grid-cols-2 gap-2 pointer-events-auto">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  engineRef.current?.switchWeapon();
                }}
                className="w-[68px] h-[44px] rounded-xl border border-white/35 bg-[#0a0f15]/85 text-[11px] font-bold text-white"
              >
                WEAPON
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  engineRef.current?.toggleAim();
                }}
                className={`w-[68px] h-[44px] rounded-xl border border-white/35 text-[11px] font-bold ${
                  hud.aiming ? 'bg-[#ffe28a] text-[#10151c]' : 'bg-[#0a0f15]/85 text-white'
                }`}
              >
                AIM
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  engineRef.current?.triggerJump();
                }}
                className="w-[68px] h-[44px] rounded-xl border border-white/35 bg-[#0a0f15]/85 text-[11px] font-bold text-white"
              >
                JUMP
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  engineRef.current?.toggleRun();
                }}
                className={`w-[68px] h-[44px] rounded-xl border border-white/35 text-[11px] font-bold ${
                  hud.running ? 'bg-[#ff758f] text-[#10151c]' : 'bg-[#0a0f15]/85 text-white'
                }`}
              >
                RUN
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  engineRef.current?.interact();
                }}
                className="w-[68px] h-[44px] rounded-xl border border-white/35 bg-[#0a0f15]/85 text-[11px] font-bold text-white"
              >
                ACT
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  engineRef.current?.setFiring(true);
                }}
                onPointerUp={() => engineRef.current?.setFiring(false)}
                onPointerCancel={() => engineRef.current?.setFiring(false)}
                className="w-[68px] h-[44px] rounded-xl border border-[#ff758f]/60 bg-[#3a1621]/90 text-[11px] font-bold text-white"
              >
                FIRE
              </button>
            </div>
          )}
        </div>
      )}

      {/* WASTED Screen */}
      {deadInfo && (
        <div className="fixed inset-0 z-30 grid place-items-center bg-[#140508]/88 p-5">
          <div className="w-full max-w-[420px] rounded-2xl border border-[#ff4d6d]/35 bg-[#0d1118] p-7 text-center shadow-2xl">
            <div className="font-display text-5xl font-extrabold tracking-widest text-[#ff4d6d]">
              WASTED
            </div>
            <p className="mt-3 text-sm text-[#c4cdd6] font-mono-num">
              最高手配度：★{deadInfo.wantedPeak}　撃破：{deadInfo.takedowns}　治療費：-${deadInfo.cashLost}
            </p>
            <button
              type="button"
              onClick={handleRespawn}
              className="mt-6 w-full rounded-xl bg-[#f2f4f7] py-3.5 text-xs font-extrabold tracking-wider text-[#10151c] hover:bg-white transition-colors cursor-pointer"
            >
              病院前で復活する
            </button>
          </div>
        </div>
      )}

      {/* GTA Title Overlay */}
      {!started && (
        <div className="fixed inset-0 z-20 grid place-items-center bg-gradient-to-b from-[#0b0e18]/55 to-[#080b12]/90 p-5">
          <div className="w-full max-w-[500px] rounded-2xl border border-white/20 bg-[#0c1119]/95 p-7 shadow-2xl">
            <div className="text-[11px] font-bold tracking-[0.22em] text-[#ff758f]">
              GRAND OPEN WORLD SANDBOX
            </div>
            <h1 className="font-display mt-2 text-4xl sm:text-5xl font-extrabold leading-[0.95] tracking-tight text-white text-balance">
              LOS VICE
              <br />
              <span className="bg-gradient-to-r from-[#ff758f] to-[#ffbe6b] bg-clip-text text-transparent">
                SANDBOX
              </span>
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-[#c4cdd6]">
              ネオンきらめく海岸都市と高速道路を自由に駆け巡れ。スーパーカーや警察車両を乗り回し、ピストル・アサルト・スナイパーで戦い、★5の警察追跡から逃げ切れ。
            </p>
            <button
              type="button"
              onClick={handleStart}
              className="mt-5 w-full rounded-xl bg-gradient-to-r from-[#ff758f] to-[#ff9e6d] py-3.5 text-sm font-extrabold tracking-wider text-[#10131a] hover:brightness-105 transition-all cursor-pointer"
            >
              街に出る →
            </button>
            <div className="mt-4 text-[11px] leading-relaxed text-[#92a2b3]">
              PC：WASD移動・運転 / Shiftダッシュ / Space跳ぶ・ハンドブレーキ / 左クリック発射（長押し連射） / 右クリック照準 / 1〜4・Q 武器切替 / E 車に乗降・奪う・補給 / L ライト / R ラジオ / V 視点切替
              <br />
              スマホ：左スティック移動・操舵 / 右スワイプ視点 / FIRE=発射 / AIM=照準 / ACT=乗車・補給
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
