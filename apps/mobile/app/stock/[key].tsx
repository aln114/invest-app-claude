import { useLocalSearchParams } from 'expo-router';
import { StateView } from '../../src/components/ui';
import { StockScreen } from '../../src/screens/StockScreen';

export default function StockRoute() {
  const { key } = useLocalSearchParams<{ key: string }>();
  return typeof key === 'string' && key ? <StockScreen instrumentKey={key} /> : <StateView kind="error" />;
}
