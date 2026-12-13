import { CoopChatMessage, CoopPeer, PlacedStructure, WeatherType } from './types';

export interface CoopCallbacks {
  onStatusChange: (connected: boolean, roomId: string) => void;
  onPeersChange: (peers: CoopPeer[]) => void;
  onChatMessage: (messages: CoopChatMessage[]) => void;
  onSharedStructure: (structure: PlacedStructure) => void;
  onWeatherSync: (weather: WeatherType, timeOfDay: number) => void;
}

export class CoopRealmClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private closedByUser = false;
  private roomId = 'Valmont-Commons';
  private selfId = `k_${Date.now()}_${Math.floor(Math.random() * 9999)}`;
  private peers = new Map<string, CoopPeer>();
  private chat: CoopChatMessage[] = [];
  private lastJoinPayload: Record<string, unknown> | null = null;
  private callbacks: CoopCallbacks;

  constructor(callbacks: CoopCallbacks) {
    this.callbacks = callbacks;
  }

  public connect(roomId: string, profile: Record<string, unknown>) {
    this.closedByUser = false;
    this.roomId = roomId.trim() || 'Valmont-Commons';
    this.lastJoinPayload = {
      type: 'join',
      roomId: this.roomId,
      id: this.selfId,
      ...profile,
    };

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(this.lastJoinPayload));
      return;
    }

    this.openSocket();
  }

  private openSocket() {
    if (typeof window === 'undefined') return;
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws/coop`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.callbacks.onStatusChange(true, this.roomId);
        if (this.lastJoinPayload) {
          ws.send(JSON.stringify(this.lastJoinPayload));
        }
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'init') {
            this.peers.clear();
            for (const p of (msg.peers || []) as CoopPeer[]) {
              this.peers.set(p.id, p);
            }
            this.callbacks.onPeersChange(Array.from(this.peers.values()));
            this.chat = (msg.chat || []) as CoopChatMessage[];
            this.callbacks.onChatMessage([...this.chat]);
            for (const st of (msg.sharedStructures || []) as PlacedStructure[]) {
              this.callbacks.onSharedStructure(st);
            }
          } else if (msg.type === 'peer:joined' || msg.type === 'peer:moved') {
            if (msg.peer && msg.peer.id !== this.selfId) {
              this.peers.set(msg.peer.id, msg.peer as CoopPeer);
              this.callbacks.onPeersChange(Array.from(this.peers.values()));
            }
          } else if (msg.type === 'peer:left') {
            if (this.peers.delete(msg.id)) {
              this.callbacks.onPeersChange(Array.from(this.peers.values()));
            }
          } else if (msg.type === 'structure:placed' && msg.structure) {
            this.callbacks.onSharedStructure(msg.structure as PlacedStructure);
          } else if (msg.type === 'weather:sync' && msg.weather) {
            this.callbacks.onWeatherSync(msg.weather as WeatherType, Number(msg.timeOfDay) || 10);
          } else if (msg.type === 'chat' && msg.message) {
            const incoming = msg.message as CoopChatMessage;
            if (!this.chat.some((c) => c.id === incoming.id)) {
              this.chat = [...this.chat.slice(-29), incoming];
              this.callbacks.onChatMessage([...this.chat]);
            }
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        this.callbacks.onStatusChange(false, this.roomId);
        if (!this.closedByUser) {
          this.reconnectTimer = window.setTimeout(() => this.openSocket(), 3500);
        }
      };

      ws.onerror = () => {
        // handled cleanly by onclose reconnect
      };
    } catch {
      this.callbacks.onStatusChange(false, this.roomId);
    }
  }

  public sendMove(payload: {
    x: number;
    y: number;
    z: number;
    rotation: number;
    mounted: boolean;
    name: string;
    primaryColor: string;
    secondaryColor: string;
  }) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'move', ...payload }));
    }
  }

  public sendStructure(structure: PlacedStructure) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'structure:placed', structure }));
    }
  }

  public sendWeather(weather: WeatherType, timeOfDay: number) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'weather:sync', weather, timeOfDay }));
    }
  }

  public sendChat(text: string) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'chat', text }));
    }
  }

  public disconnect() {
    this.closedByUser = true;
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
