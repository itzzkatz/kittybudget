export type OfficeMoodState = "idle" | "thinking" | "talking" | "happy";

export interface OfficeRadioState {
  playing: boolean;
  volumeIndex: number;
  volumeLevel: number;
  volumePercent: number;
}

export interface OfficeClickInfo {
  action: string;
  line: string;
}

export interface MountKittyOfficeOptions {
  canvas: HTMLCanvasElement;
  container: HTMLElement;
  onObjectClick?: (info: OfficeClickInfo) => void;
  onRadioChange?: (state: OfficeRadioState) => void;
  initialPanelOffset?: number;
}

export interface KittyOfficeHandle {
  resize: () => void;
  setState: (nextState: OfficeMoodState) => void;
  setPanelOffset: (offset: number) => void;
  /** Tell the camera whether the chat panel is open (affects narrow-screen vertical framing). */
  setChatPanelOpen: (open: boolean) => void;
  triggerReaction: (kind: "wave" | "nod" | "sip" | "stamp" | "phone") => void;
  toggleRadio: () => Promise<void>;
  cycleRadioVolume: () => void;
  getRadioState: () => OfficeRadioState;
  destroy: () => void;
}

export function mountKittyOffice(options: MountKittyOfficeOptions): KittyOfficeHandle;
