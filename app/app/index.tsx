import { Redirect } from 'expo-router';
import { useSession } from '@/hooks';

export default function Index() {
  const { user } = useSession();
  return <Redirect href={user ? '/(tabs)/courses' : '/(auth)/login'} />;
}
