import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import type { ViewInstance } from 'react-native';
import { CurrencyOption } from '../constants/currencies';
import { CurrencySection } from '../utils/currencyOptions';
import { Ionicons } from '@expo/vector-icons';
import {useTheme} from '../context/ThemeContext';

export interface PickerAnchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface CurrencyPickerDropdownProps {
  anchor: PickerAnchor | null;
  defaultCodes?: string[];
  onClose: () => void;
  onSelect: (currency: CurrencyOption) => void;
  sections: CurrencySection[];
  selectedCode: string;
  title: string;
  visible: boolean;
}

export function CurrencyPickerDropdown({
  anchor,
  defaultCodes = [],
  onClose,
  onSelect,
  sections,
  selectedCode,
  title,
  visible,
}: CurrencyPickerDropdownProps) {
  const { isDarkMode, colors } = useTheme();
  const [search, setSearch] = useState('');
  const [overlayOrigin, setOverlayOrigin] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const overlayRef = useRef<ViewInstance>(null);
  useEffect(() => {
    if (visible) {
      setSearch('');
    } else {
      setOverlayOrigin(null);
    }
  }, [visible]);
  useEffect(() => {
    if (!visible) {
      return;
    }

    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        onClose();
        return true;
      },
    );

    return () => subscription.remove();
  }, [onClose, visible]);

  // const filteredSections = useMemo(() => {
  //   const query = search.trim().toLocaleLowerCase();
  //   if (!query) {
  //     return sections;
  //   }

  //   return sections
  //     .map((section) => ({
  //       ...section,
  //       data: section.data.filter(
  //         ({ code, country }) =>
  //           code.toLocaleLowerCase().includes(query) ||
  //           country.toLocaleLowerCase().includes(query),
  //       ),
  //     }))
  //     .filter((section) => section.data.length > 0);
  // }, [search, sections]);
  const filteredSections = useMemo(() => {
    if (sections.length === 0) {
      return [];
    }

    // 1. Deduplicate default codes while preserving [defaultFrom, defaultTo] order
    const orderedDefaults = Array.from(new Set(defaultCodes)).filter(Boolean);
    const defaultSet = new Set(orderedDefaults);

    // 2. Look up the CurrencyOption objects for the defaults across all sections
    const allCurrencies = sections.flatMap((s) => s.data);
    const defaultItems = orderedDefaults
      .map((code) => allCurrencies.find((item) => item.code === code))
      .filter((item): item is CurrencyOption => Boolean(item));

    // 3. Place defaults at the top of the first (Pinned) section, followed by the rest of the pinned items
    const [pinnedSection, ...otherSections] = sections;
    const updatedPinnedSection: CurrencySection = {
      ...pinnedSection,
      data: [
        ...defaultItems,
        ...pinnedSection.data.filter((item) => !defaultSet.has(item.code)),
      ],
    };

    // 4. Remove defaults from any lower sections only if they weren't already in pinnedSection
    // (Prevents duplicate keyExtractor errors if a default wasn't originally pinned)
    const pinnedCodes = new Set(pinnedSection.data.map((item) => item.code));
    const newlyPromotedCodes = new Set(
      orderedDefaults.filter((code) => !pinnedCodes.has(code)),
    );

    const updatedOtherSections = otherSections
      .map((section) => ({
        ...section,
        data: section.data.filter((item) => !newlyPromotedCodes.has(item.code)),
      }))
      .filter((section) => section.data.length > 0);

    const orderedSections = [updatedPinnedSection, ...updatedOtherSections];

    // 5. Apply search filter
    const query = search.trim().toLocaleLowerCase();
    if (!query) {
      return orderedSections;
    }

    return orderedSections
      .map((section) => ({
        ...section,
        data: section.data.filter(
          ({ code, country }) =>
            code.toLocaleLowerCase().includes(query) ||
            country.toLocaleLowerCase().includes(query),
        ),
      }))
      .filter((section) => section.data.length > 0);
  }, [defaultCodes, search, sections]);

  const dropdownWidth = Math.min(300, windowWidth - 16);
  const anchorAlignedLeft =
    anchor && anchor.x + anchor.width / 2 > windowWidth / 2
      ? anchor.x + anchor.width - dropdownWidth
      : anchor?.x ?? 8;
  const left = Math.max(
    8,
    Math.min(anchorAlignedLeft, windowWidth - dropdownWidth - 8),
  );
  const belowTop = anchor ? anchor.y + anchor.height + 6 : 8;
  const spaceBelow = windowHeight - belowTop - 8;
  const spaceAbove = anchor ? anchor.y - 8 : 0;
  const showBelow = spaceBelow >= 240 || spaceBelow >= spaceAbove;
  const maxHeight = Math.min(
    320,
    Math.max(160, showBelow ? spaceBelow : spaceAbove),
  );
  const top = showBelow
    ? belowTop
    : Math.max(8, (anchor?.y ?? 8) - maxHeight - 6);

  if (!visible) {
    return null;
  }

  return (
    <View
      ref={overlayRef}
      onLayout={() => {
        overlayRef.current?.measureInWindow((x, y) => {
          setOverlayOrigin((previous) =>
            previous?.x === x && previous.y === y ? previous : { x, y },
          );
        });
      }}
      pointerEvents="box-none"
      style={styles.overlay}
    >
        <Pressable
          accessibilityLabel="Dismiss currency picker"
          onPress={onClose}
          style={styles.backdrop}
        />
        {anchor && overlayOrigin ? (
          <View
            style={[
              styles.popover,
              {
                top: top - overlayOrigin.y,
                left: left - overlayOrigin.x,
                width: dropdownWidth,
                height: maxHeight,
                backgroundColor: colors.cardBg,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={styles.header}>
              <Text style={[styles.title, { color: colors.subtext }]}>{title}</Text>
              <Pressable
                accessibilityLabel="Close currency picker"
                accessibilityRole="button"
                onPress={onClose}
                style={[styles.closeButton, { backgroundColor: colors.cardBg }]}
              >
                {/* <Text style={styles.closeText}>x</Text> */}
                <Ionicons name="close-circle" size={20} color={colors.subtext} />
              </Pressable>
            </View>
            <TextInput
              accessibilityLabel="Search currencies"
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={setSearch}
              placeholder="Search country or code"
              placeholderTextColor={colors.subtext}
              style={[styles.searchInput, { backgroundColor: colors.pillBg, color: colors.inputText },]}
              value={search}
            />
            {filteredSections.length === 0 ? (
              <View style={styles.emptyState}>
                <Text style={[styles.emptyText, { color: colors.subtext }]}>
                  {sections.length === 0
                    ? 'No currencies are available yet.'
                    : 'No currencies match your search.'}
                </Text>
              </View>
            ) : (
              <SectionList
                keyboardShouldPersistTaps="handled"
                sections={filteredSections}
                keyExtractor={(item) => item.code}
                renderItem={({ item }) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: item.code === selectedCode }}
                    onPress={() => onSelect(item)}
                    style={[
                      styles.currencyRow,
                      item.code === selectedCode &&  { backgroundColor: colors.softBtnBg },
                    ]}
                  >
                    <Text style={[styles.currencyCode, { color: colors.subtext }]}>
                      {item.code}
                    </Text>
                    <Text numberOfLines={1} style={[styles.countryName, { color: colors.subtext }]}>
                      {item.country}
                    </Text>
                    {item.code === selectedCode ? (
                      <Text style={[styles.selectedMark, { color: colors.accent }]}>
                        Selected
                      </Text>
                    ) : null}
                  </Pressable>
                )}
                renderSectionHeader={({ section }) => (
                  <Text style={[styles.sectionTitle, { color: colors.subtext }]}>
                    {section.title}
                  </Text>
                )}
                style={styles.list}
                stickySectionHeadersEnabled={false}
              />
            )}
          </View>
        ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 1000,
    elevation: 1000,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  popover: {
    position: 'absolute',
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 8,
    borderRadius: 16,
    backgroundColor: '#ffffff',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#e4e7ec',
    shadowColor: '#172033',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
    elevation: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  title: {
    // color: '#172033',
    fontSize: 15,
    fontWeight: '700',
  },
  closeButton: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
  },
  closeText: {
    color: '#667085',
    fontSize: 16,
    fontWeight: '700',
  },
  searchInput: {
    height: 36,
    marginBottom: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 9,
    backgroundColor: '#f1f3f9',
    color: '#172033',
    fontSize: 14,
    textAlignVertical: 'center',
  },
  list: {
    flex: 1,
  },
  sectionTitle: {
    paddingTop: 10,
    paddingBottom: 5,
    // color: '#667085',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  currencyRow: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  selectedRow: {
    backgroundColor: '#f0f2ff',
  },
  currencyCode: {
    width: 48,
    color: '#172033',
    fontSize: 14,
    fontWeight: '700',
  },
  countryName: {
    flex: 1,
    color: '#667085',
    fontSize: 12,
  },
  selectedMark: {
    marginLeft: 8,
    color: '#5265e8',
    fontSize: 11,
    fontWeight: '600',
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    paddingVertical: 24,
    color: '#667085',
    textAlign: 'center',
    fontSize: 12,
  },
});
