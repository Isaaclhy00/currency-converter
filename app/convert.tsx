import { Redirect, useLocalSearchParams } from 'expo-router';

export default function WidgetConvertRoute() {
  const params = useLocalSearchParams<{
    from?: string | string[];
    to?: string | string[];
  }>();
  const firstParam = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  const from = firstParam(params.from);
  const to = firstParam(params.to);

  return (
    <Redirect
      href={{
        pathname: '/',
        params: {
          ...(from ? { widgetFrom: from } : {}),
          ...(to ? { widgetTo: to } : {}),
        },
      }}
    />
  );
}
