import { Redirect, Stack, useGlobalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/hooks';
import { colors } from '@/theme';

export default function CourseLayout() {
  const { user } = useSession();
  const { id } = useGlobalSearchParams<{ id?: string }>();
  if (!user) {
    return <Redirect href={{ pathname: '/(auth)/login', params: { courseId: id ?? '' } }} />;
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack screenOptions={{ headerShown: false }} />
    </SafeAreaView>
  );
}
