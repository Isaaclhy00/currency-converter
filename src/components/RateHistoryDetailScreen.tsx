import { useState } from 'react';
import { useRouter } from 'expo-router';
import { useRateHistory } from '../hooks/useRateHistory';
import type { HistoryRange } from '../api/history';
import { RateHistoryDetail } from './RateHistoryDetail';

const DEFAULT_RANGE: HistoryRange = '1M';

const HISTORY_RANGES: readonly HistoryRange[] = [
  '1W',
  '1M',
  '3M',
  '6M',
  '1Y',
  '5Y',
];

export interface RateHistoryDetailScreenProps {
  fromCurrency: string;
  toCurrency: string;
  currentRate?: number;
  initialRange?: HistoryRange;
  onBack?: () => void;
}

export function RateHistoryDetailScreen({
  fromCurrency,
  toCurrency,
  currentRate,
  initialRange = DEFAULT_RANGE,
  onBack,
}: RateHistoryDetailScreenProps) {
  const router = useRouter();
  const [selectedRange, setSelectedRange] = useState<HistoryRange>(initialRange);
  const historyQuery = useRateHistory(
    fromCurrency,
    toCurrency,
    true,
    selectedRange,
  );
  const data = historyQuery.data?.points ?? [];

  const latestRate =
    data.length > 0 ? data[data.length - 1].rate : undefined;
  const resolvedCurrentRate =
    typeof currentRate === 'number' &&
    Number.isFinite(currentRate) &&
    currentRate > 0
      ? currentRate
      : latestRate ?? 1;

  return (
    <RateHistoryDetail
      fromCurrency={fromCurrency}
      toCurrency={toCurrency}
      currentRate={resolvedCurrentRate}
      data={data}
      selectedRange={selectedRange}
      onSelectRange={setSelectedRange}
      isLoading={historyQuery.isLoading || historyQuery.isFetching}
      onBack={onBack ?? (() => router.back())}
    />
  );
}

export function isHistoryRange(value: unknown): value is HistoryRange {
  return (
    typeof value === 'string' &&
    (HISTORY_RANGES as readonly string[]).includes(value)
  );
}
