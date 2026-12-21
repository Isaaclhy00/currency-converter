import { Redirect } from 'expo-router';

/** Deep link target for the widgets' camera button: trex://scan */
export default function WidgetScanRoute() {
  return <Redirect href={{ pathname: '/', params: { openTab: 'scan', at: String(Date.now()) } }} />;
}
