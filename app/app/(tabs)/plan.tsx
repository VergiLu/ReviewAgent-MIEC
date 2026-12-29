import { Redirect } from 'expo-router';

// Enable this tab with the persisted plan API in Sprint 3.
export default function PlanRoute() {
  return <Redirect href="/(tabs)/courses" />;
}
