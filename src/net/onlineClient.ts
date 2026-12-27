import type { AiDifficulty, FormId, GameMode, PlayerInput } from '../sim/types';

export interface LobbySlot {
  slotId: string;
  team: 0 | 1;
  kind: 'empty' | 'human' | 'bot';
  clientId: string | null;
  name: string;
  diff: AiDifficulty;
  startForm?: FormId;
}

export interface RoomStateMsg {
  roomId: string;
  mode: GameMode;
  hostId: string;
  started: boolean;
  startAdvanced?: boolean;
  slots: LobbySlot[];
}

export class OnlineClient {
  private ws: WebSocket | null = null;
  public clientId: string | null = null;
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
  }) => void;
  public onReturnLobby?: (state: RoomStateMsg) => void;
  public onRemoteInput?: (slotId: string, tick: number, input: PlayerInput) => void;

  public connect(serverUrl: string, onOpen: () => void): void {
    this.disconnect();
    this.status = 'connecting';
    this.errorText = '';
    try {
      this.ws = new WebSocket(serverUrl);
    } catch {
      this.status = 'error';
      this.errorText = '服务器地址无效';
      this.onRoomUpdate?.(null);
      return;
    }

    this.ws.onopen = () => {
      this.status = 'connected';
      onOpen();
    };
    this.ws.onmessage = (ev) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      if (msg.type === 'welcome') {
        this.clientId = String(msg.clientId);
      } else if (msg.type === 'room_state') {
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
    this.ws.onerror = () => {
      this.status = 'error';
      this.errorText = '无法连接到联机服务器';
      this.onRoomUpdate?.(null);
    };
    this.ws.onclose = () => {
      this.status = 'offline';
      this.ws = null;
    };
  }

  public createRoom(serverUrl: string, mode: '1v1' | '2v2', name: string): void {
    this.connect(serverUrl, () => {
      this.send({ type: 'create', mode, name });
    });
  }

  public joinRoom(serverUrl: string, roomId: string, name: string): void {
    this.connect(serverUrl, () => {
      this.send({ type: 'join', roomId, strict: true, name });
    });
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
    if (this.ws) {
      this.ws.close();
      this.ws = null;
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
