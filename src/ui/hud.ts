import {
  formatGamepadButton,
  formatKeyLabel,
  type GamepadAction,
  type GamepadBindings,
  type GamepadLayout,
  type KeyAction,
  type KeyBindings,
} from '../input/controller';
import type { LobbySlot, RoomStateMsg } from '../net/onlineClient';
import { CLASH_ROUTES, COMBO_ROUTES, EVO_SEGMENTS_REQUIRED, FORMS } from '../sim/data';
import type { AiDifficulty, ClashAnchorSlot, ClashState, FighterState, FormId, GameMode, QtePrompt, SimEvent } from '../sim/types';

interface FloatingText {
  x: number;
  y: number;
  z: number;
  text: string;
  color: string;
  scale: number;
  ttl: number;
  maxTtl: number;
}

interface Announcement {
  text: string;
  color: string;
  ttl: number;
}

export interface HudCallbacks {
  onSelectMode: (mode: GameMode) => void;
  onReset: () => void;
  onGrantResonance: () => void;
  onCycleForm: () => void;
  onToggleMute: (muted: boolean) => void;
  onToggleCamera: () => void;
  onCycleDifficulty: () => AiDifficulty;
  onStartLocal: (mode: GameMode, diff: AiDifficulty, nickname: string) => void;
  onOnlineEnterMain: (serverUrl: string, name: string) => void;
  onOnlineSetMode: (mode: '1v1' | '2v2') => void;
  onOnlineSpectate: () => void;
  onOnlineKickSlot: (slotId: string) => void;
  onOnlineClaimHost: () => void;
  onOnlineTransferHost: (token: string) => void;
  onOnlineStart: () => void;
  onOnlineRestart: () => void;
  onOnlineReturnLobby: () => void;
  onOnlineSetBot: (slotId: string, enabled: boolean, diff: AiDifficulty) => void;
  onOnlineSwitchSlot: (slotId: string) => void;
  onOnlineSetStartConfig: (startAdvanced?: boolean, slotId?: string, startForm?: FormId) => void;
  getKeyBindings: () => KeyBindings;
  onSetKeyBinding: (action: KeyAction, code: string) => void;
  onResetKeyBindings: () => void;
  onSetRebinding: (active: boolean) => void;
  getGamepadBindings: () => GamepadBindings;
  onSetGamepadBinding: (action: GamepadAction, btnIdx: number) => void;
  onResetGamepadBindings: () => void;
  snapshotGamepadButtons: () => void;
  pollPressedGamepadButton: () => number | null;
  getGamepadLayout: () => GamepadLayout;
  getEffectiveGamepadStyle: () => 'xbox' | 'ps';
  onSetGamepadLayout: (pref: GamepadLayout) => void;
}

const GP_ACTION_LABELS: { action: GamepadAction; label: string }[] = [
  { action: 'attack', label: '普攻' },
  { action: 'ranged', label: '远程' },
  { action: 'parry', label: '格挡/弹反' },
  { action: 'dash', label: '突进' },
  { action: 'dodge', label: '闪避/起身' },
  { action: 'ult', label: '大招' },
  { action: 'evo', label: '变身进化' },
  { action: 'rechoose', label: '重选职业' },
  { action: 'clash', label: '连招待读 (RB)' },
  { action: 'switchTarget', label: '切换目标' },
  { action: 'toggleLock', label: '开关锁敌' },
  { action: 'toggleCam', label: '自由视角' },
  { action: 'reset', label: '重开对局' },
];

const KEY_ACTION_LABELS: { action: KeyAction; label: string }[] = [
  { action: 'up', label: '向前移动' },
  { action: 'down', label: '向后移动' },
  { action: 'left', label: '向左移动' },
  { action: 'right', label: '向右移动' },
  { action: 'attack', label: '普攻 (A)' },
  { action: 'ranged', label: '远程 (X)' },
  { action: 'parry', label: '格挡/弹反 (Y)' },
  { action: 'dash', label: '突进 (B)' },
  { action: 'dodge', label: '闪避/起身 (LT)' },
  { action: 'ult', label: '大招 (RT)' },
  { action: 'evo', label: '变身进化 (L3)' },
  { action: 'rechoose', label: '重选职业 (R3)' },
  { action: 'clash', label: '连招待读 (RB)' },
  { action: 'switchTarget', label: '切换目标 (LB)' },
  { action: 'toggleLock', label: '开关锁敌 (→)' },
  { action: 'toggleCam', label: '自由视角 (↑)' },
  { action: 'reset', label: '重开对局 (↓)' },
];

const START_FORM_OPTIONS: { value: FormId; label: string }[] = [
  { value: 'mortal', label: '素体' },
  { value: 'prometheus_1', label: '火神·1阶' },
  { value: 'zeus_1', label: '雷神·1阶' },
  { value: 'poseidon_1', label: '海神·1阶' },
  { value: 'hecate_1', label: '巫神·1阶' },
  { value: 'prometheus_2', label: '火神·2阶' },
  { value: 'zeus_2', label: '雷神·2阶' },
  { value: 'poseidon_2', label: '海神·2阶' },
  { value: 'hecate_2', label: '巫神·2阶' },
];

const KEY_HINT: Record<string, string> = {
  A: 'J (手柄A)',
  X: 'U/K (手柄X)',
  Y: 'I (手柄Y)',
  B: 'O/L (手柄B)',
  LT: '空格 (手柄LT)',
  RT: 'R (手柄RT)',
};

export class Hud {
  private root: HTMLElement;
  private topbarLeft: HTMLElement;
  private topbarRight: HTMLElement;
  private gpPill: HTMLElement;
  private modeTrainBtn: HTMLButtonElement;
  private mode1Btn: HTMLButtonElement;
  private mode2Btn: HTMLButtonElement;
  private qteLayer: HTMLElement;
  private clashLayer: HTMLElement;
  private bannerStack: HTMLElement;
  private bottomLeft: HTMLElement;
  private routeDrawer: HTMLElement;
  private skillDock: HTMLElement;
  private toggleRoutesBtn: HTMLButtonElement;
  private floatLayer: HTMLElement;
  private winLayer: HTMLElement;
  private divineFlash: HTMLElement;
  private cineTop: HTMLElement;
  private cineBot: HTMLElement;
  private cineBanner: HTMLElement;
  private cineTitleEl: HTMLElement;
  private cineSubEl: HTMLElement;
  private cineDescEl: HTMLElement;
  private roundBanner: HTMLElement;
  private roundBannerText: HTMLElement;
  private diffBtn: HTMLButtonElement;
  private lobbyOverlay: HTMLElement;
  private keysOverlay!: HTMLElement;
  private keysOpen = false;
  private keysTab: 'keyboard' | 'gamepad' = 'keyboard';
  private awaitingKeyAction: KeyAction | null = null;
  private awaitingGpAction: GamepadAction | null = null;
  private gpRebindRaf: number | null = null;
  private lobbyOpen = true;
  private lobbyMode: GameMode = 'training';
  private lobbyBotDiff: AiDifficulty = 'rookie';
  private lobbyOnlineMode = false;
  private playerNickname = (() => {
    try {
      return localStorage.getItem('myth_breaker_nickname') || '';
    } catch {
      return '';
    }
  })();
  private onlineServerUrl =
    typeof window !== 'undefined' &&
    (window.location.protocol === 'http:' || window.location.protocol === 'https:') &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1' &&
    !window.location.hostname.endsWith('.vercel.app')
      ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`
      : 'wss://frp-sea.com:36857';
  private onlineCustomUrl = false;
  private onlineState: RoomStateMsg | null = null;
  private onlineError = '';
  private onlineClientId: string | null = null;
  private onlinePlayerToken = '';
  private inOnlineMatch = false;
  private isOnlineHost = false;
  private lobbyBtn!: HTMLButtonElement;
  private resetBtn!: HTMLButtonElement;
  private winRetryBtn!: HTMLButtonElement;
  private winLobbyBtn!: HTMLButtonElement;
  private activeDevice: 'keyboard' | 'gamepad' = 'keyboard';
  private cb: HudCallbacks;
  private flashAlpha = 0;

  private floats: FloatingText[] = [];
  private announcements: Announcement[] = [];
  private guideOpen = false;
  private menuOpen = false;
  private topbarEl!: HTMLElement;
  private centerMenuBtn!: HTMLButtonElement;
  private centerMenuDrawer!: HTMLElement;
  private muted = false;
  private lastWinnerTeam: -1 | 0 | 1 = -1;
  private cdShakeTimers: Record<string, number> = {};

  constructor(root: HTMLElement, cb: HudCallbacks) {
    this.root = root;
    this.cb = cb;
    this.root.innerHTML = `
      <div class="divine-flash"></div>
      <div class="cine-bar top"></div>
      <div class="cine-bar bottom"></div>
      <div class="cine-banner"><div class="cine-sub"></div><div class="cine-title"></div><div class="cine-desc"></div></div>
      <div class="round-banner"><div class="round-banner-text">WAIT...</div></div>
      <div class="lobby-overlay"></div>
      <div class="lobby-overlay keys-overlay" style="display:none;z-index:85"></div>
      <div class="float-layer"></div>
      <div class="topbar">
        <div class="team-col left"></div>
        <div class="center-ctrl">
          <div class="mode-btns compact-bar">
            <button class="btn" data-action="lobby" title="打开开始大厅 / 选队 / 添加人机 / 跨地联机">大厅</button>
            <button class="btn" data-action="menu" title="模式 / 按键 / 视角 / 音效 / 测试工具">菜单 ▾</button>
            <button class="btn" data-action="rst">重开</button>
          </div>
          <div class="top-menu-drawer" style="display:none">
            <div class="menu-row">
              <button class="btn" data-action="mt" title="木桩靶子不会攻击或打断，安心练习连招与神明进化">练习场</button>
              <button class="btn" data-action="m1">1v1</button>
              <button class="btn" data-action="m2">2v2</button>
            </div>
            <div class="menu-row">
              <button class="btn" data-action="cam" title="方向键↑ / 键C：切换锁定视角与自由360°环绕视角">视角:锁定</button>
              <button class="btn" data-action="diff" title="切换机器人难度">AI:新手</button>
              <button class="btn" data-action="mute" title="开关打击音效">音效开</button>
              <button class="btn" data-action="keys" title="自定义键盘/手柄按键">按键</button>
            </div>
            <div class="menu-row">
              <button class="btn" data-action="res" title="测试用：立刻拉满你的共鸣值">满共鸣</button>
              <button class="btn" data-action="form" title="测试用：一键轮换预览各神明形态">换神预览</button>
            </div>
            <div class="gp-pill" style="margin-top:4px;text-align:center"></div>
          </div>
        </div>
        <div class="team-col right"></div>
      </div>
      <div class="banner-stack" style="display:none"></div>
      <div class="qte-overlay"></div>
      <div class="bottom-left"></div>
      <div class="float-layer"></div>
      <div class="clash-layer"></div>
      <div class="bottom-right">
        <div class="route-drawer" style="display:none"></div>
        <div style="display:flex;gap:5px;align-items:stretch">
          <div class="skill-dock"></div>
          <button class="btn" id="toggle-routes" style="height:46px;padding:0 10px;font-size:10px">连招</button>
        </div>
      </div>
      <div class="win-overlay" style="display:none"></div>
    `;

    this.topbarEl = this.root.querySelector('.topbar')!;
    this.topbarLeft = this.root.querySelector('.team-col.left')!;
    this.topbarRight = this.root.querySelector('.team-col.right')!;
    this.centerMenuBtn = this.root.querySelector('[data-action="menu"]')!;
    this.centerMenuDrawer = this.root.querySelector('.top-menu-drawer')!;
    this.centerMenuBtn.onclick = (e) => {
      e.stopPropagation();
      this.menuOpen = !this.menuOpen;
      this.centerMenuDrawer.style.display = this.menuOpen ? 'flex' : 'none';
      this.centerMenuBtn.textContent = this.menuOpen ? '菜单 ▴' : '菜单 ▾';
      this.centerMenuBtn.classList.toggle('active', this.menuOpen);
    };
    this.gpPill = this.root.querySelector('.gp-pill')!;
    this.modeTrainBtn = this.root.querySelector('[data-action="mt"]')!;
    this.mode1Btn = this.root.querySelector('[data-action="m1"]')!;
    this.mode2Btn = this.root.querySelector('[data-action="m2"]')!;
    this.qteLayer = this.root.querySelector('.qte-overlay')!;
    this.clashLayer = this.root.querySelector('.clash-layer')!;
    this.bannerStack = this.root.querySelector('.banner-stack')!;
    this.bottomLeft = this.root.querySelector('.bottom-left')!;
    this.routeDrawer = this.root.querySelector('.route-drawer')!;
    this.skillDock = this.root.querySelector('.skill-dock')!;
    this.toggleRoutesBtn = this.root.querySelector('#toggle-routes')!;
    this.toggleRoutesBtn.onclick = () => {
      this.guideOpen = !this.guideOpen;
      this.routeDrawer.style.display = this.guideOpen ? 'block' : 'none';
      this.toggleRoutesBtn.textContent = this.guideOpen ? '收起' : '连招';
      this.toggleRoutesBtn.classList.toggle('active', this.guideOpen);
    };
    this.floatLayer = this.root.querySelector('.float-layer')!;
    this.divineFlash = this.root.querySelector('.divine-flash')!;
    this.cineTop = this.root.querySelector('.cine-bar.top')!;
    this.cineBot = this.root.querySelector('.cine-bar.bottom')!;
    this.cineBanner = this.root.querySelector('.cine-banner')!;
    this.roundBanner = this.root.querySelector('.round-banner')!;
    this.roundBannerText = this.root.querySelector('.round-banner-text')!;
    this.lobbyOverlay = this.root.querySelector('.lobby-overlay')!;
    this.keysOverlay = this.root.querySelector('.keys-overlay')!;
    this.root.querySelector('[data-action="keys"]')!.addEventListener('click', () => {
      this.openKeySettings();
    });
    window.addEventListener('keydown', (e) => {
      if (!this.awaitingKeyAction) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        this.awaitingKeyAction = null;
        this.cb.onSetRebinding(false);
        this.renderKeySettings();
        return;
      }
      this.cb.onSetKeyBinding(this.awaitingKeyAction, e.code);
      this.awaitingKeyAction = null;
      this.cb.onSetRebinding(false);
      this.renderKeySettings();
    }, true);
    this.cineTitleEl = this.root.querySelector('.cine-title')!;
    this.cineSubEl = this.root.querySelector('.cine-sub')!;
    this.cineDescEl = this.root.querySelector('.cine-desc')!;
    this.winLayer = this.root.querySelector('.win-overlay')!;
    this.winLayer.innerHTML = `
      <div class="win-title"></div>
      <div style="display:flex;gap:12px">
        <button class="btn active" style="font-size:16px;padding:10px 26px" id="win-retry">再来一局</button>
        <button class="btn" style="font-size:16px;padding:10px 26px" id="win-lobby">回到选队</button>
      </div>
    `;
    this.winRetryBtn = this.winLayer.querySelector('#win-retry')!;
    this.winLobbyBtn = this.winLayer.querySelector('#win-lobby')!;
    this.winRetryBtn.addEventListener('click', () => {
      if (this.inOnlineMatch) {
        if (this.isOnlineHost) cb.onOnlineRestart();
      } else {
        cb.onReset();
      }
    });
    this.winLobbyBtn.addEventListener('click', () => {
      if (this.inOnlineMatch) {
        if (this.isOnlineHost) cb.onOnlineReturnLobby();
      } else {
        this.openLobby();
      }
    });

    this.modeTrainBtn.onclick = () => cb.onSelectMode('training');
    this.mode1Btn.onclick = () => cb.onSelectMode('1v1');
    this.mode2Btn.onclick = () => cb.onSelectMode('2v2');
    this.lobbyBtn = this.root.querySelector('[data-action="lobby"]')!;
    this.resetBtn = this.root.querySelector('[data-action="rst"]')!;
    this.lobbyBtn.addEventListener('click', () => {
      if (this.inOnlineMatch) {
        if (this.isOnlineHost) cb.onOnlineReturnLobby();
        return;
      }
      this.openLobby();
    });
    this.renderLobby();
    this.resetBtn.addEventListener('click', () => {
      if (this.inOnlineMatch) {
        if (this.isOnlineHost) cb.onOnlineRestart();
        return;
      }
      cb.onReset();
    });
    this.root.querySelector('[data-action="res"]')!.addEventListener('click', () => cb.onGrantResonance());
    this.root.querySelector('[data-action="form"]')!.addEventListener('click', () => cb.onCycleForm());
    this.root.querySelector('[data-action="cam"]')!.addEventListener('click', () => cb.onToggleCamera());
    this.diffBtn = this.root.querySelector('[data-action="diff"]') as HTMLButtonElement;
    const diffLabels: Record<AiDifficulty, string> = { rookie: 'AI:新手', normal: 'AI:中等', hard: 'AI:困难' };
    this.diffBtn.onclick = () => {
      const next = cb.onCycleDifficulty();
      this.syncDifficultyBtn(next);
      this.lobbyBotDiff = next;
    };
    void diffLabels;
    const muteBtn = this.root.querySelector('[data-action="mute"]') as HTMLButtonElement;
    muteBtn.onclick = () => {
      this.muted = !this.muted;
      cb.onToggleMute(this.muted);
      muteBtn.textContent = this.muted ? '静音' : '音效';
    };
  }

  public pushEvents(events: SimEvent[]): void {
    for (const ev of events) {
      if (ev.kind === 'cd_blocked') {
        if (ev.fighterId === 'p1' && ev.text) {
          this.cdShakeTimers[ev.text] = 22; // ~0.37s unmistakable shake + red highlight!
        }
        continue;
      }
      const hex = `#${ev.colorHex.toString(16).padStart(6, '0')}`;
      if (ev.text) {
        this.floats.push({
          x: ev.x,
          y: ev.y + 0.5,
          z: ev.z,
          text: ev.text,
          color: hex,
          scale: ev.scale ?? 1,
          ttl: 56,
          maxTtl: 56,
        });
      }
      if (
        ev.kind === 'perfect_dodge' ||
        ev.kind === 'evo_segment' ||
        ev.kind === 'evo_complete' ||
        ev.kind === 'bond_trigger' ||
        ev.kind === 'escape_success' ||
        ev.kind === 'fire_burst_escape' ||
        ev.kind === 'water_blink' ||
        ev.kind === 'evo_rechoose' ||
        ev.kind === 'element_reaction' ||
        ev.kind === 'red_flash' ||
        ev.kind === 'clash_start' ||
        ev.kind === 'clash_win' ||
        ev.kind === 'clash_escape' ||
        ev.kind === 'clash_timeout'
      ) {
        this.announcements.unshift({ text: ev.text ?? '', color: hex, ttl: 165 });
        if (this.announcements.length > 3) this.announcements.pop();
        if (ev.kind === 'evo_complete' || ev.kind === 'bond_trigger') {
          this.flashAlpha = 0.26;
          this.divineFlash.style.background = `radial-gradient(circle, rgba(255,255,255,0.45) 0%, ${hex}44 45%, transparent 78%)`;
        } else if (ev.kind === 'evo_segment') {
          this.flashAlpha = 0.14;
          this.divineFlash.style.background = `radial-gradient(circle, ${hex}3a 0%, transparent 70%)`;
        }
      }
    }
  }

  private renderFighterCard(f: FighterState, isFocused: boolean): string {
    const form = FORMS[f.form];
    const hpPct = Math.max(0, Math.min(100, (f.hp / f.maxHp) * 100));
    const shPct = Math.max(0, Math.min(100, (f.shieldHp / f.maxHp) * 100));
    const resPct = Math.max(0, Math.min(100, f.resonance));
    const isLowHp = f.hp > 0 && f.hp <= 300;
    const beat = isLowHp ? 0.5 + 0.5 * Math.sin(performance.now() * 0.011) : 0;
    const cardLowStyle = isLowHp
      ? `border-color:rgba(255,${Math.round(46 + beat * 30)},${Math.round(85 + beat * 20)},${(0.65 + beat * 0.35).toFixed(2)});box-shadow:0 0 ${(6 + beat * 14).toFixed(1)}px rgba(255,46,85,${(0.28 + beat * 0.52).toFixed(2)}), inset 0 0 ${(6 + beat * 12).toFixed(1)}px rgba(255,46,85,${(0.18 + beat * 0.32).toFixed(2)})`
      : '';
    const barLowStyle = isLowHp
      ? `box-shadow:0 0 ${(5 + beat * 10).toFixed(1)}px rgba(255,46,85,${(0.4 + beat * 0.5).toFixed(2)});filter:brightness(${(1 + beat * 0.42).toFixed(2)})`
      : '';
    const hpColor = isLowHp
      ? 'linear-gradient(90deg,#dc2626,#ff2e55,#fb7185)'
      : f.team === 0
        ? 'linear-gradient(90deg,#0ea5e9,#38bdf8)'
        : 'linear-gradient(90deg,#e11d48,#fb7185)';

    const dots = Array.from({ length: EVO_SEGMENTS_REQUIRED })
      .map((_, i) => `<span class="seg-dot ${i < f.evoSegmentsDone ? 'done' : ''}"></span>`)
      .join('');

    return `
      <div class="fighter-card ${isFocused ? 'focused' : ''} ${isLowHp ? 'low-hp' : ''}" style="${cardLowStyle}">
        <div class="card-head">
          <strong>${f.name}</strong>
          <span class="form-badge" style="color:${form.cssColor}">${form.name}${form.tier > 0 ? ` · ${form.tier}阶` : ''}</span>
          <span style="${isLowHp ? 'color:#ff4d6d;font-weight:900' : ''}">${f.hp}/${f.maxHp}</span>
        </div>
        <div class="bar-wrap ${isLowHp ? 'low-hp' : ''}" style="${barLowStyle}">
          <div class="hp-fill" style="width:${hpPct}%;background:${hpColor}"></div>
          ${shPct > 0 ? `<div class="shield-fill" style="width:${shPct}%"></div>` : ''}
        </div>
        <div class="sub-row">
          <span style="font-size:10px;color:#94a3b8">共鸣</span>
          <div class="res-wrap"><div class="res-fill" style="width:${resPct}%"></div></div>
          <div class="seg-dots" title="分段进化进度（中断不清空）">${dots}</div>
        </div>
      </div>
    `;
  }

  private stopGpRebindLoop(): void {
    if (this.gpRebindRaf !== null) {
      cancelAnimationFrame(this.gpRebindRaf);
      this.gpRebindRaf = null;
    }
  }

  private startGpRebindLoop(): void {
    this.stopGpRebindLoop();
    this.cb.snapshotGamepadButtons();
    const tick = () => {
      if (!this.keysOpen || !this.awaitingGpAction) {
        this.gpRebindRaf = null;
        return;
      }
      const btn = this.cb.pollPressedGamepadButton();
      if (btn !== null) {
        this.cb.onSetGamepadBinding(this.awaitingGpAction, btn);
        this.awaitingGpAction = null;
        this.cb.onSetRebinding(false);
        this.renderKeySettings();
        return;
      }
      this.gpRebindRaf = requestAnimationFrame(tick);
    };
    this.gpRebindRaf = requestAnimationFrame(tick);
  }

  private openKeySettings(): void {
    this.keysOpen = true;
    this.awaitingKeyAction = null;
    this.awaitingGpAction = null;
    this.stopGpRebindLoop();
    this.cb.onSetRebinding(false);
    this.renderKeySettings();
  }

  private renderKeySettings(): void {
    this.keysOverlay.style.display = this.keysOpen ? 'flex' : 'none';
    if (!this.keysOpen) {
      this.stopGpRebindLoop();
      return;
    }
    const isGp = this.keysTab === 'gamepad';
    const gpStyle = this.cb.getEffectiveGamepadStyle();
    const gpLayout = this.cb.getGamepadLayout();
    const binds = this.cb.getKeyBindings();
    const gpBinds = this.cb.getGamepadBindings();
    const rows = isGp
      ? GP_ACTION_LABELS.map((item) => {
          const waiting = this.awaitingGpAction === item.action;
          return `
            <div class="slot-row" style="justify-content:space-between;gap:10px">
              <span>${item.label}</span>
              <button class="btn ${waiting ? 'active' : ''}" data-gp-rebind="${item.action}" style="min-width:108px">
                ${waiting ? '按手柄按键…' : formatGamepadButton(gpBinds[item.action], gpStyle)}
              </button>
            </div>`;
        }).join('')
      : KEY_ACTION_LABELS.map((item) => {
          const waiting = this.awaitingKeyAction === item.action;
          return `
            <div class="slot-row" style="justify-content:space-between;gap:10px">
              <span>${item.label}</span>
              <button class="btn ${waiting ? 'active' : ''}" data-rebind="${item.action}" style="min-width:96px">
                ${waiting ? '按任意键…' : formatKeyLabel(binds[item.action])}
              </button>
            </div>`;
        }).join('');
    this.keysOverlay.innerHTML = `
      <div class="lobby-card" style="max-width:640px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <div>
            <div class="lobby-title" style="font-size:20px">自定义按键设置</div>
            <div class="lobby-sub">${isGp ? '点击右侧按钮后按下手柄任意键绑定（左/右摇杆固定移动与旋转）' : '点击右侧按键按钮后按下新键即可生效（自动保存到本机，Esc 取消）'}</div>
          </div>
          <button class="btn" id="keys-close">关闭</button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button class="btn ${!isGp ? 'active' : ''}" data-keys-tab="keyboard">键盘按键</button>
          <button class="btn ${isGp ? 'active' : ''}" data-keys-tab="gamepad">手柄按键</button>
          ${
            isGp
              ? `<span style="margin-left:auto;font-size:11px;color:#94a3b8">图标风格:</span>
                 <button class="btn ${gpLayout === 'auto' ? 'active' : ''}" data-gp-layout="auto">自动(${gpStyle === 'ps' ? 'PS' : 'Xbox'})</button>
                 <button class="btn ${gpLayout === 'xbox' ? 'active' : ''}" data-gp-layout="xbox">Xbox</button>
                 <button class="btn ${gpLayout === 'ps' ? 'active' : ''}" data-gp-layout="ps">DualSense</button>`
              : ''
          }
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;max-height:54vh;overflow:auto">${rows}</div>
        <div style="display:flex;justify-content:flex-end;gap:8px">
          <button class="btn" id="keys-reset">${isGp ? '恢复默认手柄键位' : '恢复默认键盘键位'}</button>
        </div>
      </div>
    `;
    this.keysOverlay.querySelectorAll('[data-gp-layout]').forEach((el) => {
      el.addEventListener('click', () => {
        const pref = el.getAttribute('data-gp-layout') as GamepadLayout;
        if (pref === 'auto' || pref === 'xbox' || pref === 'ps') {
          this.cb.onSetGamepadLayout(pref);
          this.renderKeySettings();
        }
      });
    });
    this.keysOverlay.querySelectorAll('[data-keys-tab]').forEach((el) => {
      el.addEventListener('click', () => {
        this.keysTab = el.getAttribute('data-keys-tab') === 'gamepad' ? 'gamepad' : 'keyboard';
        this.awaitingKeyAction = null;
        this.awaitingGpAction = null;
        this.stopGpRebindLoop();
        this.cb.onSetRebinding(false);
        this.renderKeySettings();
      });
    });
    this.keysOverlay.querySelector('#keys-close')?.addEventListener('click', () => {
      this.keysOpen = false;
      this.awaitingKeyAction = null;
      this.awaitingGpAction = null;
      this.stopGpRebindLoop();
      this.cb.onSetRebinding(false);
      this.renderKeySettings();
    });
    this.keysOverlay.querySelector('#keys-reset')?.addEventListener('click', () => {
      if (isGp) this.cb.onResetGamepadBindings();
      else this.cb.onResetKeyBindings();
      this.awaitingKeyAction = null;
      this.awaitingGpAction = null;
      this.stopGpRebindLoop();
      this.cb.onSetRebinding(false);
      this.renderKeySettings();
    });
    this.keysOverlay.querySelectorAll('[data-rebind]').forEach((el) => {
      el.addEventListener('click', () => {
        this.awaitingKeyAction = el.getAttribute('data-rebind') as KeyAction;
        this.awaitingGpAction = null;
        this.stopGpRebindLoop();
        this.cb.onSetRebinding(true);
        this.renderKeySettings();
      });
    });
    this.keysOverlay.querySelectorAll('[data-gp-rebind]').forEach((el) => {
      el.addEventListener('click', () => {
        this.awaitingGpAction = el.getAttribute('data-gp-rebind') as GamepadAction;
        this.awaitingKeyAction = null;
        this.cb.onSetRebinding(true);
        this.renderKeySettings();
        this.startGpRebindLoop();
      });
    });
  }

  private getKbLabelMap(): Record<string, string> {
    const b = this.cb.getKeyBindings();
    return {
      A: formatKeyLabel(b.attack),
      X: formatKeyLabel(b.ranged),
      Y: formatKeyLabel(b.parry),
      B: formatKeyLabel(b.dash),
      LT: formatKeyLabel(b.dodge),
      RT: formatKeyLabel(b.ult),
      RB: formatKeyLabel(b.clash),
    };
  }

  private getGpLabelMap(): Record<string, string> {
    const gb = this.cb.getGamepadBindings();
    const st = this.cb.getEffectiveGamepadStyle();
    return {
      A: formatGamepadButton(gb.attack, st),
      X: formatGamepadButton(gb.ranged, st),
      Y: formatGamepadButton(gb.parry, st),
      B: formatGamepadButton(gb.dash, st),
      LT: formatGamepadButton(gb.dodge, st),
      RT: formatGamepadButton(gb.ult, st),
      RB: formatGamepadButton(gb.clash, st),
    };
  }

  private getActiveButtonLabelMap(): Record<string, string> {
    return this.activeDevice === 'keyboard' ? this.getKbLabelMap() : this.getGpLabelMap();
  }

  private renderQteBox(qte: QtePrompt): string {
    const pct = Math.max(0, Math.min(100, (qte.timer / qte.maxTimer) * 100));
    const secLeft = (qte.timer / 60).toFixed(1);
    const cls = qte.kind === 'escape' ? 'escape' : qte.kind === 'bond' ? 'bond' : '';
    const actMap = this.getActiveButtonLabelMap();
    const buttonsHtml = qte.buttons
      .map((b, i) => {
        const state = i < qte.index ? 'done' : i === qte.index ? 'current' : '';
        const disp = actMap[b] ?? b;
        return `<div class="qte-key ${state}" title="${KEY_HINT[b] ?? b}">${disp}</div>`;
      })
      .join('');

    const b = this.cb.getKeyBindings();
    const gb = this.cb.getGamepadBindings();
    const st = this.cb.getEffectiveGamepadStyle();
    const retryHint = this.activeDevice === 'keyboard' ? `按 ${formatKeyLabel(b.evo)}` : `按 ${formatGamepadButton(gb.evo, st)}`;
    const altHint = `按 ${actMap.A}/${actMap.X}/${actMap.Y}/${actMap.B}/${actMap.LT}`;
    return `
      <div class="qte-box ${cls}">
        <div class="qte-title">${qte.label} <span style="color:#fff;font-size:13px">(${secLeft}s)</span></div>
        <div class="qte-keys">${buttonsHtml}</div>
        <div class="qte-timer"><div style="width:${pct}%"></div></div>
        <div style="font-size:11px;color:#94a3b8;margin-top:6px">
          ${qte.kind === 'evo' ? `可边移动边按！按错/按闪避退出并保留已锁段数，再${retryHint}重试` : altHint}
        </div>
      </div>
    `;
  }

  public syncDifficultyBtn(diff: AiDifficulty): void {
    const diffLabels: Record<AiDifficulty, string> = { rookie: 'AI:新手', normal: 'AI:中等', hard: 'AI:困难' };
    this.diffBtn.textContent = diffLabels[diff];
    this.diffBtn.classList.toggle('active', diff === 'hard');
  }

  public setMatchControlState(inOnline: boolean, isHost: boolean): void {
    this.inOnlineMatch = inOnline;
    this.isOnlineHost = isHost;
    const locked = inOnline && !isHost;
    this.lobbyBtn.textContent = inOnline ? (isHost ? '回到选队' : '选队(房主)') : '大厅';
    this.lobbyBtn.disabled = locked;
    this.resetBtn.textContent = inOnline ? (isHost ? '重开' : '重开(房主)') : '重开';
    this.resetBtn.disabled = locked;
    this.winRetryBtn.textContent = inOnline ? (isHost ? '再来一局' : '等待房主重开') : '再来一局';
    this.winRetryBtn.disabled = locked;
    this.winLobbyBtn.textContent = inOnline ? (isHost ? '回到选队' : '等待房主') : '回到选队';
    this.winLobbyBtn.disabled = locked;
    this.modeTrainBtn.disabled = inOnline;
    this.mode1Btn.disabled = inOnline;
    this.mode2Btn.disabled = inOnline;
  }

  public openLobby(): void {
    this.lobbyOpen = true;
    this.renderLobby();
  }

  public setOnlineState(state: RoomStateMsg | null, clientId: string | null, err = '', token = ''): void {
    this.onlineState = state;
    this.onlineClientId = clientId;
    this.onlineError = err;
    if (token) this.onlinePlayerToken = token;
    if (this.lobbyOpen) this.renderLobby();
  }

  public closeLobby(): void {
    this.lobbyOpen = false;
    this.lobbyOverlay.style.display = 'none';
  }

  private renderLobby(): void {
    this.lobbyOverlay.style.display = this.lobbyOpen ? 'flex' : 'none';
    if (!this.lobbyOpen) return;

    const isOnline = this.lobbyOnlineMode;
    const room = this.onlineState;
    const isHost = Boolean(
      room &&
        (room.hostId === this.onlineClientId ||
          (room.hostToken && this.onlinePlayerToken && room.hostToken === this.onlinePlayerToken)),
    );
    const diffName: Record<AiDifficulty, string> = { rookie: '新手', normal: '中等', hard: '困难' };
    const isMeSlot = (s: LobbySlot) =>
      Boolean((this.onlinePlayerToken && s.token === this.onlinePlayerToken) || (this.onlineClientId && s.clientId === this.onlineClientId));

    const renderLocalSlots = (team: 0 | 1) => {
      if (this.lobbyMode === 'training' || this.lobbyMode === '1v1') {
        if (team === 0) return `<div class="slot-row"><span>你 · 觉醒者 (P1)</span><span style="color:#38bdf8">本地</span></div>`;
        return `<div class="slot-row"><span>${this.lobbyMode === 'training' ? '木桩靶子' : `人机 · ${diffName[this.lobbyBotDiff]}`}</span><span style="color:${this.lobbyMode === 'training' ? '#94a3b8' : '#fb7185'}">${this.lobbyMode === 'training' ? '靶子' : 'AI'}</span></div>`;
      }
      if (team === 0) {
        return `<div class="slot-row"><span>你 · 觉醒者 (P1)</span><span style="color:#38bdf8">队长</span></div><div class="slot-row"><span>人机队友 · ${diffName[this.lobbyBotDiff]}</span><span style="color:#38bdf8">AI</span></div>`;
      }
      return `<div class="slot-row"><span>敌方A · ${diffName[this.lobbyBotDiff]}</span><span style="color:#fb7185">AI</span></div><div class="slot-row"><span>敌方B · ${diffName[this.lobbyBotDiff]}</span><span style="color:#fb7185">AI</span></div>`;
    };

    const startAdv = Boolean(room?.startAdvanced);
    const formLabel = (id: FormId) => START_FORM_OPTIONS.find((o) => o.value === id)?.label ?? '素体';

    const renderOnlineSlots = (team: 0 | 1) => {
      if (!room) return `<div class="slot-row" style="color:#94a3b8">连接大厅中…</div>`;
      const mySlot = room.slots.find((x: LobbySlot) => isMeSlot(x));
      return room.slots
        .filter((s: LobbySlot) => s.team === team)
        .map((s: LobbySlot) => {
          const sf = (s.startForm ?? 'mortal') as FormId;
          const teamHasHuman = room.slots.some((x: LobbySlot) => x.team === s.team && x.kind === 'human');
          const canPickForm =
            startAdv &&
            ((s.kind === 'human' && isMeSlot(s)) ||
              (s.kind === 'bot' &&
                (Boolean(mySlot && mySlot.team === s.team) || (!teamHasHuman && isHost))));
          const formPick =
            startAdv && s.kind !== 'empty'
              ? canPickForm
                ? `<select class="lobby-input" style="padding:2px 4px;font-size:11px;min-width:86px" data-slot-form="${s.slotId}">
                    ${START_FORM_OPTIONS.map((o) => `<option value="${o.value}" ${o.value === sf ? 'selected' : ''}>${o.label}</option>`).join('')}
                  </select>`
                : `<span style="font-size:11px;color:#fde047">${formLabel(sf)}</span>`
              : '';
          const offlineTag = s.kind === 'human' && s.online === false ? ' <span style="color:#94a3b8;font-size:10px">(离线)</span>' : '';
          const badge =
            s.kind === 'human'
              ? isMeSlot(s)
                ? `<button class="btn" data-lobby="spectate" title="下场去观众席">去观战</button>`
                : isHost && s.online === false
                  ? `<button class="btn" data-slot-kick="${s.slotId}">移除</button>`
                  : isHost && s.token && s.online !== false
                    ? `<button class="btn" data-host-give="${s.token}" title="将房主权限转让给该玩家">设为房主</button>`
                    : `<span style="color:#38bdf8">${s.online === false ? '重连中' : '玩家'}</span>`
              : s.kind === 'bot'
                ? isHost
                  ? `<span style="display:flex;gap:4px">
                      <button class="btn" data-slot-bot-diff="${s.slotId}" data-cur-diff="${s.diff ?? 'normal'}" title="点击切换该人机难度">${diffName[s.diff ?? 'normal']}</button>
                      <button class="btn" data-slot-bot="${s.slotId}">移除</button>
                    </span>`
                  : `<span style="color:#fde047">AI·${diffName[s.diff ?? 'normal']}</span>`
                : isHost
                  ? `<span style="display:flex;gap:4px">
                      <button class="btn" data-slot-move="${s.slotId}">上场</button>
                      <button class="btn" data-slot-addbot="${s.slotId}">+人机</button>
                    </span>`
                  : `<button class="btn" data-slot-move="${s.slotId}">上场/换边</button>`;
          return `<div class="slot-row" style="gap:6px"><span style="flex:1">${s.name}${offlineTag}</span>${formPick}${badge}</div>`;
        })
        .join('');
    };
    const spectatorsHtml = (() => {
      if (!isOnline || !room) return '';
      const list = room.spectators ?? [];
      const chips = list.length > 0
        ? list
            .map(
              (sp) =>
                `<span style="padding:2px 8px;border-radius:999px;font-size:11px;background:rgba(30,41,59,0.85);border:1px solid ${sp.online ? '#94a3b8' : '#475569'};color:${sp.online ? '#e2e8f0' : '#64748b'}">${sp.name}${sp.token === this.onlinePlayerToken ? '(你)' : ''}${sp.online ? '' : '·离线'}</span>`,
            )
            .join('')
        : `<span style="font-size:11px;color:#64748b">暂无观众（满员后进入的玩家会自动坐这里）</span>`;
      return `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:6px 10px;border-radius:8px;background:rgba(15,23,42,0.62);border:1px solid rgba(148,163,184,0.22)"><span style="font-size:11px;font-weight:700;color:#cbd5e1">观众席:</span>${chips}</div>`;
    })();

    const diffSelectorHtml = `
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <span style="font-size:12px;color:#94a3b8">${isOnline ? '新加人机难度:' : '人机难度:'}</span>
        <button class="btn ${this.lobbyBotDiff === 'rookie' ? 'active' : ''}" data-pick-diff="rookie">新手（练习）</button>
        <button class="btn ${this.lobbyBotDiff === 'normal' ? 'active' : ''}" data-pick-diff="normal">中等（分身级）</button>
        <button class="btn ${this.lobbyBotDiff === 'hard' ? 'active' : ''}" data-pick-diff="hard">困难（满强度）</button>
      </div>
    `;

    this.lobbyOverlay.innerHTML = `
      <div class="lobby-card">
        <div>
          <div class="lobby-title">神陨裂隙 · MYTH BREAKER 3D</div>
          <div class="lobby-sub">选择模式与队伍 · 支持添加人机 & 跨地房间联机（公网 WebSocket/WSS）</div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span style="font-size:12px;color:#94a3b8">你的昵称:</span>
          <input class="lobby-input" id="player-nick" maxlength="12" value="${this.playerNickname.replace(/"/g, '&quot;')}" placeholder="输入昵称（显示在机体上方）" style="max-width:220px" />
          <button class="btn" data-lobby="keys">按键设置</button>
        </div>
        <div class="lobby-tabs">
          <button class="btn ${!isOnline && this.lobbyMode === 'training' ? 'active' : ''}" data-lobby-mode="training">练习场(靶子)</button>
          <button class="btn ${!isOnline && this.lobbyMode === '1v1' ? 'active' : ''}" data-lobby-mode="1v1">本地 1v1</button>
          <button class="btn ${!isOnline && this.lobbyMode === '2v2' ? 'active' : ''}" data-lobby-mode="2v2">本地 2v2</button>
          <button class="btn ${isOnline ? 'active' : ''}" data-lobby-mode="online">在线联机大厅</button>
        </div>
        ${
          isOnline
            ? `
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <span style="font-size:12px;color:#94a3b8">服务器:</span>
            <button class="btn ${!this.onlineCustomUrl && this.onlineServerUrl === 'wss://frp-sea.com:36857' ? 'active' : ''}" data-srv-preset="wss://frp-sea.com:36857">国内直连 (frp-sea.com:36857)</button>
            <button class="btn ${!this.onlineCustomUrl && this.onlineServerUrl === 'wss://god-fall-war.onrender.com' ? 'active' : ''}" data-srv-preset="wss://god-fall-war.onrender.com">海外云端 (Render)</button>
            <button class="btn ${!this.onlineCustomUrl && this.onlineServerUrl === 'ws://localhost:8080' ? 'active' : ''}" data-srv-preset="ws://localhost:8080">本地测试 (8080)</button>
            <button class="btn ${this.onlineCustomUrl ? 'active' : ''}" data-srv-custom="1">自定义</button>
            <button class="btn active" data-lobby="enter">${room ? '重新同步' : '进入大厅'}</button>
          </div>
          ${this.onlineCustomUrl ? `<div class="online-bar"><input class="lobby-input" id="srv-url" value="${this.onlineServerUrl}" placeholder="输入 wss:// 自定义服务器地址" /></div>` : ''}
          ${
            room
              ? `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px">
                  <span style="color:#fde047">${isHost ? '你是房主' : room.hostId ? '等待房主开始' : '房主离线'}</span>
                  ${!isHost && !room.hostId ? `<button class="btn active" data-lobby="claim-host">成为房主</button>` : ''}
                  <span style="color:#94a3b8;margin-left:6px">赛制:</span>
                  <button class="btn ${room.mode === '1v1' ? 'active' : ''}" data-online-mode="1v1" ${isHost ? '' : 'disabled'}>1v1</button>
                  <button class="btn ${room.mode === '2v2' ? 'active' : ''}" data-online-mode="2v2" ${isHost ? '' : 'disabled'}>2v2</button>
                  <span style="color:#94a3b8;margin-left:6px">开局形态:</span>
                  <button class="btn ${!startAdv ? 'active' : ''}" data-start-adv="0" ${isHost ? '' : 'disabled'}>素体开局</button>
                  <button class="btn ${startAdv ? 'active' : ''}" data-start-adv="1" ${isHost ? '' : 'disabled'}>转职开局</button>
                </div>`
              : ''
          }
          ${this.onlineError ? `<div style="font-size:12px;color:#fb7185">${this.onlineError}</div>` : ''}
        `
            : ''
        }
        ${isOnline || this.lobbyMode !== 'training' ? diffSelectorHtml : ''}
        <div class="lobby-teams">
          <div class="team-box"><div class="team-box-head">A 队（蓝方）</div>${isOnline ? renderOnlineSlots(0) : renderLocalSlots(0)}</div>
          <div class="team-box red"><div class="team-box-head">B 队（红方）</div>${isOnline ? renderOnlineSlots(1) : renderLocalSlots(1)}</div>
        </div>
        ${spectatorsHtml}
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px">
          <div style="font-size:11px;color:#94a3b8">开局相隔 8m · 1.5s 准备后开始 · 方向键→开关锁定 · ↑自由视角 · ↓重开</div>
          ${
            isOnline
              ? `<button class="lobby-start-btn" data-lobby="online-start" ${room && isHost ? '' : 'disabled'}>${room ? (isHost ? '开始联机对战' : '等待房主…') : '未进房间'}</button>`
              : `<button class="lobby-start-btn" data-lobby="local-start">开始战斗</button>`
          }
        </div>
      </div>
    `;

    this.lobbyOverlay.querySelectorAll('[data-lobby-mode]').forEach((el) => {
      el.addEventListener('click', () => {
        const m = el.getAttribute('data-lobby-mode');
        if (m === 'online') {
          this.lobbyOnlineMode = true;
          this.renderLobby();
          if (!this.onlineState) {
            const nick = (this.playerNickname || '').trim() || '觉醒者';
            this.cb.onOnlineEnterMain(this.onlineServerUrl.trim(), nick);
          }
        } else {
          this.lobbyOnlineMode = false;
          this.lobbyMode = (m as GameMode) || 'training';
          this.renderLobby();
        }
      });
    });
    this.lobbyOverlay.querySelectorAll('[data-srv-preset]').forEach((el) => {
      el.addEventListener('click', () => {
        const preset = el.getAttribute('data-srv-preset');
        if (preset) {
          this.onlineCustomUrl = false;
          this.onlineServerUrl = preset;
          this.renderLobby();
          const nick = (this.playerNickname || '').trim() || '觉醒者';
          this.cb.onOnlineEnterMain(preset, nick);
        }
      });
    });
    this.lobbyOverlay.querySelector('[data-srv-custom]')?.addEventListener('click', () => {
      this.onlineCustomUrl = true;
      this.renderLobby();
    });
    this.lobbyOverlay.querySelectorAll('[data-online-mode]').forEach((el) => {
      el.addEventListener('click', () => {
        const m = el.getAttribute('data-online-mode');
        if (m === '1v1' || m === '2v2') {
          this.cb.onOnlineSetMode(m);
        }
      });
    });
    this.lobbyOverlay.querySelector('#srv-url')?.addEventListener('input', (ev) => {
      this.onlineServerUrl = (ev.target as HTMLInputElement).value;
    });
    this.lobbyOverlay.querySelectorAll('[data-pick-diff]').forEach((el) => {
      el.addEventListener('click', () => {
        const d = el.getAttribute('data-pick-diff') as AiDifficulty | null;
        if (d === 'rookie' || d === 'normal' || d === 'hard') {
          this.lobbyBotDiff = d;
          this.syncDifficultyBtn(d);
          this.renderLobby();
        }
      });
    });
    this.lobbyOverlay.querySelectorAll('[data-start-adv]').forEach((el) => {
      el.addEventListener('click', () => {
        const adv = el.getAttribute('data-start-adv') === '1';
        this.cb.onOnlineSetStartConfig(adv);
      });
    });
    this.lobbyOverlay.querySelectorAll('[data-slot-form]').forEach((el) => {
      el.addEventListener('change', () => {
        const slotId = el.getAttribute('data-slot-form')!;
        const val = (el as HTMLSelectElement).value as FormId;
        this.cb.onOnlineSetStartConfig(undefined, slotId, val);
      });
    });
    this.lobbyOverlay.querySelectorAll('[data-slot-bot-diff]').forEach((el) => {
      el.addEventListener('click', () => {
        const slotId = el.getAttribute('data-slot-bot-diff')!;
        const cur = (el.getAttribute('data-cur-diff') as AiDifficulty) || 'normal';
        const order: AiDifficulty[] = ['rookie', 'normal', 'hard'];
        const next = order[(order.indexOf(cur) + 1) % order.length];
        this.cb.onOnlineSetBot(slotId, true, next);
      });
    });
    const getCleanNick = () => {
      const nickInput = this.lobbyOverlay.querySelector('#player-nick') as HTMLInputElement | null;
      const raw = (nickInput ? nickInput.value : this.playerNickname).trim().slice(0, 12);
      this.playerNickname = raw;
      try {
        localStorage.setItem('myth_breaker_nickname', raw);
      } catch {
        // ignore storage errors
      }
      return raw || '觉醒者';
    };
    this.lobbyOverlay.querySelector('#player-nick')?.addEventListener('input', (ev) => {
      this.playerNickname = (ev.target as HTMLInputElement).value.slice(0, 12);
      try {
        localStorage.setItem('myth_breaker_nickname', this.playerNickname);
      } catch {
        // ignore
      }
    });
    this.lobbyOverlay.querySelector('[data-lobby="local-start"]')?.addEventListener('click', () => {
      const nick = getCleanNick();
      this.closeLobby();
      this.cb.onStartLocal(this.lobbyMode, this.lobbyBotDiff, nick);
    });
    this.lobbyOverlay.querySelector('[data-lobby="enter"]')?.addEventListener('click', () => {
      const nick = getCleanNick();
      const urlInput = this.lobbyOverlay.querySelector('#srv-url') as HTMLInputElement | null;
      const url = (urlInput ? urlInput.value.trim() : this.onlineServerUrl.trim()) || 'wss://frp-sea.com:36857';
      this.onlineServerUrl = url;
      this.cb.onOnlineEnterMain(url, nick);
    });
    this.lobbyOverlay.querySelector('[data-lobby="spectate"]')?.addEventListener('click', () => {
      this.cb.onOnlineSpectate();
    });
    this.lobbyOverlay.querySelector('[data-lobby="keys"]')?.addEventListener('click', () => {
      this.openKeySettings();
    });
    this.lobbyOverlay.querySelector('[data-lobby="claim-host"]')?.addEventListener('click', () => {
      this.cb.onOnlineClaimHost();
    });
    this.lobbyOverlay.querySelectorAll('[data-host-give]').forEach((el) => {
      el.addEventListener('click', () => {
        const tok = el.getAttribute('data-host-give');
        if (tok) this.cb.onOnlineTransferHost(tok);
      });
    });
    this.lobbyOverlay.querySelectorAll('[data-slot-kick]').forEach((el) => {
      el.addEventListener('click', () => {
        this.cb.onOnlineKickSlot(el.getAttribute('data-slot-kick')!);
      });
    });
    this.lobbyOverlay.querySelector('[data-lobby="online-start"]')?.addEventListener('click', () => {
      this.cb.onOnlineStart();
    });
    this.lobbyOverlay.querySelectorAll('[data-slot-addbot]').forEach((el) => {
      el.addEventListener('click', () => {
        const slotId = el.getAttribute('data-slot-addbot')!;
        this.cb.onOnlineSetBot(slotId, true, this.lobbyBotDiff);
      });
    });
    this.lobbyOverlay.querySelectorAll('[data-slot-bot]').forEach((el) => {
      el.addEventListener('click', () => {
        const slotId = el.getAttribute('data-slot-bot')!;
        this.cb.onOnlineSetBot(slotId, false, this.lobbyBotDiff);
      });
    });
    this.lobbyOverlay.querySelectorAll('[data-slot-move]').forEach((el) => {
      el.addEventListener('click', () => {
        const slotId = el.getAttribute('data-slot-move')!;
        this.cb.onOnlineSwitchSlot(slotId);
      });
    });
  }

  public update(
    mode: GameMode,
    fighters: FighterState[],
    winnerTeam: -1 | 0 | 1,
    gamepadConnected: boolean,
    gamepadName: string,
    project: (x: number, y: number, z: number) => { x: number; y: number; visible: boolean },
    onReset: () => void,
    playerMinionCount = 0,
    cine?: { active: boolean; title: string; sub: string; desc?: string; colorHex: number; progress?: number },
    cameraMode: 'locked' | 'free' = 'locked',
    roundStartTimer = 0,
    startHoldFrames = 0,
    activeDevice: 'keyboard' | 'gamepad' = 'keyboard',
    clash: ClashState | null = null,
    getClashAnchors?: (fighterId: string) => Record<ClashAnchorSlot, { x: number; y: number; z: number }> | null,
    clashReady = false,
  ): void {
    this.activeDevice = activeDevice;
    // Centered Wait... -> START! banner!
    if (!this.lobbyOpen && (roundStartTimer > 0 || startHoldFrames > 0)) {
      const isStart = roundStartTimer === 0 && startHoldFrames > 0;
      this.roundBanner.classList.add('show');
      this.roundBanner.classList.toggle('start', isStart);
      this.roundBannerText.textContent = isStart ? 'START!' : 'WAIT...';
    } else {
      this.roundBanner.classList.remove('show', 'start');
    }
    const camBtn = this.root.querySelector('[data-action="cam"]');
    if (camBtn) {
      camBtn.textContent = cameraMode === 'free' ? '视角:自由' : '视角:锁定';
      camBtn.classList.toggle('active', cameraMode === 'free');
    }
    const showCine = Boolean(cine?.active) || clash?.phase === 'intro';
    this.cineTop.classList.toggle('open', showCine);
    this.cineBot.classList.toggle('open', showCine);
    // Bookmark ribbon slides in right after the deity merges (progress 0.34 -> 0.86) and smoothly retracts on landing!
    const p = cine?.progress ?? 0;
    const showRibbon = showCine && p >= 0.3 && p <= 0.88;
    this.cineBanner.classList.toggle('open', showRibbon);
    if (showCine && cine) {
      const hex = `#${cine.colorHex.toString(16).padStart(6, '0')}`;
      this.cineBanner.style.borderColor = hex;
      this.cineTitleEl.textContent = cine.title;
      this.cineSubEl.textContent = cine.sub;
      this.cineDescEl.textContent = cine.desc ?? '';
      this.cineSubEl.style.color = hex;
      this.cineTitleEl.style.textShadow = `0 0 28px ${hex}, 0 4px 16px rgba(0,0,0,0.95)`;
    }
    this.modeTrainBtn.classList.toggle('active', mode === 'training');
    this.mode1Btn.classList.toggle('active', mode === '1v1');
    this.mode2Btn.classList.toggle('active', mode === '2v2');

    // Keep screen ultra clean during clash & deity cinematics!
    const minimalHud = Boolean(clash) || showCine;
    this.topbarEl.classList.toggle('hud-minimal', minimalHud);
    this.bottomLeft.classList.toggle('hud-hidden', Boolean(clash));
    const br = this.root.querySelector('.bottom-right') as HTMLElement | null;
    if (br) br.classList.toggle('hud-hidden', Boolean(clash));

    const gpStyleLive = this.cb.getEffectiveGamepadStyle();
    const gpTag = gpStyleLive === 'ps' ? 'DualSense(PS)' : 'Xbox';
    const kbMapLive = this.getActiveButtonLabelMap();
    const bindsLive = this.cb.getKeyBindings();
    if (activeDevice === 'gamepad' && gamepadConnected) {
      this.gpPill.classList.add('ok');
      this.gpPill.textContent = `${gpTag} · ${gamepadName.slice(0, 18)}`;
    } else {
      this.gpPill.classList.remove('ok');
      this.gpPill.textContent = `键盘 · ${formatKeyLabel(bindsLive.up)}${formatKeyLabel(bindsLive.left)}${formatKeyLabel(bindsLive.down)}${formatKeyLabel(bindsLive.right)} / ${kbMapLive.A}${kbMapLive.X}${kbMapLive.Y}${kbMapLive.B} / ${kbMapLive.RB}`;
    }

    const player = fighters.find((f) => f.isPlayerControlled) ?? fighters[0];
    this.topbarLeft.innerHTML = fighters
      .filter((f) => f.team === 0 && !f.isClone)
      .map((f) => this.renderFighterCard(f, false))
      .join('');
    this.topbarRight.innerHTML = fighters
      .filter((f) => f.team === 1 && !f.isClone)
      .map((f) => this.renderFighterCard(f, f.id === player?.targetId))
      .join('');

    // Top banner popups silenced to keep the arena clean and uncluttered!
    this.announcements.length = 0;
    if (this.bannerStack.innerHTML !== '') this.bannerStack.innerHTML = '';

    // Decay divine screen flash
    if (this.flashAlpha > 0.01) {
      this.flashAlpha = Math.max(0, this.flashAlpha - 0.032);
      this.divineFlash.style.opacity = this.flashAlpha.toFixed(2);
    } else if (this.divineFlash.style.opacity !== '0') {
      this.divineFlash.style.opacity = '0';
    }

    // Active QTE & R3->L3 Deity Picker overlays for player
    const qtes: string[] = [];
    if (player?.evoPickActive) {
      qtes.push(`
        <div class="qte-box">
          <div class="qte-title">指定转职神明 (选后打任意1套连招激活3段QTE)</div>
          <div class="qte-keys" style="gap:12px">
            <div class="qte-key current" style="border-color:#f97316;color:#fb923c;min-width:92px;font-size:13px">X 火·普罗</div>
            <div class="qte-key current" style="border-color:#38bdf8;color:#7dd3fc;min-width:92px;font-size:13px">Y 雷·宙斯</div>
            <div class="qte-key current" style="border-color:#06b6d4;color:#22d3ee;min-width:92px;font-size:13px">B 水·波塞冬</div>
            <div class="qte-key current" style="border-color:#a855f7;color:#c084fc;min-width:92px;font-size:13px">A 巫·赫卡忒</div>
          </div>
          <div style="font-size:11px;color:#94a3b8">键盘对应: U(火) / I(雷) / O(水) / J(巫) · R3(R) 可随时重选</div>
        </div>
      `);
    }
    if (player?.evoQte) qtes.push(this.renderQteBox(player.evoQte));
    if (player?.skill4Qte) qtes.push(this.renderQteBox(player.skill4Qte));
    if (player?.waterStepQte) qtes.push(this.renderQteBox(player.waterStepQte));
    if (player?.escapeQte) qtes.push(this.renderQteBox(player.escapeQte));
    if (player?.bondQte) qtes.push(this.renderQteBox(player.bondQte));
    this.qteLayer.innerHTML = qtes.join('');

    // Bottom-left player card
    if (player) {
      const form = FORMS[player.form];
      const famNames: Record<string, string> = {
        fire: '普罗米修斯(火)',
        thunder: '宙斯(雷)',
        water: '波塞冬(水)',
        witch: '赫卡忒(巫)',
      };
      const bestFam =
        player.evoTargetFamily ??
        (Object.entries({
          fire: player.affinityFire,
          thunder: player.affinityThunder,
          water: player.affinityWater,
          witch: player.affinityWitch,
        }).sort((a, b) => b[1] - a[1])[0]?.[0] || 'fire');
      const nextFamily = famNames[bestFam] ?? '普罗米修斯(火)';
      const pills: string[] = [];
      const isKb = this.activeDevice === 'keyboard';
      if (player.comboCount > 1) pills.push(`<span class="pill" style="color:#fde047">${player.comboCount} 连击</span>`);
      if (player.comboInputQueue && player.comboInputQueue.length > 0) {
        const qText = player.comboInputQueue.map((b) => kbMapLive[b] ?? b).join(' → ');
        pills.push(`<span class="pill counter">预输入: ${qText}</span>`);
      }
      if (player.counterWindow > 0) pills.push(`<span class="pill counter">反打强化激活 (${(player.counterWindow / 60).toFixed(1)}s)</span>`);
      const evoKey = isKb ? 'Q' : 'L3';
      const resetKey = isKb ? 'F' : 'R3';
      const ultKey = isKb ? 'R' : 'RT';
      const dodgeKey = isKb ? '空格' : 'LT';
      if (player.evoRechooseReady && !player.evoTargetFamily) {
        pills.push(`<span class="pill evo-ready">已回退 · 按 ${evoKey} 选职业(${isKb ? 'U火/I雷/O水/J巫' : 'X火/Y雷/B水/A巫'})</span>`);
      } else if (player.evoRechooseReady && player.evoTargetFamily) {
        pills.push(`<span class="pill evo-ready">已选 ${nextFamily} · 打任意1套连招激活QTE</span>`);
      } else if (player.canTriggerEvo && !player.evoQte) {
        pills.push(`<span class="pill evo-ready">按 ${evoKey} 进化 · ${resetKey} 回退重选</span>`);
      }
      if (player.evoTier >= 1 && player.skill4Cooldown <= 0) pills.push(`<span class="pill counter">大招就绪 · 按 ${ultKey}</span>`);
      if (player.paralysisStunFrames > 0) pills.push(`<span class="pill" style="color:#7dd3fc">麻痹僵直!</span>`);
      if ((player.dragonFormFrames ?? 0) > 0) pills.push(`<span class="pill counter">游龙形态 ${((player.dragonFormFrames ?? 0) / 60).toFixed(1)}s</span>`);
      if ((player.zeusDomainFrames ?? 0) > 0) pills.push(`<span class="pill counter">雷霆领域 ${((player.zeusDomainFrames ?? 0) / 60).toFixed(1)}s</span>`);
      if ((player.blindFrames ?? 0) > 0) pills.push(`<span class="pill" style="color:#e2e8f0">蒸汽致盲!</span>`);
      if ((player.soulBurnFrames ?? 0) > 0) pills.push(`<span class="pill" style="color:#c084fc">冥火减速</span>`);
      const myClone = fighters.find((c) => c.isClone && c.ownerId === player.id && c.hp > 0);
      if (myClone) {
        const mTag = (myClone.cloneMorphFrames ?? 0) > 0 ? `·化形${((myClone.cloneMorphFrames ?? 0) / 60).toFixed(0)}s` : '';
        pills.push(`<span class="pill" style="color:#c084fc">复制体 ${Math.ceil(myClone.hp)}/${myClone.maxHp}${mTag}</span>`);
      } else if (playerMinionCount > 0) {
        pills.push(`<span class="pill" style="color:#e879f9">傀儡 ${playerMinionCount}</span>`);
      }
      if (player.state === 'knockdown' && player.stateFrame >= player.wakeupReadyFrame) {
        pills.push(`<span class="pill counter">可按 ${dodgeKey} 起身!</span>`);
      }
      if (player.lastActionTimer > 0 && player.lastActionLabel) {
        pills.push(`<span class="pill">${player.lastActionLabel}</span>`);
      }

      this.bottomLeft.innerHTML = `
        <div class="bl-title" style="color:${form.cssColor}">
          ${form.name} <span style="font-size:10px;opacity:0.75">${form.title}</span>
        </div>
        <div class="bl-meta">${form.prosText}</div>
        <div class="aff-row">
          <span style="color:#fb923c">火${player.affinityFire}</span>
          <span style="color:#38bdf8">雷${player.affinityThunder}</span>
          <span style="color:#22d3ee">水${player.affinityWater}</span>
          <span style="color:#c084fc">巫${player.affinityWitch}</span>
          <span style="color:#fde047">→${nextFamily}</span>
        </div>
        ${pills.length > 0 ? `<div class="bl-status">${pills.join('')}</div>` : ''}
      `;

      // Tick cooldown-blocked shake timers
      for (const k of Object.keys(this.cdShakeTimers)) {
        if (this.cdShakeTimers[k] > 0) this.cdShakeTimers[k]--;
      }
      const shakeStyle = (k: string) => {
        const t = this.cdShakeTimers[k] ?? 0;
        if (t <= 0) return '';
        const px = Math.round(Math.sin(t * 2.1) * 7 * (t / 22));
        return `border-color:#fb7185;background:rgba(244,63,94,0.34);transform:translateX(${px}px)`;
      };

      const isCounter = player.counterWindow > 0;
      const maxSkillCd = (k: string) => {
        if (k === 'LT') return 60; // 1.0s
        if (k === 'X') {
          if (FORMS[player.form].family === 'witch') return 1200; // 20s clone death CD
          return 240; // 4.0s
        }
        if (k === 'Y') return 1; // 无CD
        if (k === 'B') return 78; // 1.3s
        if (k === 'RT') return 540; // 9.0s
        return 240;
      };
      const slot = (key: string, label: string, cdFrames: number, locked = false, lockedText = '未解锁') => {
        const onCd = cdFrames > 0;
        const pct = onCd ? Math.min(100, (cdFrames / maxSkillCd(key)) * 100) : 0;
        const cls = locked ? 'locked' : onCd ? 'on-cd' : 'ready';
        const dispKey = kbMapLive[key] ?? key;
        return `
          <div class="skill-slot ${cls}" style="${shakeStyle(key)}">
            ${onCd ? `<div class="slot-cd-fill" style="height:${pct}%"></div>` : ''}
            <div class="slot-key">${dispKey}</div>
            <div class="slot-name">${locked ? lockedText : label}</div>
            ${onCd ? `<div class="slot-cd">${(cdFrames / 60).toFixed(1)}s</div>` : ''}
          </div>
        `;
      };

      const isWitchCloneAlive =
        FORMS[player.form].family === 'witch' &&
        fighters.some((c) => c.isClone && c.ownerId === player.id && c.hp > 0);
      const s1Name = isCounter
        ? '强远程'
        : FORMS[player.form].family === 'witch'
          ? isWitchCloneAlive
            ? '在场中'
            : '唤分身'
          : '远程';
      const s2Name = isCounter ? '强反爆' : '弹反';
      const s3Name = isCounter ? '超突进' : '突进';
      const s4LabelMap: Record<string, string> = { fire: '陨火', thunder: '天罚', water: '海啸', witch: '群魂' };
      const s4Label = s4LabelMap[FORMS[player.form].family] ?? '大招';

      this.skillDock.innerHTML = `
        ${slot('A', '普攻×3', 0)}
        ${slot('X', s1Name, player.skill1Cooldown, isWitchCloneAlive, '在场中')}
        ${slot('Y', s2Name, player.skill2Cooldown)}
        ${slot('B', s3Name, player.skill3Cooldown)}
        <div class="skill-slot ${clashReady ? 'clash-ready' : 'locked'}">
          <div class="slot-key">${kbMapLive.RB}</div>
          <div class="slot-name">${clashReady ? '连招!' : '连招'}</div>
        </div>
        ${slot('RT', s4Label, player.skill4Cooldown, player.evoTier < 1)}
        ${slot('LT', '闪避', player.dodgeCooldown)}
      `;

      if (this.guideOpen) {
        const formatRouteHint = (hint: string) =>
          hint
            .replace(/\bRB\b/g, kbMapLive.RB)
            .replace(/\bLT\b/g, kbMapLive.LT)
            .replace(/\bRT\b/g, kbMapLive.RT)
            .replace(/\bA\b/g, kbMapLive.A)
            .replace(/\bX\b/g, kbMapLive.X)
            .replace(/\bY\b/g, kbMapLive.Y)
            .replace(/\bB\b/g, kbMapLive.B);
        const routesHtml = COMBO_ROUTES.map(
          (r) =>
            `<div class="guide-row"><span style="color:#${r.accentHex.toString(16).padStart(6, '0')}">${r.name}</span><span>${formatRouteHint(r.hint)}</span></div>`,
        ).join('');
        const counterHighlight = player.counterWindow > 0 ? 'background:rgba(250,204,21,0.22);border:1px solid #fde047;border-radius:4px;padding:2px 4px;margin-bottom:4px' : 'margin-bottom:4px';
        const counterHint = `${kbMapLive.A} → ${kbMapLive.B} → ${kbMapLive.X} (1.55×伤·强击飞·零CD)`;
        this.routeDrawer.innerHTML = `
          <div style="color:#fde047;font-weight:800;margin-bottom:3px">受击后按 ${kbMapLive.RB} 进入连招待读 (双方定身3s·4键破绽)</div>
          ${routesHtml}
          <div class="guide-row" style="${counterHighlight};margin-top:4px"><span style="color:#fde047">⚡ 完美闪避反击套</span><span>${counterHint}</span></div>
          <div class="guide-row" style="margin-top:4px;color:#94a3b8"><span>变身 / 重选</span><span class="keycap">${isKb ? 'Q / F' : 'L3 / R3'}</span></div>
          <div class="guide-row" style="color:#94a3b8"><span>锁敌 / 换目标</span><span class="keycap">${isKb ? 'G / Tab' : '→ / LB'}</span></div>
          <div class="guide-row" style="color:#94a3b8"><span>自由视角 / 重开</span><span class="keycap">${isKb ? 'C / 退格' : '↑ / ↓'}</span></div>
        `;
      }
      this.routeDrawer.style.display = this.guideOpen ? 'block' : 'none';
    }

    // === RB Combo Clash Standoff QTE Overlay (projected onto live 3D body/weapon anchors!) ===
    if (clash) {
      const anchorLabels: Record<ClashAnchorSlot, string> = {
        hilt: '剑柄',
        blade_tip: '剑锋',
        hand_l: '左手',
        hand_r: '右手',
        eye: '眼部',
        chest: '胸口',
      };
      const localIsDef = player?.id === clash.defenderId;
      const html: string[] = [];

      if (clash.phase === 'intro') {
        html.push(`
          <div class="clash-intro-banner">
            <div class="clash-intro-sub">COMBO STANDOFF · 互相定身</div>
            <div class="clash-intro-title">连 招 待 读</div>
          </div>
        `);
      } else if (clash.phase === 'duel') {
        const routeMeta = clash.selectedRoute ? CLASH_ROUTES[clash.selectedRoute] : null;
        const accent = localIsDef ? '#38bdf8' : routeMeta?.cssColor ?? '#fde047';
        const pct = Math.max(0, Math.min(100, (clash.timer / Math.max(1, clash.maxTimer)) * 100));
        html.push(`
          <div class="clash-fpv-frame ${localIsDef ? 'def' : 'atk'}" style="--fpv-color:${accent}">
            <div class="clash-edge-timer" style="width:${pct}%;background:${accent}"></div>
          </div>
        `);

        if (localIsDef) {
          // Defender sees 1 active escape QTE button projected onto Attacker's hilt/blade/hand/eye!
          const curIdx = Math.min(clash.defIndex, clash.defButtons.length - 1);
          const slotName = clash.defAnchors[curIdx] ?? 'hilt';
          const btn = clash.defButtons[curIdx];
          const anchors = getClashAnchors?.(clash.attackerId);
          const pos3 = anchors?.[slotName];
          const sp = pos3 ? project(pos3.x, pos3.y, pos3.z) : { x: window.innerWidth * 0.5, y: window.innerHeight * 0.44, visible: true };
          const sx = sp.visible ? sp.x : window.innerWidth * 0.5;
          const sy = sp.visible ? sp.y : window.innerHeight * 0.44;
          const missCls = clash.defMissFlash > 0 ? 'miss' : '';
          html.push(`
            <div class="clash-anchor-qte def ${missCls}" style="left:${sx}px;top:${sy}px">
              <div class="clash-ring"></div>
              <div class="clash-btn-big">${kbMapLive[btn] ?? btn}</div>
              <div class="clash-part-tag">${anchorLabels[slotName]} · ${curIdx + 1}/3</div>
            </div>
          `);
        } else {
          // Attacker sees 4 glowing WEAK POINTS (破绽) projected onto Defender's body!
          const anchors = getClashAnchors?.(clash.defenderId);
          const fallbackOff: [number, number][] = [
            [0, -110],
            [0, -10],
            [-95, -20],
            [95, -20],
          ];
          clash.atkAnchors.forEach((slotName, idx) => {
            const pos3 = anchors?.[slotName];
            const sp = pos3 ? project(pos3.x, pos3.y, pos3.z) : null;
            const sx = sp?.visible ? sp.x : window.innerWidth * 0.5 + fallbackOff[idx][0];
            const sy = sp?.visible ? sp.y : window.innerHeight * 0.48 + fallbackOff[idx][1];
            const shattered = idx < clash.atkIndex;
            const isCurrent = Boolean(clash.selectedRoute) && idx === clash.atkIndex;
            const reqBtn = isCurrent ? clash.atkButtons[idx] : null;
            const missCls = isCurrent && clash.atkMissFlash > 0 ? 'miss' : '';
            html.push(`
              <div class="clash-weakpoint ${shattered ? 'shattered' : isCurrent ? 'current' : 'idle'} ${missCls}" style="left:${sx}px;top:${sy}px;${routeMeta ? `--wp-color:${routeMeta.cssColor}` : ''}">
                <div class="wp-diamond"></div>
                ${
                  shattered
                    ? `<div class="wp-done">碎</div>`
                    : reqBtn
                      ? `<div class="wp-key">${kbMapLive[reqBtn] ?? reqBtn}</div>`
                      : `<div class="wp-num">${idx + 1}</div>`
                }
              </div>
            `);
          });

          if (!clash.selectedRoute) {
            const routeCards = (['alpha', 'beta', 'gamma', 'delta'] as const)
              .map((rid) => {
                const m = CLASH_ROUTES[rid];
                return `
                  <div class="clash-pick-card" style="border-color:${m.cssColor}">
                    <span class="clash-pick-key" style="background:${m.cssColor}">${kbMapLive[m.button] ?? m.button}</span>
                    <span class="clash-pick-name" style="color:${m.cssColor}">${m.shortName}</span>
                  </div>
                `;
              })
              .join('');
            html.push(`<div class="clash-pick-row">${routeCards}</div>`);
          }
        }
      } else if (clash.phase === 'combo_exec') {
        // Keep combo execution 100% pure & uncluttered — no top progress banner!
      }

      this.clashLayer.innerHTML = html.join('');
    } else if (this.clashLayer.innerHTML !== '') {
      this.clashLayer.innerHTML = '';
    }

    // Floating 3D text projection
    const floatHtml: string[] = [];
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const fl = this.floats[i];
      fl.ttl--;
      fl.y += 0.025;
      if (fl.ttl <= 0) {
        this.floats.splice(i, 1);
        continue;
      }
      const p = project(fl.x, fl.y, fl.z);
      if (!p.visible) continue;
      const opacity = Math.min(1, (fl.ttl / fl.maxTtl) * 1.4);
      const size = Math.round(14 * fl.scale);
      floatHtml.push(
        `<div class="float-text" style="left:${p.x}px;top:${p.y}px;color:${fl.color};opacity:${opacity};font-size:${size}px">${fl.text}</div>`,
      );
    }
    // Overhead world-space nickname badges above every fighter (except clones!)
    const escapeHtml = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    for (const f of fighters) {
      if (f.isClone || f.state === 'ko') continue;
      const np = project(f.x, f.y + 2.48, f.z);
      if (!np.visible) continue;
      const isMe = f.id === player?.id;
      const borderCol = isMe ? '#fde047' : f.team === 0 ? '#38bdf8' : '#fb7185';
      const textCol = isMe ? '#fef08a' : f.team === 0 ? '#e0f2fe' : '#ffe4e6';
      floatHtml.push(
        `<div class="float-text" style="left:${np.x}px;top:${np.y}px;font-size:11px;font-weight:800;letter-spacing:0.4px;color:${textCol};background:rgba(9,13,28,0.72);border:1px solid ${borderCol}99;padding:1px 7px;border-radius:999px;box-shadow:0 2px 8px rgba(0,0,0,0.45)">${escapeHtml(f.name)}</div>`,
      );
    }

    // Overhead world-space "结印变身中" warning badge for any opponent/teammate channeling QTE!
    const famShort: Record<string, { label: string; color: string }> = {
      fire: { label: '火', color: '#fb923c' },
      thunder: { label: '雷', color: '#38bdf8' },
      water: { label: '水', color: '#22d3ee' },
      witch: { label: '巫', color: '#c084fc' },
    };
    for (const f of fighters) {
      if (f.id === player?.id || f.state !== 'qte_evo' || !f.evoQte) continue;
      const p = project(f.x, f.y + 3.05, f.z);
      if (!p.visible) continue;
      const info = famShort[f.evoTargetFamily ?? 'fire'] ?? famShort.fire;
      const pct = Math.max(0, Math.min(100, (f.evoQte.timer / f.evoQte.maxTimer) * 100));
      const tag = f.team !== player?.team ? '可打断!' : '掩护!';
      floatHtml.push(
        `<div class="float-text" style="left:${p.x}px;top:${p.y}px;font-size:12px;background:rgba(9,13,28,0.88);border:1.5px solid ${info.color};padding:3px 9px;border-radius:8px;color:${info.color};box-shadow:0 0 12px ${info.color}66">
          ✦ 结印变身中 · ${info.label} ${f.evoSegmentsDone + 1}/3段 (${tag})
          <div style="height:3px;background:rgba(255,255,255,0.2);border-radius:4px;margin-top:2px;overflow:hidden">
            <div style="height:100%;width:${pct}%;background:${info.color}"></div>
          </div>
        </div>`,
      );
    }

    this.floatLayer.innerHTML = floatHtml.join('');

    // Win overlay (only toggle/update text when state changes so button click never gets wiped!)
    if (winnerTeam !== this.lastWinnerTeam) {
      this.lastWinnerTeam = winnerTeam;
      if (winnerTeam !== -1) {
        const titleEl = this.winLayer.querySelector('.win-title');
        if (titleEl) {
          titleEl.textContent = winnerTeam === 0 ? '奥林匹斯胜利！' : '神格陨落…';
        }
        this.winLayer.style.display = 'flex';
      } else {
        this.winLayer.style.display = 'none';
      }
    }
    void onReset;
  }
}
