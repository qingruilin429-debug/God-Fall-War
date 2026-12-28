import type { AiDifficulty, FormId, GameMode, PlayerInput } from '../sim/types';

export interface LobbySlot {
  slotId: string;
  team: 0 | 1;
  kind: 'empty' | 'human' | 'bot';
  clientId: string | null;
  token?: string | null;
  online?: boolean;
  name: string;
  diff: AiDifficulty;
  startForm?: FormId;
}

export interface SpectatorInfo {
  token: string;
  clientId: string | null;
  name: string;
  online: boolean;
}

export interface RoomStateMsg {
  roomId: string;
  mode: GameMode;
  hostId: string;
  hostToken?: string | null;
  started: boolean;
  startAdvanced?: boolean;
  slots: LobbySlot[];
  spectators?: SpectatorInfo[];
}

function getOrCreatePlayerToken(): string {
  try {
    const existing = localStorage.getItem('myth_breaker_token');
    if (existing && existing.length >= 6) return existing;
    const tok = `p_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    localStorage.setItem('myth_breaker_token', tok);
    return tok;
  } catch {
    return `p_${Math.random().toString(36).slice(2, 12)}`;
  }
}

export class OnlineClient {
  private ws: WebSocket | null = null;
  private syncTimer: number | null = null;
  public clientId: string | null = null;
  public readonly playerToken: string = getOrCreatePlayerToken();
  public roomState: RoomStateMsg | null = null;
  public status: 'offline' | 'connecting' | 'connected' | 'error' = 'offline';
  public errorText = '';

  public onRoomUpdate?: (state: RoomStateMsg | null) => void;
  public onMatchStart?: (payload: {
    roomId: string;
    mode: GameMode;
    seed: number;
    startAdvanced?: boolean;
    slots: LobbySlot[];
    spectators?: SpectatorInfo[];
  }) => void;
  public onReturnLobby?: (state: RoomStateMsg) => void;
  public onRemoteInput?: (slotId: string, tick: number, input: PlayerInput) => void;

  public connect(serverUrl: string, onOpen: (sock: WebSocket) => void): void {
    this.disconnect();
    this.status = 'connecting';
    this.errorText = '';
    let sock: WebSocket;
    try {
      sock = new WebSocket(serverUrl);
    } catch {
      this.status = 'error';
      this.errorText = '服务器地址无效';
      this.onRoomUpdate?.(null);
      return;
    }
    this.ws = sock;

    sock.onopen = () => {
      if (this.ws !== sock) return;
      this.status = 'connected';
      onOpen(sock);
      if (this.syncTimer !== null) window.clearTimeout(this.syncTimer);
      this.syncTimer = window.setTimeout(() => {
        if (this.ws === sock && !this.roomState && this.status === 'connected') {
          this.errorText = '已连上服务器但未收到大厅状态，请再点一次「进入大厅」重试';
          this.onRoomUpdate?.(null);
        }
      }, 6000);
    };
    sock.onmessage = (ev) => {
      if (this.ws !== sock) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      if (msg.type === 'welcome') {
        this.clientId = String(msg.clientId);
      } else if (msg.type === 'room_state') {
        if (this.syncTimer !== null) {
          window.clearTimeout(this.syncTimer);
          this.syncTimer = null;
        }
        this.errorText = '';
        this.roomState = msg as unknown as RoomStateMsg;
        this.onRoomUpdate?.(this.roomState);
      } else if (msg.type === 'match_started') {
        this.onMatchStart?.(
          msg as unknown as {
            roomId: string;
            mode: GameMode;
            seed: number;
            startAdvanced?: boolean;
            slots: LobbySlot[];
            spectators?: SpectatorInfo[];
          },
        );
      } else if (msg.type === 'return_lobby') {
        const room = msg.room as RoomStateMsg;
        this.roomState = room;
        this.onReturnLobby?.(room);
      } else if (msg.type === 'input_frame') {
        this.onRemoteInput?.(String(msg.slotId), Number(msg.tick), msg.input as PlayerInput);
      } else if (msg.type === 'error') {
        this.errorText = String(msg.message || '连接错误');
        this.onRoomUpdate?.(this.roomState);
      }
    };
    sock.onerror = () => {
      if (this.ws !== sock) return;
      if (this.syncTimer !== null) {
        window.clearTimeout(this.syncTimer);
        this.syncTimer = null;
      }
      this.status = 'error';
      this.errorText = '无法连接到联机服务器（请确认 npm run server 与 SakuraFrp 已启动）';
      this.onRoomUpdate?.(null);
    };
    sock.onclose = () => {
      if (this.ws !== sock) return;
      if (this.syncTimer !== null) {
        window.clearTimeout(this.syncTimer);
        this.syncTimer = null;
      }
      this.status = 'offline';
      this.ws = null;
    };
  }

  public enterMain(serverUrl: string, name: string): void {
    this.connect(serverUrl, (sock) => {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(JSON.stringify({ type: 'enter_main', token: this.playerToken, name }));
      }
    });
  }

  public setMode(mode: '1v1' | '2v2'): void {
    this.send({ type: 'set_mode', mode });
  }

  public leaveToSpectate(): void {
    this.send({ type: 'leave_slot' });
  }

  public claimHost(): void {
    this.send({ type: 'claim_host' });
  }

  public transferHost(token: string): void {
    this.send({ type: 'transfer_host', token });
  }

  public kickSlot(slotId: string): void {
    this.send({ type: 'kick_slot', slotId });
  }

  public setBot(slotId: string, enabled: boolean, diff: AiDifficulty = 'normal'): void {
    this.send({ type: 'set_bot', slotId, enabled, diff });
  }

  public switchToSlot(slotId: string): void {
    this.send({ type: 'set_team', slotId });
  }

  public setStartConfig(startAdvanced?: boolean, slotId?: string, startForm?: FormId): void {
    this.send({ type: 'set_start_config', startAdvanced, slotId, startForm });
  }

  public startMatch(): void {
    this.send({ type: 'start_match' });
  }

  public restartMatch(): void {
    this.send({ type: 'restart_match' });
  }

  public returnToLobby(): void {
    this.send({ type: 'return_lobby' });
  }

  public sendInput(slotId: string, tick: number, input: PlayerInput): void {
    this.send({ type: 'input', slotId, tick, input });
  }

  public disconnect(): void {
    if (this.syncTimer !== null) {
      window.clearTimeout(this.syncTimer);
      this.syncTimer = null;
    }
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.onopen = null;
      old.onmessage = null;
      old.onerror = null;
      old.onclose = null;
      old.close();
    }
    this.roomState = null;
    this.status = 'offline';
  }

  private send(obj: object): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(obj));
    }
  }
}
