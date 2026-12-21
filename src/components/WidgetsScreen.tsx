import { Platform, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';

const WIDGETS = [
  {
    icon: 'swap-horizontal-outline' as const,
    title: 'Currency Pair',
    detail:
      'Follow one pair with a live rate, recent trend, and a sparkline. Available on Home Screen and Lock Screen.',
  },
  {
    icon: 'bar-chart-outline' as const,
    title: 'Watchlist',
    detail:
      'Compare up to six currencies against a base currency on the Home Screen.',
  },
];

export function WidgetsScreen() {
  const { colors } = useTheme();
  const isIOS = Platform.OS === 'ios';

  return (
    <View style={styles.container}>
      <Text style={[styles.title, { color: colors.titleText }]}>Widgets</Text>
      <Text style={[styles.description, { color: colors.subtext }]}>
        {isIOS
          ? 'Add T-REX widgets from iOS, then customize currency pairs and watchlists by editing the widget.'
          : 'T-REX widgets are available on iOS Home Screen and Lock Screen.'}
      </Text>

      <View style={styles.widgetList}>
        {WIDGETS.map((widget) => (
          <View
            key={widget.title}
            style={[styles.widgetCard, { backgroundColor: colors.cardBg }]}
          >
            <View
              style={[styles.iconBadge, { backgroundColor: colors.softBtnBg }]}
            >
              <Ionicons name={widget.icon} size={20} color={colors.accent} />
            </View>
            <View style={styles.widgetCopy}>
              <Text style={[styles.widgetTitle, { color: colors.titleText }]}>
                {widget.title}
              </Text>
              <Text style={[styles.widgetDetail, { color: colors.subtext }]}>
                {widget.detail}
              </Text>
            </View>
          </View>
        ))}
      </View>

      {isIOS ? (
        <View style={[styles.instructions, { backgroundColor: colors.cardBg }]}>
          <Text style={[styles.instructionsTitle, { color: colors.titleText }]}>
            Add a widget
          </Text>
          <Text style={[styles.instructionText, { color: colors.subtext }]}>
            Home Screen: touch and hold an empty area, tap Add Widget, then
            search for T-REX.
          </Text>
          <Text style={[styles.instructionText, { color: colors.subtext }]}>
            Lock Screen: touch and hold the Lock Screen, tap Customize, then
            add a T-REX Currency Pair widget.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: 12,
    gap: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  description: {
    fontSize: 14,
    lineHeight: 20,
  },
  widgetList: {
    gap: 10,
    marginTop: 4,
  },
  widgetCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 16,
    borderRadius: 14,
  },
  iconBadge: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  widgetCopy: {
    flex: 1,
    gap: 4,
  },
  widgetTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  widgetDetail: {
    fontSize: 13,
    lineHeight: 18,
  },
  instructions: {
    gap: 10,
    marginTop: 4,
    padding: 16,
    borderRadius: 14,
  },
  instructionsTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  instructionText: {
    fontSize: 13,
    lineHeight: 18,
  },
});
