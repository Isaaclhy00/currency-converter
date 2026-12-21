import { requireNativeModule, requireNativeView } from 'expo';
import type { ComponentType } from 'react';
import type { NativeSyntheticEvent, ViewProps } from 'react-native';

export type CameraPermissionStatus =
  | 'granted'
  | 'denied'
  | 'restricted'
  | 'undetermined';

export interface ScannerFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ScannedToken {
  text: string;
  /** UTF-16 offset of the token within its line. */
  start: number;
  end: number;
  frame: ScannerFrame;
}

export interface ScannedLine {
  text: string;
  confidence: number;
  frame: ScannerFrame;
  tokens: ScannedToken[];
}

export interface TextDetectedEvent {
  lines: ScannedLine[];
  width: number;
  height: number;
}

export interface LiveTextScannerViewProps extends ViewProps {
  active?: boolean;
  paused?: boolean;
  torchEnabled?: boolean;
  onTextDetected?: (event: NativeSyntheticEvent<TextDetectedEvent>) => void;
  onScannerError?: (event: NativeSyntheticEvent<{ message: string }>) => void;
}

export interface PickedImage {
  /** file:// URI of an upright JPEG copy of the photo. */
  uri: string;
  width: number;
  height: number;
}

export interface ImageTextResult {
  /** Lines with frames normalized to the image: 0...1, top-left origin. */
  lines: ScannedLine[];
  width: number;
  height: number;
}

interface LiveTextScannerNativeModule {
  getPermissionStatusAsync(): Promise<CameraPermissionStatus>;
  requestPermissionAsync(): Promise<boolean>;
  /** Opens the system photo picker. Resolves null if the user cancels. */
  pickImageAsync(): Promise<PickedImage | null>;
  recognizeImageAsync(uri: string): Promise<ImageTextResult>;
}

let nativeModule: LiveTextScannerNativeModule | null = null;
let nativeView: ComponentType<LiveTextScannerViewProps> | null = null;

/** Returns null when the native module is not in this build (e.g. web, Android, or before a rebuild). */
export function getLiveTextScannerModule(): LiveTextScannerNativeModule | null {
  if (!nativeModule) {
    try {
      nativeModule = requireNativeModule<LiveTextScannerNativeModule>('LiveTextScanner');
    } catch {
      return null;
    }
  }
  return nativeModule;
}

export function getLiveTextScannerView(): ComponentType<LiveTextScannerViewProps> | null {
  if (!nativeView) {
    if (!getLiveTextScannerModule()) {
      return null;
    }
    nativeView = requireNativeView<LiveTextScannerViewProps>('LiveTextScanner');
  }
  return nativeView;
}
