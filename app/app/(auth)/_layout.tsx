import { Redirect, Stack, useGlobalSearchParams } from 'expo-router';
import { useSession } from '@/hooks';

export default function AuthLayout() {
  const { user } = useSession();
  const { courseId } = useGlobalSearchParams<{ courseId?: string }>();
  if (user) {
    if (typeof courseId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(courseId)) {
      return <Redirect href={{ pathname: '/course/[id]', params: { id: courseId } }} />;
    }
    return <Redirect href="/(tabs)/courses" />;
  }
  return <Stack screenOptions={{ headerShown: false }} />;
}
