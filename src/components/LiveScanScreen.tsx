import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeSyntheticEvent, ViewInstance } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {
  getLiveTextScannerModule,
  getLiveTextScannerView,
} from '../../modules/live-text-scanner';
import type {
  CameraPermissionStatus,
  PickedImage,
  TextDetectedEvent,
} from '../../modules/live-text-scanner';
import { CURRENCY_OPTIONS, CurrencyOption } from '../constants/currencies';
import { useTheme } from '../context/ThemeContext';
import { useRates } from '../hooks/useRates';
import { convert } from '../utils/convert';
import { getCurrencySections } from '../utils/currencyOptions';
import { detectPrices } from '../utils/priceDetection';
import type { Frame, OcrLine } from '../utils/priceDetection';
import {
  containRect,
  isInsideRegions,
  mapNormalizedLines,
  rectFromPoints,
} from '../utils/scanRegions';
import type { Point, Size } from '../utils/scanRegions';
import {
  formatPrice,
  mergeTrackedPrices,
  TrackedPrice,
} from '../utils/priceTracking';
import {
  CurrencyPickerDropdown,
  PickerAnchor,
} from './CurrencyPickerDropdown';

const SCAN_PAIR_STORAGE_KEY = '@scan_currency_pair';
const MIN_REGION_SIZE = 16;

type DetectMode = 'auto' | 'select';

const DETECT_MODES: Array<{
  key: DetectMode;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  accessibilityLabel: string;
}> = [
  {
    key: 'auto',
    label: 'Auto',
    icon: 'sparkles-outline',
    accessibilityLabel: 'Detect all prices automatically',
  },
  {
    key: 'select',
    label: 'Select',
    icon: 'scan-outline',
    accessibilityLabel: 'Only convert areas you highlight',
  },
];

interface LiveScanScreenProps {
  defaultFromCurrency: string;
  defaultToCurrency: string;
  /** When this changes (e.g. opened from a widget), switch to the Settings default currencies. */
  useDefaultsKey?: string | null;
}

function isSupportedCurrency(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    CURRENCY_OPTIONS.some((currency) => currency.code === value)
  );
}

export function LiveScanScreen({
  defaultFromCurrency,
  defaultToCurrency,
  useDefaultsKey,
}: LiveScanScreenProps) {
  const { colors } = useTheme();
  const ratesQuery = useRates();
  const scannerModule = getLiveTextScannerModule();
  const ScannerView = getLiveTextScannerView();

  const [fromCurrency, setFromCurrency] = useState(defaultFromCurrency);
  const [toCurrency, setToCurrency] = useState(defaultToCurrency);
  const hasChosenPair = useRef(false);
  const [pickerTarget, setPickerTarget] = useState<'from' | 'to' | null>(null);
  const [pickerAnchor, setPickerAnchor] = useState<PickerAnchor | null>(null);

  const [permission, setPermission] = useState<CameraPermissionStatus | null>(null);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [livePrices, setLivePrices] = useState<TrackedPrice[]>([]);
  const [viewport, setViewport] = useState<Size>({ width: 0, height: 0 });

  // Photo from the album
  const [photo, setPhoto] = useState<PickedImage | null>(null);
  const [photoLines, setPhotoLines] = useState<OcrLine[] | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Auto-detect everything, or only convert inside highlighted areas
  const [detectMode, setDetectMode] = useState<DetectMode>('auto');
  const [regions, setRegions] = useState<Frame[]>([]);
  const [draftRegion, setDraftRegion] = useState<Frame | null>(null);

  const currencySections = useMemo(
    () => getCurrencySections(ratesQuery.data?.rates ?? {}),
    [ratesQuery.data?.rates],
  );

  // Restore the last pair used for scanning; fall back to the app defaults.
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(SCAN_PAIR_STORAGE_KEY)
      .then((serialized) => {
        if (!active || !serialized || hasChosenPair.current) return;
        const value: unknown = JSON.parse(serialized);
        if (
          value &&
          typeof value === 'object' &&
          'from' in value &&
          'to' in value &&
          isSupportedCurrency(value.from) &&
          isSupportedCurrency(value.to)
        ) {
          setFromCurrency(value.from);
          setToCurrency(value.to);
        }
      })
      .catch((error: unknown) =>
        console.warn('Failed to load scan currencies:', error),
      );
    return () => {
      active = false;
    };
  }, []);

  // Opened from a widget: use the default currencies from Settings. Re-runs if
  // the saved defaults finish loading after the screen opens.
  useEffect(() => {
    if (!useDefaultsKey) return;
    hasChosenPair.current = true;
    setFromCurrency(defaultFromCurrency);
    setToCurrency(defaultToCurrency);
  }, [useDefaultsKey, defaultFromCurrency, defaultToCurrency]);

  const choosePair = useCallback((from: string, to: string) => {
    hasChosenPair.current = true;
    setFromCurrency(from);
    setToCurrency(to);
    AsyncStorage.setItem(SCAN_PAIR_STORAGE_KEY, JSON.stringify({ from, to })).catch(
      (error: unknown) => console.warn('Failed to save scan currencies:', error),
    );
  }, []);

  useEffect(() => {
    if (!scannerModule) return;
    let active = true;
    scannerModule
      .getPermissionStatusAsync()
      .then((status) => {
        if (active) setPermission(status);
      })
      .catch(() => {
        if (active) setPermission('undetermined');
      });
    return () => {
      active = false;
    };
  }, [scannerModule]);

  const requestPermission = useCallback(async () => {
    if (!scannerModule) return;
    const granted = await scannerModule.requestPermissionAsync();
    setPermission(granted ? 'granted' : 'denied');
  }, [scannerModule]);

  const handleTextDetected = useCallback(
    (event: NativeSyntheticEvent<TextDetectedEvent>) => {
      const detections = detectPrices(event.nativeEvent.lines);
      setLivePrices((previous) => mergeTrackedPrices(previous, detections, Date.now()));
    },
    [],
  );

  // Drop overlays read for the old currency.
  useEffect(() => {
    setLivePrices([]);
  }, [fromCurrency]);

  const pickPhoto = useCallback(async () => {
    if (!scannerModule) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (
      typeof scannerModule.pickImageAsync !== 'function' ||
      typeof scannerModule.recognizeImageAsync !== 'function'
    ) {
      Alert.alert(
        'Rebuild needed',
        'This build of the app does not include photo upload yet. Run "npx pod-install" and then "npx expo run:ios --device".',
      );
      return;
    }
    let picked: PickedImage | null;
    try {
      picked = await scannerModule.pickImageAsync();
    } catch (error: unknown) {
      Alert.alert(
        'Could not open your photos',
        error instanceof Error ? error.message : 'Please try again.',
      );
      return;
    }
    try {
      if (!picked) return;
      setPhoto(picked);
      setPhotoLines(null);
      setPhotoError(null);
      setRegions([]);
      setDraftRegion(null);
      const result = await scannerModule.recognizeImageAsync(picked.uri);
      setPhotoLines(result.lines);
    } catch (error: unknown) {
      setPhotoError(error instanceof Error ? error.message : 'Could not read that photo.');
      setPhotoLines([]);
    }
  }, [scannerModule]);

  const closePhoto = useCallback(() => {
    setPhoto(null);
    setPhotoLines(null);
    setPhotoError(null);
    setRegions([]);
    setDraftRegion(null);
    setLivePrices([]);
  }, []);

  const photoRect = useMemo(
    () => (photo ? containRect(viewport, photo) : null),
    [photo, viewport],
  );

  const photoPrices = useMemo<TrackedPrice[]>(() => {
    if (!photoLines || !photoRect) return [];
    return detectPrices(mapNormalizedLines(photoLines, photoRect)).map((price, index) => ({
      ...price,
      id: `photo-${index}`,
      lastSeen: 0,
    }));
  }, [photoLines, photoRect]);

  const allPrices = photo ? photoPrices : livePrices;
  const visiblePrices =
    detectMode === 'auto'
      ? allPrices
      : allPrices.filter((price) => isInsideRegions(price.frame, regions));

  // Drag to highlight an area. On the live camera the frame freezes first so
  // the box stays on the text it was drawn over.
  const dragStart = useRef<Point | null>(null);
  const detectModeRef = useRef(detectMode);
  detectModeRef.current = detectMode;
  const photoRef = useRef(photo);
  photoRef.current = photo;

  const highlightResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => detectModeRef.current === 'select',
        onMoveShouldSetPanResponder: () => detectModeRef.current === 'select',
        onPanResponderGrant: (event) => {
          dragStart.current = {
            x: event.nativeEvent.locationX,
            y: event.nativeEvent.locationY,
          };
          if (!photoRef.current) setPaused(true);
        },
        onPanResponderMove: (_event, gesture) => {
          const start = dragStart.current;
          if (!start) return;
          setDraftRegion(
            rectFromPoints(start, { x: start.x + gesture.dx, y: start.y + gesture.dy }),
          );
        },
        onPanResponderRelease: (_event, gesture) => {
          const start = dragStart.current;
          dragStart.current = null;
          setDraftRegion(null);
          if (!start) return;
          const region = rectFromPoints(start, {
            x: start.x + gesture.dx,
            y: start.y + gesture.dy,
          });
          if (region.width >= MIN_REGION_SIZE && region.height >= MIN_REGION_SIZE) {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setRegions((current) => [...current, region]);
          }
        },
        onPanResponderTerminate: () => {
          dragStart.current = null;
          setDraftRegion(null);
        },
      }),
    [],
  );

  const fromRate = ratesQuery.data?.rates[fromCurrency];
  const toRate = ratesQuery.data?.rates[toCurrency];
  const canConvert = Boolean(fromRate && toRate);
  const hasNativeScanner = Platform.OS === 'ios' && Boolean(scannerModule && ScannerView);
  const cameraReady =
    hasNativeScanner && permission === 'granted' && !scannerError && ScannerView !== null;

  const togglePause = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setPaused((value) => !value);
  };

  const statusText = (() => {
    if (!canConvert) return 'Waiting for exchange rates…';
    if (photo && photoLines === null) return 'Reading photo…';
    if (photo && photoError) return photoError;
    if (detectMode === 'select' && regions.length === 0) {
      return 'Drag over the prices you want to convert';
    }
    if (visiblePrices.length > 0) {
      return `${visiblePrices.length} price${visiblePrices.length === 1 ? '' : 's'} in ${toCurrency}`;
    }
    if (photo) return `No ${fromCurrency} prices found`;
    if (paused) return 'Frozen · tap play to resume';
    return `Looking for ${fromCurrency} prices…`;
  })();

  const renderCameraMessage = () => {
    const photoAction = hasNativeScanner
      ? { secondaryLabel: 'Choose a photo instead', onSecondary: pickPhoto }
      : {};
    if (!hasNativeScanner) {
      return (
        <CameraMessage
          icon="camera-outline"
          title="Camera scanning needs a new build"
          detail={
            Platform.OS === 'ios'
              ? 'This build does not include the live text scanner yet. Rebuild the app with "npx expo run:ios".'
              : 'Live price scanning uses iOS text recognition and is only available on iPhone.'
          }
        />
      );
    }
    if (permission === null) {
      return (
        <View style={styles.centerFill}>
          <ActivityIndicator color="#ffffff" />
        </View>
      );
    }
    if (permission === 'undetermined') {
      return (
        <CameraMessage
          icon="camera-outline"
          title="Point your camera at prices"
          detail="T-REX reads menus and signs on your phone and shows each price in your currency. Nothing leaves your device."
          actionLabel="Allow camera"
          onAction={requestPermission}
          {...photoAction}
        />
      );
    }
    if (permission !== 'granted') {
      return (
        <CameraMessage
          icon="lock-closed-outline"
          title="Camera access is off"
          detail="Turn on camera access for T-REX in Settings to convert prices live, or convert a photo from your album."
          actionLabel="Open Settings"
          onAction={() => Linking.openSettings()}
          {...photoAction}
        />
      );
    }
    return (
      <CameraMessage
        icon="warning-outline"
        title="Camera unavailable"
        detail={scannerError ?? 'The camera could not be started.'}
        {...photoAction}
      />
    );
  };

  const showScanUi = cameraReady || photo !== null;

  return (
    <>
      <View style={styles.container}>
        <Text style={[styles.headerTitle, { color: colors.titleText }]}>Scan</Text>

        <View style={[styles.card, { backgroundColor: colors.cardBg }]}>
          <View style={styles.currencyRow}>
            <CurrencyButton
              accessibilityLabel="Currency on the menu"
              caption="Menu price"
              disabled={!ratesQuery.data}
              onPress={(anchor) => {
                setPickerTarget('from');
                setPickerAnchor(anchor);
              }}
              value={fromCurrency}
            />
            <Pressable
              accessibilityLabel="Swap currencies"
              accessibilityRole="button"
              disabled={!ratesQuery.data}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                choosePair(toCurrency, fromCurrency);
              }}
              style={({ pressed }) => [
                styles.swapButton,
                { backgroundColor: pressed ? colors.softBtnPressed : colors.softBtnBg },
                !ratesQuery.data && styles.disabled,
              ]}
            >
              <Text style={[styles.swapArrow, { color: colors.accent }]}>⇄</Text>
            </Pressable>
            <CurrencyButton
              accessibilityLabel="Currency to show"
              caption="Show in"
              disabled={!ratesQuery.data}
              onPress={(anchor) => {
                setPickerTarget('to');
                setPickerAnchor(anchor);
              }}
              value={toCurrency}
            />
          </View>
          {ratesQuery.isError && !ratesQuery.data ? (
            <Pressable onPress={() => ratesQuery.refetch()} style={styles.rateError}>
              <Text style={[styles.rateErrorText, { color: colors.errorText }]}>
                Could not load exchange rates. Tap to retry.
              </Text>
            </Pressable>
          ) : null}
        </View>

        <View
          style={styles.camera}
          onLayout={(event) => {
            const { width, height } = event.nativeEvent.layout;
            setViewport((current) =>
              current.width === width && current.height === height ? current : { width, height },
            );
          }}
        >
          {cameraReady && ScannerView ? (
            <ScannerView
              style={StyleSheet.absoluteFill}
              active={photo === null}
              paused={paused}
              torchEnabled={torchEnabled && photo === null}
              onTextDetected={handleTextDetected}
              onScannerError={(event) => setScannerError(event.nativeEvent.message)}
            />
          ) : null}

          {photo ? (
            <View style={[StyleSheet.absoluteFill, styles.photoBackdrop]}>
              <Image
                source={{ uri: photo.uri }}
                resizeMode="contain"
                style={StyleSheet.absoluteFill}
              />
            </View>
          ) : null}

          {!showScanUi ? renderCameraMessage() : null}

          {showScanUi ? (
            <>
              {/* Drag surface for highlighting areas (only active in Select mode). */}
              <View
                style={StyleSheet.absoluteFill}
                pointerEvents={detectMode === 'select' ? 'auto' : 'none'}
                {...highlightResponder.panHandlers}
              />

              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                {detectMode === 'select'
                  ? [...regions, ...(draftRegion ? [draftRegion] : [])].map((region, index) => (
                      <View
                        key={`region-${index}`}
                        style={[
                          styles.region,
                          {
                            left: region.x,
                            top: region.y,
                            width: region.width,
                            height: region.height,
                            borderColor: colors.accent,
                          },
                        ]}
                      />
                    ))
                  : null}
                {canConvert && fromRate && toRate
                  ? visiblePrices.map((price) => (
                      <PriceChip
                        key={price.id}
                        price={price}
                        label={formatPrice(
                          convert(price.value, fromRate, toRate, toCurrency),
                          toCurrency,
                        )}
                        accent={colors.accent}
                      />
                    ))
                  : null}
              </View>

              <View pointerEvents="box-none" style={styles.topBar}>
                <View style={styles.segmented}>
                  {DETECT_MODES.map((mode) => {
                    const selected = detectMode === mode.key;
                    return (
                      <Pressable
                        key={mode.key}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        accessibilityLabel={mode.accessibilityLabel}
                        onPress={() => {
                          Haptics.selectionAsync();
                          setDetectMode(mode.key);
                        }}
                        style={[styles.segment, selected && styles.segmentSelected]}
                      >
                        <Ionicons
                          name={mode.icon}
                          size={14}
                          color={selected ? '#111111' : '#ffffff'}
                        />
                        <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>
                          {mode.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <View pointerEvents="none" style={styles.statusPill}>
                  {photo && photoLines === null ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : null}
                  <Text style={styles.statusPillText}>{statusText}</Text>
                </View>
                {detectMode === 'select' && regions.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Clear highlighted areas"
                    onPress={() => setRegions([])}
                    style={({ pressed }) => [styles.clearButton, pressed && styles.pressed]}
                  >
                    <Ionicons name="close-circle" size={16} color="#ffffff" />
                    <Text style={styles.clearButtonText}>Clear</Text>
                  </Pressable>
                ) : null}
              </View>


              <View style={styles.controls} pointerEvents="box-none">
                <CameraControl
                  icon="images-outline"
                  label="Choose a photo from your album"
                  onPress={pickPhoto}
                />
                {photo ? (
                  <CameraControl
                    icon="close"
                    label="Back to camera"
                    onPress={closePhoto}
                    large
                  />
                ) : (
                  <CameraControl
                    icon={paused ? 'play' : 'pause'}
                    label={paused ? 'Resume scanning' : 'Freeze frame'}
                    onPress={togglePause}
                    large
                  />
                )}
                {photo ? (
                  <View style={styles.controlSpacer} />
                ) : (
                  <CameraControl
                    icon={torchEnabled ? 'flashlight' : 'flashlight-outline'}
                    label={torchEnabled ? 'Turn off flashlight' : 'Turn on flashlight'}
                    onPress={() => setTorchEnabled((value) => !value)}
                  />
                )}
              </View>
            </>
          ) : null}
        </View>
      </View>

      <CurrencyPickerDropdown
        anchor={pickerAnchor}
        defaultCodes={[defaultFromCurrency, defaultToCurrency]}
        onClose={() => {
          setPickerTarget(null);
          setPickerAnchor(null);
        }}
        onSelect={(currency: CurrencyOption) => {
          if (pickerTarget === 'from') {
            choosePair(currency.code, toCurrency);
          } else if (pickerTarget === 'to') {
            choosePair(fromCurrency, currency.code);
          }
          setPickerTarget(null);
          setPickerAnchor(null);
        }}
        sections={currencySections}
        selectedCode={pickerTarget === 'from' ? fromCurrency : toCurrency}
        title={pickerTarget === 'from' ? 'Prices are in' : 'Show prices in'}
        visible={pickerTarget !== null}
      />
    </>
  );
}

function PriceChip({
  price,
  label,
  accent,
}: {
  price: TrackedPrice;
  label: string;
  accent: string;
}) {
  const fontSize = Math.max(11, Math.min(26, price.frame.height * 0.8));
  const height = Math.max(fontSize + 8, price.frame.height + 4);
  const centerX = price.frame.x + price.frame.width / 2;
  const centerY = price.frame.y + price.frame.height / 2;
  const minWidth = Math.max(price.frame.width + 8, height);

  return (
    <View
      accessibilityLabel={`${price.raw} is about ${label}`}
      style={[
        styles.chip,
        {
          backgroundColor: accent,
          top: centerY - height / 2,
          left: centerX - minWidth / 2,
          minWidth,
          height,
          borderRadius: Math.min(10, height / 2),
        },
      ]}
    >
      <Text numberOfLines={1} style={[styles.chipText, { fontSize }]}>
        {label}
      </Text>
    </View>
  );
}

function CameraMessage({
  icon,
  title,
  detail,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondary,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  detail: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
}) {
  return (
    <View style={styles.centerFill}>
      <Ionicons name={icon} size={40} color="#ffffff" />
      <Text style={styles.messageTitle}>{title}</Text>
      <Text style={styles.messageDetail}>{detail}</Text>
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          onPress={onAction}
          style={({ pressed }) => [styles.messageButton, pressed && styles.pressed]}
        >
          <Text style={styles.messageButtonText}>{actionLabel}</Text>
        </Pressable>
      ) : null}
      {secondaryLabel && onSecondary ? (
        <Pressable
          accessibilityRole="button"
          onPress={onSecondary}
          style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
        >
          <Ionicons name="images-outline" size={16} color="#ffffff" />
          <Text style={styles.secondaryButtonText}>{secondaryLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function CameraControl({
  icon,
  label,
  onPress,
  large,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  large?: boolean;
}) {
  const size = large ? 60 : 44;
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [
        styles.control,
        { width: size, height: size, borderRadius: size / 2 },
        large && styles.controlLarge,
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name={icon} size={large ? 26 : 20} color={large ? '#111111' : '#ffffff'} />
    </Pressable>
  );
}

interface CurrencyButtonProps {
  accessibilityLabel: string;
  caption: string;
  disabled: boolean;
  onPress: (anchor: PickerAnchor) => void;
  value: string;
}

function CurrencyButton({
  accessibilityLabel,
  caption,
  disabled,
  onPress,
  value,
}: CurrencyButtonProps) {
  const buttonRef = useRef<ViewInstance>(null);
  const { colors } = useTheme();

  return (
    <View style={styles.currencyColumn}>
      <Text style={[styles.caption, { color: colors.label }]}>{caption}</Text>
      <Pressable
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="button"
        disabled={disabled}
        onPress={() => {
          buttonRef.current?.measureInWindow((x, y, width, height) => {
            onPress({ x, y, width, height });
          });
        }}
        ref={buttonRef}
        style={[
          styles.currencyInput,
          { backgroundColor: colors.pillBg },
          disabled && styles.disabled,
        ]}
      >
        <Text style={[styles.currencyButtonText, { color: colors.pillText }]}>{value}</Text>
        <Ionicons name="chevron-down" size={16} color={colors.pillChevron} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginTop: 12,
  },
  card: {
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 20,
    shadowColor: '#172033',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 3,
  },
  currencyRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  currencyColumn: {
    flex: 1,
    minWidth: 0,
  },
  caption: {
    marginBottom: 6,
    fontSize: 12,
    fontWeight: '600',
  },
  currencyInput: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  currencyButtonText: {
    fontSize: 16,
    fontWeight: '700',
  },
  swapButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
  },
  swapArrow: {
    fontSize: 22,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.6,
  },
  rateError: {
    marginTop: 10,
  },
  rateErrorText: {
    fontSize: 13,
  },
  camera: {
    flex: 1,
    marginTop: 14,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  centerFill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 10,
  },
  messageTitle: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  messageDetail: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  messageButton: {
    marginTop: 8,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: '#ffffff',
  },
  messageButtonText: {
    color: '#111111',
    fontSize: 15,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.7,
  },
  chip: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
  },
  chipText: {
    color: '#ffffff',
    fontWeight: '800',
  },
  topBar: {
    position: 'absolute',
    top: 12,
    left: 0,
    right: 0,
    alignItems: 'center',
    gap: 8,
  },
  segmented: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  segment: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 15,
  },
  segmentSelected: {
    backgroundColor: '#ffffff',
  },
  segmentText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
  },
  segmentTextSelected: {
    color: '#111111',
  },
  clearButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 15,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  clearButtonText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
  },
  region: {
    position: 'absolute',
    borderWidth: 2,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  photoBackdrop: {
    backgroundColor: '#000000',
  },
  secondaryButton: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  secondaryButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '90%',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  statusPillText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
  },
  controls: {
    position: 'absolute',
    bottom: 16,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
  },
  control: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  controlLarge: {
    backgroundColor: '#ffffff',
  },
  controlSpacer: {
    width: 44,
  },
});
