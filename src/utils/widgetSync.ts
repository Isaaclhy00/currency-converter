import { Platform } from 'react-native';
import type { ExchangeRates } from '../api/rates';
import type { HistoryRange, RateHistoryPoint } from '../api/history';

const APP_GROUP = 'group.com.trex.currencyconverter';
const SNAPSHOT_KEY = 'widget_rates_snapshot';
const DEFAULT_PINNED_CURRENCIES = ['EUR', 'GBP', 'JPY', 'SGD', 'AUD', 'CAD'];

interface WidgetSnapshot {
  updatedAt?: string;
  defaultFrom?: string;
  defaultTo?: string;
  pinnedCurrencies?: string[];
  ratesByBase?: Record<string, Record<string, number>>;
  history7D?: Record<string, number[]>;
  history30D?: Record<string, number[]>;
}

interface ExtensionStorageApi {
  new (appGroup: string): {
    get(key: string): string | null;
    set(key: string, value: string): void;
  };
  reloadWidget(name?: string): void;
}

let storageInstance: InstanceType<ExtensionStorageApi> | null = null;
let extensionStorageApi: ExtensionStorageApi | null = null;

function getExtensionStorage(): {
  storage: InstanceType<ExtensionStorageApi>;
  api: ExtensionStorageApi;
} | null {
  if (Platform.OS !== 'ios') {
    return null;
  }

  if (!extensionStorageApi) {
    const appleTargets = require('@bacons/apple-targets') as {
      ExtensionStorage: ExtensionStorageApi;
    };
    extensionStorageApi = appleTargets.ExtensionStorage;
  }

  if (!storageInstance) {
    storageInstance = new extensionStorageApi(APP_GROUP);
  }

  return { storage: storageInstance, api: extensionStorageApi };
}

function updateWidgetSnapshot(
  update: (snapshot: WidgetSnapshot) => void,
): void {
  try {
    const extensionStorage = getExtensionStorage();
    if (!extensionStorage) {
      return;
    }

    const serialized = extensionStorage.storage.get(SNAPSHOT_KEY);
    let snapshot: WidgetSnapshot = {};
    if (serialized) {
      try {
        snapshot = JSON.parse(serialized) as WidgetSnapshot;
      } catch (error) {
        console.warn('Saved widget data is invalid JSON:', error);
      }
    }

    update(snapshot);
    extensionStorage.storage.set(SNAPSHOT_KEY, JSON.stringify(snapshot));
    extensionStorage.api.reloadWidget();
  } catch (error) {
    console.warn('Failed to sync widget data:', error);
  }
}

export function syncWidgetRates(
  rates: ExchangeRates,
  fetchedAt: number,
): void {
  updateWidgetSnapshot((snapshot) => {
    snapshot.updatedAt = new Date(fetchedAt).toISOString();
    snapshot.ratesByBase = {
      ...snapshot.ratesByBase,
      [rates.base]: rates.rates,
    };
  });
}

export function syncWidgetHistory(
  base: string,
  quote: string,
  range: HistoryRange,
  points: RateHistoryPoint[],
): void {
  if (range !== '1W' && range !== '1M') {
    return;
  }

  const historyKey = `${base}_${quote}`;
  const values = points.map(({ rate }) => rate);
  updateWidgetSnapshot((snapshot) => {
    snapshot.updatedAt = new Date().toISOString();
    if (range === '1W') {
      snapshot.history7D = {
        ...snapshot.history7D,
        [historyKey]: values,
      };
    } else {
      snapshot.history30D = {
        ...snapshot.history30D,
        [historyKey]: values,
      };
    }
  });
}

export function syncWidgetPreferences(
  defaultFrom: string,
  defaultTo: string,
): void {
  updateWidgetSnapshot((snapshot) => {
    snapshot.defaultFrom = defaultFrom;
    snapshot.defaultTo = defaultTo;
    snapshot.pinnedCurrencies ??= DEFAULT_PINNED_CURRENCIES;
  });
}
