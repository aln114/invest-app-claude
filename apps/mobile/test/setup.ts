// Victory Native draws with Skia, which has no renderer under Jest: render a placeholder that keeps
// the data it was given so tests can assert on what the chart would draw.
jest.mock('victory-native', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    CartesianChart: (p: { data: unknown[] }) => React.createElement(View, { testID: 'cartesian-chart', accessibilityLabel: `points:${p.data.length}` }),
    Line: () => null,
  };
});
jest.mock('@shopify/react-native-skia', () => ({ Rect: () => null, Line: () => null, vec: () => ({}) }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }), useLocalSearchParams: () => ({}), Link: 'Link', Stack: { Screen: () => null } }));
